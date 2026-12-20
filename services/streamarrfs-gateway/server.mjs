import http from 'node:http';
import { createReadStream } from 'node:fs';
import { lstat, readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const PROVIDER_ID = 'streamarrfs-gateway';
const CATEGORIES = new Set(['movie', 'series', 'anime', 'cartoon', 'documentary']);
const MIME = new Map([['.mp4', 'video/mp4'], ['.webm', 'video/webm']]);
const MAX_CATALOG_BYTES = 8 * 1024 * 1024;
const MAX_TTL = 86400;
const text = (v, max = 2048) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const italian = (a) => Array.isArray(a) && a.some(v => ['it', 'ita', 'italian', 'italiano'].includes(text(v, 24).toLowerCase().split(/[-_]/)[0]));
const within = (root, file) => { const r = path.relative(root, file); return r === '' || (!r.startsWith('..' + path.sep) && r !== '..' && !path.isAbsolute(r)); };

export function loadConfig(env = process.env) {
  const token = text(env.STREAMARRFS_GATEWAY_TOKEN, 256);
  const secret = text(env.STREAMARRFS_GATEWAY_SIGNING_SECRET, 256);
  const publicUrl = new URL(env.STREAMARRFS_GATEWAY_PUBLIC_URL || '');
  const origin = new URL(env.ALFAMVIES_ORIGIN || '');
  const region = text(env.STREAMARRFS_REGION || 'IT', 2).toUpperCase();
  const ttl = Number(env.STREAMARRFS_GATEWAY_URL_TTL_SECONDS || 21600);
  const port = Number(env.PORT || 8787);
  if (token.length < 32 || secret.length < 32) throw new Error('Gateway token and signing secret must each be at least 32 characters');
  for (const u of [publicUrl, origin]) if (u.protocol !== 'https:' || u.username || u.password || u.pathname !== '/' || u.search || u.hash) throw new Error('Public URL and ALFAMVIES origin must be HTTPS origins');
  if (!/^[A-Z]{2}$/.test(region) || !Number.isInteger(ttl) || ttl < 300 || ttl > MAX_TTL || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid gateway region, TTL or port');
  return { token, secret, publicUrl, origin: origin.origin, region, ttl, port,
    mount: path.resolve(env.STREAMARRFS_MOUNT_ROOT || '/media'),
    catalog: path.resolve(env.STREAMARRFS_CATALOG_PATH || '/config/catalog.json') };
}

export function normalizeEntry(raw, region = 'IT', now = Date.now()) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = text(raw.id, 128), category = text(raw.category, 32), mediaType = text(raw.mediaType, 8);
  const title = text(raw.title, 240), overview = text(raw.overview, 3000), relativePath = text(raw.relativePath, 1024);
  const rights = raw.rights;
  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(id) || !CATEGORIES.has(category) || !['movie', 'tv'].includes(mediaType) || !title || !overview || !relativePath) return null;
  if (mediaType === 'tv' && (category !== 'series' && category !== 'anime' && category !== 'cartoon')) return null;
  if (mediaType === 'tv' && (!Number.isInteger(raw.season) || raw.season < 1 || !Number.isInteger(raw.episode) || raw.episode < 1)) return null;
  if (mediaType === 'movie' && (raw.season !== undefined || raw.episode !== undefined)) return null;
  if (relativePath.startsWith('/') || relativePath.includes('\\') || relativePath.includes('\0') || relativePath.split('/').some(p => !p || p === '.' || p === '..')) return null;
  if (!rights || rights.operatorApproved !== true || !text(rights.reference, 200) || !Array.isArray(rights.territories)) return null;
  const territories = rights.territories.map(v => text(v, 8).toUpperCase());
  if (!territories.includes('*') && !territories.includes('WORLDWIDE') && !territories.includes(region)) return null;
  if (rights.validFrom && (!Number.isFinite(Date.parse(rights.validFrom)) || now < Date.parse(rights.validFrom))) return null;
  if (rights.validUntil && (!Number.isFinite(Date.parse(rights.validUntil)) || now > Date.parse(rights.validUntil))) return null;
  if (!italian(raw.audioLanguages)) return null;
  const extension = path.extname(relativePath).toLowerCase();
  if (!MIME.has(extension)) return null;
  let referenceUrl;
  try { referenceUrl = new URL(raw.referenceUrl); } catch { return null; }
  if (referenceUrl.protocol !== 'https:' || referenceUrl.username || referenceUrl.password) return null;
  let poster = null;
  if (raw.poster) {
    try { const u = new URL(raw.poster); if (u.protocol === 'https:' && !u.username && !u.password) poster = u.toString(); } catch { return null; }
  }
  return { id, category, mediaType, title, year: /^\d{4}$/.test(String(raw.year || '')) ? String(raw.year) : '',
    overview, poster, relativePath, mimeType: MIME.get(extension), referenceUrl: referenceUrl.toString(),
    season: raw.season, episode: raw.episode, episodeTitle: text(raw.episodeTitle, 240),
    audioLanguages: ['it'], rights: { reference: text(rights.reference, 200), territories,
      operatorApproved: true, ...(rights.validFrom ? { validFrom: rights.validFrom } : {}),
      ...(rights.validUntil ? { validUntil: rights.validUntil } : {}),
      ...(rights.attribution ? { attribution: text(rights.attribution, 500) } : {}) } };
}

export function parseRange(header, size) {
  if (!header) return null;
  if (!Number.isSafeInteger(size) || size <= 0 || !/^bytes=\d*-\d*$/.test(header.trim())) return undefined;
  const [a, b] = header.trim().slice(6).split('-');
  let start, end;
  if (!a) { const suffix = Number(b); if (!Number.isSafeInteger(suffix) || suffix <= 0) return undefined; start = Math.max(0, size - suffix); end = size - 1; }
  else { start = Number(a); end = b ? Number(b) : size - 1; if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= size) return undefined; end = Math.min(end, size - 1); }
  return { start, end, length: end - start + 1 };
}

const signature = (id, expires, secret) => createHmac('sha256', secret).update(id + '.' + expires).digest('hex');
export function signedMediaUrl(base, id, secret, ttl = 21600, now = Math.floor(Date.now() / 1000)) {
  const u = new URL('/media/' + encodeURIComponent(id), base); const expires = String(now + ttl);
  u.searchParams.set('expires', expires); u.searchParams.set('signature', signature(id, expires, secret)); return u.toString();
}
export function verifySignature(id, expires, supplied, secret, now = Math.floor(Date.now() / 1000)) {
  if (!/^\d{10,12}$/.test(String(expires)) || typeof supplied !== 'string') return false;
  const time = Number(expires); if (time <= now || time > now + MAX_TTL) return false;
  const expected = Buffer.from(signature(id, String(time), secret), 'hex');
  let actual; try { actual = Buffer.from(supplied, 'hex'); } catch { return false; }
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

async function mountedFile(config, relativePath) {
  const root = await realpath(config.mount);
  const parts = relativePath.split('/');
  const candidate = path.resolve(root, ...parts);
  if (!within(root, candidate)) throw new Error('Path escapes mount root');
  const before = await lstat(candidate);
  if (before.isSymbolicLink()) throw new Error('Symlink paths are not served');
  const actual = await realpath(candidate);
  if (!within(root, actual)) throw new Error('Resolved path escapes mount root');
  const info = await stat(actual);
  if (!info.isFile()) throw new Error('Not a regular file');
  return { file: actual, info };
}

async function loadEntries(config) {
  const raw = await readFile(config.catalog);
  if (raw.byteLength > MAX_CATALOG_BYTES) throw new Error('Catalogue too large');
  const doc = JSON.parse(raw.toString('utf8'));
  if (doc?.schemaVersion !== 1 || doc?.providerId !== PROVIDER_ID || !Array.isArray(doc.entries) || doc.entries.length > 5000) throw new Error('Invalid catalogue envelope');
  const ids = new Set(), result = [];
  for (const rawEntry of doc.entries) {
    const e = normalizeEntry(rawEntry, config.region);
    if (!e || ids.has(e.id)) continue;
    ids.add(e.id);
    try { await mountedFile(config, e.relativePath); result.push(e); } catch { /* Do not advertise missing or unsafe paths. */ }
  }
  return result;
}
const sendJson = (res, status, value) => { const b = Buffer.from(JSON.stringify(value)); res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': b.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(b); };
function bearer(value, token) { if (typeof value !== 'string' || !value.startsWith('Bearer ')) return false; const a = Buffer.from(value.slice(7)), b = Buffer.from(token); return a.length === b.length && timingSafeEqual(a, b); }

export function createGatewayServer(config) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost'); const origin = req.headers.origin;
    res.setHeader('Vary', 'Origin');
    if (origin === config.origin) {
      res.setHeader('Access-Control-Allow-Origin', config.origin); res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
      res.setHeader('Access-Control-Expose-Headers', 'Accept-Ranges, Content-Length, Content-Range, Content-Type');
    }
    if (req.method === 'OPTIONS') return origin && origin !== config.origin ? sendJson(res, 403, { error: 'Origin not allowed' }) : (res.writeHead(204), res.end());
    if (!['GET', 'HEAD'].includes(req.method)) return sendJson(res, 405, { error: 'Method not allowed' });
    if (url.pathname === '/healthz') return sendJson(res, 200, { ok: true, providerId: PROVIDER_ID });
    if (url.pathname === '/feed.json') {
      if (!bearer(req.headers.authorization, config.token)) return sendJson(res, 401, { error: 'Unauthorized' });
      try {
        const entries = (await loadEntries(config)).map(e => ({ id: e.id, category: e.category, mediaType: e.mediaType,
          title: e.title, year: e.year, overview: e.overview, poster: e.poster, referenceUrl: e.referenceUrl,
          playback: { delivery: 'file', url: signedMediaUrl(config.publicUrl || config.base, e.id, config.secret, config.ttl), mimeType: e.mimeType },
          audioLanguages: e.audioLanguages, rights: e.rights,
          ...(e.mediaType === 'tv' ? { season: e.season, episode: e.episode, episodeTitle: e.episodeTitle } : {}) }));
        return sendJson(res, 200, { schemaVersion: 1, providerId: PROVIDER_ID, entries });
      } catch { return sendJson(res, 503, { error: 'Provider catalogue unavailable' }); }
    }
    const match = /^\/media\/([^/]{1,384})$/.exec(url.pathname);
    if (!match) return sendJson(res, 404, { error: 'Not found' });
    let id; try { id = decodeURIComponent(match[1]); } catch { return sendJson(res, 404, { error: 'Not found' }); }
    if (!/^[A-Za-z0-9._:-]{1,128}$/.test(id)) return sendJson(res, 404, { error: 'Not found' });
    const expires = url.searchParams.get('expires'), sig = url.searchParams.get('signature');
    if (!verifySignature(id, expires, sig, config.secret)) return sendJson(res, 403, { error: 'Invalid or expired playback URL' });
    try {
      const entries = await loadEntries(config); const item = entries.find(e => e.id === id);
      if (!item) return sendJson(res, 404, { error: 'Media unavailable or not entitled in this territory' });
      const { file, info } = await mountedFile(config, item.relativePath); const range = parseRange(req.headers.range, info.size);
      if (req.headers.range && range === undefined) { res.writeHead(416, { 'Content-Range': 'bytes */' + info.size, 'Accept-Ranges': 'bytes' }); return res.end(); }
      const start = range?.start ?? 0, end = range?.end ?? info.size - 1, length = range?.length ?? info.size;
      res.writeHead(range ? 206 : 200, { 'Content-Type': item.mimeType, 'Content-Length': length, 'Accept-Ranges': 'bytes',
        'Content-Disposition': 'inline; filename="' + item.title.replace(/[\r\n"\\]/g, '').slice(0, 100) + (item.mimeType === 'video/webm' ? '.webm' : '.mp4') + '"',
        ...(range ? { 'Content-Range': 'bytes ' + start + '-' + end + '/' + info.size } : {}), 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
      if (req.method === 'HEAD' || length === 0) return res.end();
      const stream = createReadStream(file, { start, end }); stream.on('error', () => res.destroy()); return stream.pipe(res);
    } catch { if (!res.headersSent) return sendJson(res, 404, { error: 'Media unavailable' }); return res.destroy(); }
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  let config; try { config = loadConfig(); } catch (e) { console.error('Gateway configuration error: ' + e.message); process.exit(1); }
  const server = createGatewayServer(config); server.listen(config.port, '0.0.0.0', () => console.log('Streamarrfs gateway listening on ' + config.port));
  const stop = () => server.close(() => process.exit(0)); process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
