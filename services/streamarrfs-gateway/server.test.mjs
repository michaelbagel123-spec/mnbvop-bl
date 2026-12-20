import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGatewayServer, normalizeEntry, parseRange, signedMediaUrl, verifySignature } from './server.mjs';

const rights = { reference: 'agreement-title-001', territories: ['IT'], operatorApproved: true };
const baseEntry = {
  id: 'film-001', category: 'movie', mediaType: 'movie', title: 'Film italiano', year: '2024', overview: 'Test',
  relativePath: 'approved/film.mp4', referenceUrl: 'https://rights.example/title/film-001', audioLanguages: ['it'], rights,
};

test('allows a rights-reviewed Italian MP4 and exact TV episode metadata', () => {
  assert.equal(normalizeEntry(baseEntry)?.mimeType, 'video/mp4');
  assert.equal(normalizeEntry({ ...baseEntry, id: 's01e02', category: 'series', mediaType: 'tv', season: 1, episode: 2 })?.episode, 2);
  assert.equal(normalizeEntry({ ...baseEntry, category: 'series', mediaType: 'tv', season: 1 }), null);
});

test('rejects missing rights, wrong territory, non-Italian language, traversal and non-browser formats', () => {
  assert.equal(normalizeEntry({ ...baseEntry, rights: { ...rights, operatorApproved: false } }), null);
  assert.equal(normalizeEntry({ ...baseEntry, rights: { ...rights, territories: ['US'] } }), null);
  assert.equal(normalizeEntry({ ...baseEntry, audioLanguages: ['en'] }), null);
  assert.equal(normalizeEntry({ ...baseEntry, relativePath: '../outside.mp4' }), null);
  assert.equal(normalizeEntry({ ...baseEntry, relativePath: 'approved/film.mkv' }), null);
});

test('parses single byte and suffix ranges while rejecting invalid or multipart ranges', () => {
  assert.deepEqual(parseRange('bytes=10-19', 100), { start: 10, end: 19, length: 10 });
  assert.deepEqual(parseRange('bytes=90-', 100), { start: 90, end: 99, length: 10 });
  assert.deepEqual(parseRange('bytes=-10', 100), { start: 90, end: 99, length: 10 });
  assert.equal(parseRange('bytes=100-110', 100), undefined);
  assert.equal(parseRange('bytes=0-1,4-5', 100), undefined);
});

test('signatures are bound to the item and expire', () => {
  const secret = 'test-signing-secret-longer-than-thirty-two-characters';
  const now = 1800000000;
  const url = new URL(signedMediaUrl('https://gateway.example', 'film-001', secret, 600, now));
  assert.equal(verifySignature('film-001', url.searchParams.get('expires'), url.searchParams.get('signature'), secret, now), true);
  assert.equal(verifySignature('film-002', url.searchParams.get('expires'), url.searchParams.get('signature'), secret, now), false);
  assert.equal(verifySignature('film-001', url.searchParams.get('expires'), url.searchParams.get('signature'), secret, now + 601), false);
});

test('feed auth and HTTP Range playback work end to end', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'streamarrfs-gateway-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'approved'));
  await writeFile(join(root, 'approved', 'film.mp4'), Buffer.from('0123456789'));
  const catalog = join(root, 'catalog.json');
  await writeFile(catalog, JSON.stringify({ schemaVersion: 1, providerId: 'streamarrfs-gateway', entries: [baseEntry] }));
  const config = {
    token: 'feed-token-with-at-least-thirty-two-characters', secret: 'signing-secret-with-at-least-thirty-two-characters',
    base: new URL('https://gateway.example'), origin: 'https://alfamvies.vercel.app', region: 'IT', ttl: 3600,
    mount: root, catalog,
  };
  const server = createGatewayServer(config);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { port } = server.address();
  const local = 'http://127.0.0.1:' + port;
  assert.equal((await fetch(local + '/feed.json')).status, 401);
  const response = await fetch(local + '/feed.json', { headers: { Authorization: 'Bearer ' + config.token } });
  const feed = await response.json();
  assert.equal(response.status, 200);
  assert.equal(feed.providerId, 'streamarrfs-gateway');
  assert.equal(feed.entries.length, 1);
  const media = new URL(feed.entries[0].playback.url);
  media.protocol = 'http:'; media.hostname = '127.0.0.1'; media.port = String(port);
  const ranged = await fetch(media, { headers: { Origin: config.origin, Range: 'bytes=2-5' } });
  assert.equal(ranged.status, 206);
  assert.equal(ranged.headers.get('content-range'), 'bytes 2-5/10');
  assert.equal(ranged.headers.get('access-control-allow-origin'), config.origin);
  assert.equal(await ranged.text(), '2345');
});
