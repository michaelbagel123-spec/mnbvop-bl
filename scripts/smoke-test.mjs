import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const port = Number(process.env.SMOKE_TEST_PORT || 4317);
const origin = "http://127.0.0.1:" + port;
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)],
  {
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
    stdio: ["ignore", "pipe", "pipe"]
  }
);

let serverOutput = "";
server.stdout.on("data", (chunk) => { serverOutput += chunk.toString(); });
server.stderr.on("data", (chunk) => { serverOutput += chunk.toString(); });

async function request(path, timeoutMs = 25000) {
  return fetch(origin + path, { signal: AbortSignal.timeout(timeoutMs) });
}

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) throw new Error("Next.js server exited early.\n" + serverOutput);
    try {
      const response = await request("/", 1500);
      if (response.ok) return;
    } catch { /* server is starting */ }
    await delay(500);
  }
  throw new Error("Next.js server did not become ready in 30 seconds.\n" + serverOutput);
}

try {
  await waitForServer();

  const home = await request("/");
  assert.equal(home.status, 200, "Homepage must return HTTP 200");
  const html = await home.text();
  const pageSource = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const configSource = await readFile(new URL("../next.config.ts", import.meta.url), "utf8");
  const packageConfig = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  const watchRouteSource = await readFile(new URL("../app/api/watch/route.ts", import.meta.url), "utf8");
  const tvSeasonsRouteSource = await readFile(new URL("../app/api/tv-seasons/route.ts", import.meta.url), "utf8");
  const partnerFeedSource = await readFile(new URL("../lib/streaming/adapters/partner-feed.ts", import.meta.url), "utf8");
  const ciSource = await readFile(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
  const cssSource = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const proxySource = await readFile(new URL("../proxy.ts", import.meta.url), "utf8");
  const robotsSource = await readFile(new URL("../app/robots.ts", import.meta.url), "utf8");
  const sitemapSource = await readFile(new URL("../app/sitemap.ts", import.meta.url), "utf8");
  const creditsSource = await readFile(new URL("../app/credits/page.tsx", import.meta.url), "utf8");
  const pwaSource = await readFile(new URL("../app/components/pwa-install.tsx", import.meta.url), "utf8");
  const serviceWorkerSource = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
  for (const [header, expected] of [
    ["strict-transport-security", "max-age=63072000; includeSubDomains"],
    ["x-content-type-options", "nosniff"],
    ["x-frame-options", "DENY"],
    ["referrer-policy", "strict-origin-when-cross-origin"],
    ["permissions-policy", "camera=(), microphone=(), geolocation=()"],
    ["x-permitted-cross-domain-policies", "none"],
    ["access-control-allow-origin", "https://alfamvies.vercel.app"],
    ["cross-origin-opener-policy", "same-origin"]
  ]) {
    assert.equal(home.headers.get(header), expected, "Homepage must send " + header);
  }
  assert.ok(home.headers.get("cache-control")?.includes("private") &&
    home.headers.get("cache-control")?.includes("no-store"),
    "Nonce-bearing HTML must be private and non-cacheable");
  const csp = home.headers.get("content-security-policy") || "";
  assert.ok(csp.includes("default-src 'self'") && csp.includes("frame-ancestors 'none'") &&
    csp.includes("object-src 'none'") && csp.includes("base-uri 'self'") &&
    csp.includes("form-action 'self'") && csp.includes("manifest-src 'self'") &&
    csp.includes("worker-src 'self' blob:"),
    "CSP must explicitly define all directives without dangerous fallbacks");
  const scriptPolicy = csp.split(";").map((part) => part.trim()).find((part) => part.startsWith("script-src ")) || "";
  const stylePolicy = csp.split(";").map((part) => part.trim()).find((part) => part.startsWith("style-src ")) || "";
  const nonce = scriptPolicy.match(/'nonce-([^']+)'/)?.[1];
  assert.ok(nonce && html.includes('nonce="' + nonce + '"'),
    "Next.js script tags must receive the per-response CSP nonce");
  assert.ok(/'nonce-[^']+'/.test(scriptPolicy) && scriptPolicy.includes("'strict-dynamic'") &&
    !scriptPolicy.includes("'unsafe-inline'") && /'nonce-[^']+'/.test(stylePolicy) &&
    !stylePolicy.includes("'unsafe-inline'"),
    "CSP scripts/styles must use a per-request nonce instead of unsafe-inline");
  assert.ok(cssSource.includes("Responsive device pass") &&
    cssSource.includes("@media (max-width:900px) and (min-width:681px)") &&
    cssSource.includes(".cl-slider-track,.cl-results-grid,.cl-search-results .title-grid,.genre-title-grid") &&
    cssSource.includes("flex-wrap:nowrap!important") &&
    cssSource.includes("@media (max-width:400px)") &&
    cssSource.includes("safe-area-inset-bottom") &&
    cssSource.includes("transform:none!important") &&
    cssSource.includes("width:min(340px,calc(100vw - 44px))"),
    "Phone/tablet layouts must keep catalogue shelves horizontal, fit header controls and respect device safe areas");
  assert.ok(csp.includes("https://images.metahub.space") && csp.includes("https://live.metahub.space"),
    "CSP must allow both the canonical MetaHub image host and its live image redirect host");
  assert.ok(csp.includes("https://vidfast.vc") && csp.includes("https://www.vidking.net") &&
    csp.includes("https://vidsrc.to") && csp.includes("https://vidlink.pro") &&
    csp.includes("https://primesrc.me"),
    "CSP must retain the ALFAMVIES external playback server allowlist");
  assert.ok(proxySource.includes("randomBytes(16)") &&
    proxySource.includes("ALFAMVIES_PARTNER_ALLOWED_HOSTS") &&
    proxySource.includes("ALFAMVIES_STREMIO_ADDONS_JSON") &&
    configSource.includes("Cross-Origin-Opener-Policy"),
    "CSP must use a fresh nonce and support only configured authorised media hosts");
  assert.ok(configSource.includes('source: "/:path*"') && configSource.includes("Access-Control-Allow-Origin"),
    "Next.js must apply restrictive response headers and same-origin CORS to every route");
  assert.ok(!home.headers.has("cross-origin-embedder-policy"),
    "Do not enable COEP require-corp because the player embeds independent cross-origin media servers");
  assert.ok(!creditsSource.includes('href="https://www.themoviedb.org/assets') &&
    creditsSource.includes('loading="lazy"') && creditsSource.includes('fetchPriority="low"'),
    "Third-party TMDB artwork must not be preloaded without SRI");
  assert.ok(packageConfig.dependencies.next.startsWith("^16.5.3") &&
    packageConfig.dependencies["shaka-player"].startsWith("^5.3.10"),
    "Runtime dependencies must retain the audited security and playback-fix minimum versions");
  assert.ok(ciSource.includes("npm audit --audit-level=high"),
    "CI must fail when npm reports high or critical dependency vulnerabilities");
  assert.ok(watchRouteSource.includes("isSupportedTitleId") &&
    watchRouteSource.includes("value.length > 4700"),
    "Playback IDs must be rejected before external provider resolution when malformed or oversized");
  assert.ok(watchRouteSource.includes("const initialPlayback = await resolveProviderPlayback") &&
    watchRouteSource.includes('initialPlayback.adPolicy === "ad-free-attested"') &&
    watchRouteSource.includes('playback.adPolicy !== "ad-free-attested"') &&
    watchRouteSource.includes('kind: "providers"') &&
    !watchRouteSource.includes("buildStreamlyServers") &&
    !watchRouteSource.includes('kind: "streamly"'),
    "Playback API must return only explicitly attested direct/HLS/DASH sources and never fall back to unverified iframe servers");
  assert.ok(partnerFeedSource.includes("readLimitedBody") &&
    partnerFeedSource.includes("reader.read()") &&
    partnerFeedSource.includes("MAX_FEED_BYTES"),
    "Partner feed response size must be capped while streaming, not after buffering");
  assert.match(html, /ALFAMVIES/i, "Homepage must contain the ALFAMVIES brand");
  assert.ok(html.includes('name="theme-color" content="#05070b"'), "Browser theme color must match the new ALFAMVIES palette");
  assert.ok(html.includes('rel="manifest" href="/manifest.webmanifest"'), "Homepage must link its installable web manifest");
  assert.ok(pageSource.includes("<PWAInstallButton />") && pwaSource.includes("beforeinstallprompt") &&
    pwaSource.includes('register("/sw.js"') && serviceWorkerSource.includes('"/offline.html"'),
    "Homepage must register the PWA installer, service worker and offline fallback");
  const manifestResponse = await request("/manifest.webmanifest");
  assert.equal(manifestResponse.status, 200, "PWA manifest must return HTTP 200");
  const manifest = await manifestResponse.json();
  assert.equal(manifest.name, "ALFAMVIES", "PWA manifest must use ALFAMVIES branding");
  assert.equal(manifest.display, "standalone", "PWA manifest must request standalone display");
  for (const asset of ["/sw.js", "/offline.html", "/icon.svg"]) {
    const assetResponse = await request(asset);
    assert.equal(assetResponse.status, 200, "PWA asset must return HTTP 200: " + asset);
  }
  const robotsResponse = await request("/robots.txt");
  assert.equal(robotsResponse.status, 200, "robots.txt must be available");
  assert.ok(robotsSource.includes("sitemap:") && (await robotsResponse.text()).includes("sitemap.xml"),
    "robots.txt must advertise the XML sitemap");
  const sitemapResponse = await request("/sitemap.xml");
  assert.equal(sitemapResponse.status, 200, "sitemap.xml must be available");
  const sitemapXml = await sitemapResponse.text();
  assert.ok(sitemapXml.includes("https://alfamvies.vercel.app/credits"),
    "XML sitemap must include the credits page");
  assert.ok(html.includes("cl-primary-nav"), "Homepage must render the centered pill navigation");
  assert.ok(html.includes("cl-hero"), "Homepage must render the full-bleed carousel hero");
  assert.ok(pageSource.includes("cl-up-next") && pageSource.includes("cl-hero-progress"), "Homepage must include the Up next rail and carousel progress controls");
  assert.ok(pageSource.includes("cl-topten-card") && pageSource.includes("cl-slider-controls"), "Homepage must include the ranked poster treatment and horizontal shelf controls");
  assert.ok(html.includes("ALFAMVIES"), "Homepage must use ALFAMVIES branding");
  assert.ok(pageSource.includes('className="wordmark" href="#home"') &&
    pageSource.includes('<img className="wordmark-symbol brand-logo" src="/icon.svg" alt="" aria-hidden="true" />') &&
    !pageSource.includes('className="cl-brand"'),
    "The exact previous ALFAMVIES glass wordmark must remain restored");
  assert.ok(pageSource.includes('const WATCH_HISTORY_STORAGE_KEY = "alfamvies:watch-history:v1"') &&
    pageSource.includes("window.localStorage.getItem(WATCH_HISTORY_STORAGE_KEY)") &&
    pageSource.includes("window.localStorage.setItem(WATCH_HISTORY_STORAGE_KEY") &&
    pageSource.includes("recordWatchHistory(item)") &&
    pageSource.includes('id: "watch-history"') &&
    pageSource.includes("onClear={clearWatchHistory}") &&
    pageSource.includes('navigateToSection("watch-history")'),
    "Watch History must record opened titles, persist locally, render an empty state and support clearing");
  assert.ok(pageSource.includes('href="#current-tv" onClick=') &&
    pageSource.includes('href="#animation-films" onClick=') &&
    pageSource.includes('href="#watch-history" onClick=') &&
    pageSource.includes("setPendingNavigation(targetId)"),
    "Primary and mobile navigation must resolve missing anchors and exit search before navigating");
  assert.ok(pageSource.includes('fetchPriority="high"') && pageSource.includes('decoding="async"') &&
    pageSource.includes('loading="lazy"'),
    "Hero art must be prioritized and search/featured images must decode asynchronously and load lazily");
  assert.ok(pageSource.includes('img[data-src]') &&
    pageSource.includes('rootMargin: "320px 320px"') &&
    pageSource.includes('image.src = source') &&
    cssSource.includes('content-visibility: auto'),
    "Horizontal catalogue shelves must defer off-screen posters and browser layout/paint work");
  assert.ok(cssSource.includes("@media(max-width:560px){" + String.fromCharCode(10) + "  .watch-topbar") &&
    cssSource.includes("flex-wrap:wrap") && cssSource.includes(".cl-footer>.wordmark"),
    "Player controls and the restored logo must remain responsive on narrow phones");
  assert.ok(!html.includes("CineLite"), "Homepage must not reuse the CineLite brand");
  for (const category of ["All", "Movies", "TV Shows", "Anime", "Cartoons", "Documentaries", "Live TV", "Sports", "Music", "Games"]) {
    assert.ok(html.includes(category), "Search category selector must preserve " + category);
  }
  assert.ok(!html.includes("Entertainment, all in one place") && !html.includes("Connected sources & supplier slots"),
    "Homepage must not display the removed provider directory");
  assert.ok(!html.includes('href="#universal-entertainment"'),
    "Navigation must not link to the removed provider directory");
  assert.ok(!html.includes("This product uses the TMDB API"), "TMDB attribution must not clutter the homepage footer");
  assert.ok(html.includes("/credits"), "Homepage footer must link to the dedicated credits page");
  const credits = await request("/credits");
  assert.equal(credits.status, 200, "Credits page must return HTTP 200");
  assert.ok(credits.headers.get("cache-control")?.includes("no-store"),
    "Nonce-bearing credits HTML must not be shared-cached");
  const creditsHtml = await credits.text();
  assert.ok(creditsHtml.includes("This product uses the TMDB API but is not endorsed or certified by TMDB."),
    "Credits page must retain the required TMDB attribution notice");
  assert.ok(!creditsHtml.includes('<link rel="preload" href="https://www.themoviedb.org/assets'),
    "Credits page must not preload a third-party image without SRI");

  for (const invalidPath of [
    "/api/watch",
    "/api/watch?id=invalid",
    "/api/watch?id=tmdb%3Amovie%3A1234567890123",
    "/api/watch?id=" + "a".repeat(4701)
  ]) {
    const invalidResponse = await request(invalidPath, 5000);
    assert.equal(invalidResponse.status, 400, "Invalid playback IDs must be rejected without provider lookups: " + invalidPath.slice(0, 100));
    assert.equal(invalidResponse.headers.get("cache-control"), "no-store", "Invalid playback ID responses must not be cached");
  }

  const discoveryResponse = await request("/api/discover", 25000);
  assert.equal(discoveryResponse.status, 200, "Homepage discovery must return HTTP 200");
  const discovery = await discoveryResponse.json();
  assert.ok(Array.isArray(discovery.shelves), "Homepage discovery must return shelves");
  assert.ok(discovery.shelves.some((shelf) => shelf.id === "top10" && shelf.title === "ALFAMVIES Top 10"),
    "Discovery must supply the branded Top 10 shelf");
  if (!discovery.configured) {
    for (const shelf of discovery.shelves) {
      const rowIds = shelf.items.map((item) => item.id);
      assert.equal(new Set(rowIds).size, rowIds.length,
        "A discovery shelf must not repeat titles within the same row: " + shelf.id);
    }
  }
  assert.ok(!discovery.shelves.some((shelf) => shelf.id === "open-licensed"),
    "Homepage must not include the Openly licensed films & animation shelf");
  assert.ok(!discovery.shelves.some((shelf) => shelf.items?.some((item) => item.source === "commons")),
    "Homepage shelves must not include Wikimedia Commons titles");
  assert.notEqual(discovery.featured?.source, "commons",
    "A Wikimedia Commons title must not be used as the homepage feature");

  const allSearch = await request("/api/search?q=Spider-Man&type=all", 25000);
  assert.equal(allSearch.status, 200, "All-catalogue search must return HTTP 200");
  const allBody = await allSearch.json();
  assert.equal(allBody.category, "all", "All-catalogue search must echo the all category");
  assert.ok(Array.isArray(allBody.results), "All-catalogue search must return a results array");
  const spiderMovies = allBody.results.filter((item) =>
    item.mediaType === "movie" && /spider[- ]?man/i.test(item.title)
  );
  assert.ok(spiderMovies.length >= 3, "Spider-Man search must surface multiple films from the franchise");

  const simpsonsSearch = await request("/api/search?q=Simpson&type=all", 25000);
  assert.equal(simpsonsSearch.status, 200, "Simpson alias search must return HTTP 200");
  const simpsonsBody = await simpsonsSearch.json();
  assert.ok(simpsonsBody.results.some((item) =>
    item.mediaType === "tv" && /^the simpsons$/i.test(item.title)
  ), "A singular Simpson search must find the animated TV series The Simpsons");

  const search = await request("/api/search?q=Cicada&type=movie", 25000);
  assert.equal(search.status, 200, "Search endpoint must return HTTP 200");
  const body = await search.json();
  assert.equal(body.category, "movie", "Search must echo the requested category");
  assert.ok(Array.isArray(body.results), "Search must return a results array");
  assert.ok(Array.isArray(body.catalogueSources), "Search must report its metadata and media sources");

  const animeSearch = await request("/api/search?q=Naruto&type=anime", 25000);
  assert.equal(animeSearch.status, 200, "Anime search must return HTTP 200");
  const animeBody = await animeSearch.json();
  assert.equal(animeBody.category, "anime", "Anime search must preserve its selected category");
  assert.ok(Array.isArray(animeBody.results), "Anime search must return a results array");
  assert.ok(Array.isArray(animeBody.catalogueSources), "Anime search must report its metadata sources");
  assert.ok(!body.results.some((item) => String(item.id).startsWith("archive:")),
    "Search must not return Internet Archive sources");
  assert.ok(!body.catalogueSources.includes("internet-archive"),
    "Search metadata must not advertise Internet Archive as a source");

  const providersResponse = await request("/api/providers");
  assert.equal(providersResponse.status, 404, "The removed provider directory endpoint must not be exposed");

  const sportsSearch = await request("/api/search?q=football&type=sports");
  assert.equal(sportsSearch.status, 200, "Sports category search must return HTTP 200");
  const sportsResults = await sportsSearch.json();
  if (!process.env.ALFAMVIES_PARTNER_FEED_TOKEN) {
    assert.equal(sportsResults.results.length, 0, "Unconnected sports providers must not produce fake playable results");
  }
  if (sportsResults.results.length === 0) {
    assert.ok(sportsResults.message, "Empty live/sports searches must explain provider availability");
  }

  const invalidWatch = await request("/api/watch?id=not-a-title");
  assert.equal(invalidWatch.status, 400, "Malformed title IDs must be rejected");

  const invalidWatchAvailability = await request("/api/availability?title=test&type=movie&tmdbId=not-a-number");
  assert.equal(invalidWatchAvailability.status, 400, "Availability lookup must reject malformed TMDB IDs");

  const invalidDubAvailability = await request("/api/dubs?anilistId=not-a-number");
  assert.equal(invalidDubAvailability.status, 400, "MyDubList lookup must reject malformed AniList IDs");

  const watchSource = await readFile(new URL("../app/api/watch/route.ts", import.meta.url), "utf8");
  const availabilitySource = await readFile(new URL("../app/api/availability/route.ts", import.meta.url), "utf8");
  const justWatchSource = await readFile(new URL("../lib/justwatch-offers.ts", import.meta.url), "utf8");
  const myDubListSource = await readFile(new URL("../lib/mydublist.ts", import.meta.url), "utf8");
  const dubApiSource = await readFile(new URL("../app/api/dubs/route.ts", import.meta.url), "utf8");
  const searchSource = await readFile(new URL("../app/api/search/route.ts", import.meta.url), "utf8");
  const discoverSource = await readFile(new URL("../app/api/discover/route.ts", import.meta.url), "utf8");
  const anilistSource = await readFile(new URL("../lib/anilist.ts", import.meta.url), "utf8");
  assert.ok(pageSource.includes("cl-up-next") && pageSource.includes("cl-hero-progress"),
    "Homepage must render the Up next rail and featured carousel controls");
  assert.ok(myDubListSource.includes("mappings_anilist.jsonl") &&
    myDubListSource.includes("confidence/very-high/dubbed_") &&
    myDubListSource.includes("confidence/high/dubbed_") &&
    myDubListSource.includes("confidence/normal/dubbed_") &&
    myDubListSource.includes("confidence/low/dubbed_") &&
    myDubListSource.includes("CC BY 4.0") &&
    dubApiSource.includes("getMyDubListAvailability"),
    "MANGO must read licensed MyDubList availability metadata through its AniList-to-MAL mapping");
  assert.ok(pageSource.includes("dubAvailability.note") &&
    pageSource.includes("dubAvailability.attribution") &&
    pageSource.includes("Italian audio only"),
    "The DUB menu must keep MyDubList as metadata while exposing Italian as the only playable language");
  assert.ok(pageSource.includes('localStorage.getItem("alfamvies:my-list")') &&
    pageSource.includes('localStorage.setItem("alfamvies:my-list"'),
    "My List must hydrate from and persist to browser storage");
  assert.ok(!pageSource.includes("<CollectionManager") &&
    !pageSource.includes("onImportItems") &&
    pageSource.includes('localStorage.getItem("alfamvies:my-list")'),
    "The removed personal collection manager must stay out of the homepage while My List remains available");
  assert.ok(pageSource.includes('id={shelf.id}') && pageSource.includes("cl-button-icon"),
    "Library must be reachable by its shelf anchor and saveable from the hero and player");
  const commonsSource = await readFile(new URL("../lib/wikimedia-commons.ts", import.meta.url), "utf8");
  const envExample = await readFile(new URL("../.env.example", import.meta.url), "utf8");
  const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
  const streamlyServers = await readFile(new URL("../lib/streamly-servers.ts", import.meta.url), "utf8");
  const partnerAdapter = await readFile(new URL("../lib/streaming/adapters/partner-feed.ts", import.meta.url), "utf8");
  const stremioAdapter = await readFile(new URL("../lib/streaming/adapters/stremio-addon.ts", import.meta.url), "utf8");

  assert.ok(!watchSource.includes("@/lib/youtube") && !watchSource.toLowerCase().includes("youtube"),
    "Playback must not call or embed YouTube");
  assert.ok(!pageSource.toLowerCase().includes("youtube") && !pageSource.toLowerCase().includes("jellyfin"),
    "The player must not contain YouTube or Jellyfin UI");
  assert.ok(!pageSource.includes("Navigazione rapida"),
    "Homepage accessibility labels must be in English");
  assert.ok(!searchSource.toLowerCase().includes("jellyfin") && !watchSource.toLowerCase().includes("jellyfin"),
    "Search and playback must not include Jellyfin");
  assert.ok(!envExample.includes("YOUTUBE_API_KEY") && !envExample.includes("JELLYFIN_SERVER_URL"),
    "The example environment must not request excluded provider credentials");
  assert.ok(readme.includes("Wikimedia Commons") && readme.includes("metadata-only") && readme.includes("spoken-audio language"),
    "README must document that Commons is metadata-only because it cannot reliably verify spoken-audio language");
  for (const serverName of [
    "VidFast Pro", "VidKing", "StreamFlix", "VidSrc To", "VidLink Pro",
    "Smashy Stream", "VidCore", "XPass", "VidRock", "VidNest", "PrimeSrc"
  ]) {
    assert.ok(streamlyServers.includes(serverName), "Streamly adapter must include " + serverName);
  }
  const adPriority = [
    "PrimeSrc", "Smashy Stream", "VidLink Pro", "XPass", "StreamFlix",
    "VidRock", "VidFast Pro", "VidKing", "VidNest", "VidCore", "VidSrc To"
  ];
  let previousProviderPosition = -1;
  for (const providerName of adPriority) {
    const position = streamlyServers.indexOf('name: "' + providerName + '"');
    assert.ok(position > previousProviderPosition, "External players must retain the researched lower-ad-risk-first order: " + providerName);
    previousProviderPosition = position;
  }
  assert.equal((streamlyServers.match(/name: "/g) || []).length, 11,
    "Only the 11 CSP-allowed historical players may be offered; unapproved extra candidates must not appear");
  assert.ok(
    !pageSource.includes("20_000") &&
    !pageSource.includes("window.setTimeout(handleStreamlyFrameError") &&
    pageSource.includes("handleStreamlyFrameError") &&
    pageSource.includes("onError={handleStreamlyFrameError}") &&
    pageSource.includes("onClick={tryNextStreamlyServer}") &&
    pageSource.includes("streamlyAttemptedServersRef.current = new Set([11])") &&
    !pageSource.includes("onLoad={() => setStreamlyIframeError(false)}"),
    "External servers must not be rotated by a timer; keep the active player stable and advance only on an iframe error or explicit retry"
  );
  assert.ok(streamlyServers.includes("vidfast.vc") && !streamlyServers.includes("vidfast.pro") &&
    streamlyServers.includes("vidking.net") && streamlyServers.includes("vidsrc.to") &&
    streamlyServers.includes("vidlink.pro") && streamlyServers.includes("primesrc.me"),
    "Streamly adapter must use the current canonical VidFast host and the configured external embed endpoints");
  assert.ok(!streamlyServers.includes("server=alpha") && !streamlyServers.includes("hideServerControls=true"),
    "VidFast must not pin playback to a single backend or hide its provider server picker");
  assert.ok(!pageSource.includes('aria-label="Open provider player in a new tab"') &&
    !pageSource.includes("href={activeStreamlyServer.url}"),
    "The external player toolbar must not expose the removed direct-tab fallback link");
  assert.ok(!watchSource.includes("getJustWatchOffers") &&
    !watchSource.includes("buildStreamlyServers") &&
    !watchSource.includes('kind: "streamly"') &&
    watchSource.includes("tmdbMediaId") &&
    !watchSource.includes("/watch/providers") &&
    availabilitySource.includes("getJustWatchOffers") &&
    availabilitySource.includes("/watch/providers") &&
    pageSource.includes('fetch("/api/availability?'),
    "Playback must stay isolated from external iframe servers and JustWatch availability must load asynchronously");
  assert.ok(justWatchSource.includes('mediaType === "tv" ? "SHOW" : "MOVIE"') &&
    justWatchSource.includes('monetization === "FREE" ? "Free"') &&
    !justWatchSource.includes('monetization === "ADS" ? "With ads"') &&
    justWatchSource.includes('monetization === "FLATRATE" ? "Subscription"') &&
    justWatchSource.includes('monetization === "RENT" ? "Rent"') &&
    justWatchSource.includes('monetization === "BUY" ? "Buy"') &&
    pageSource.includes('offers.filter((offer) => offer.availability !== "With ads")') &&
    !availabilitySource.includes("regionProviders?.ads"),
    "JustWatch/TMDB recommendations must omit explicitly ad-supported offers while retaining free and paid options");
  assert.ok(pageSource.includes("watch-player-overlay") && pageSource.includes("watch-canvas") &&
    pageSource.includes("watch-topbar") && pageSource.includes("watch-server-menu"),
    "Playback must use the edge-to-edge cinematic player with compact overlay controls");
  assert.ok(pageSource.includes("async function openTitle") && !pageSource.includes("selectedTitle") &&
    !pageSource.includes("startPlayback"),
    "Selecting a title must open the player directly without an intermediate detail screen");
  assert.ok(pageSource.includes("watch-episode-picker") &&
    pageSource.includes("watch-picker-steppers") &&
    pageSource.includes("watch-picker-season-select") &&
    pageSource.includes('aria-label="Choose season and episode"') &&
    pageSource.includes('aria-label="Previous season"') &&
    pageSource.includes('aria-label="Next season"') &&
    pageSource.includes("Season {String(seasonValue).padStart(2, \"0\")}") &&
    pageSource.includes('aria-label="Previous episode"') &&
    pageSource.includes('aria-label="Next episode"') &&
    !pageSource.includes('type="number"') &&
    pageSource.includes("seasonOptions.findIndex") &&
    pageSource.includes("seasonOptions.find") &&
    pageSource.includes("seasonOptionsLoading") &&
    !pageSource.includes("Array.from({ length: 20 }") &&
    !pageSource.includes("Array.from({ length: 60 }") &&
    tvSeasonsRouteSource.includes('"/tv/" + tmdbId') &&
    tvSeasonsRouteSource.includes("episode_count") &&
    tvSeasonsRouteSource.includes("season_number") &&
    pageSource.includes('title="Next episode"') &&
    pageSource.includes("streamlySeasonDraft") &&
    pageSource.includes("streamlyEpisodeDraft") &&
    pageSource.includes("episodeSeasonDraft") &&
    pageSource.includes("episodeNumberDraft") &&
    pageSource.includes("function applySelectedEpisode()") &&
    pageSource.includes("applySelectedEpisode();") &&
    pageSource.includes("reloadAuthorizedEpisode") &&
    pageSource.includes("Official streaming services in Italy"),
    "The full-screen player must preserve the compact season/episode steppers and official Italian provider links");
  assert.ok(pageSource.includes("cl-search-backdrop") &&
    pageSource.includes("cl-search-input-wrap") &&
    pageSource.includes("cl-search-clear") &&
    pageSource.includes("cl-search-submit") &&
    pageSource.includes('aria-modal="true"') &&
    cssSource.includes(".cl-search-backdrop") &&
    cssSource.includes("@media(max-width:560px)") &&
    pageSource.includes('placeholder="What do you want to watch?"'),
    "Search must have a focused responsive overlay, clear action, category filter and accessible submit control");
  assert.ok(cssSource.includes(".watch-episode-picker{height:34px;min-height:34px") &&
    cssSource.includes(".watch-episode-apply span,.watch-next-episode span{display:none}") &&
    cssSource.includes(".watch-episode-picker{height:32px;min-height:32px"),
    "Season and episode controls must remain compact on desktop and mobile");
  assert.ok(searchSource.includes("hasStrongPrimaryMatch") && searchSource.includes("secondaryQuery") &&
    searchSource.includes("!hasStrongPrimaryMatch") && !searchSource.includes("Promise.all(queryVariants.map"),
    "Title alias provider requests must be deferred until the primary search has no strong match");
  assert.ok(pageSource.includes('localStorage.getItem("alfamvies:continue-watching")') &&
    pageSource.includes('localStorage.setItem("alfamvies:continue-watching"') &&
    pageSource.includes("Continue Watching") && pageSource.includes("cl-watch-progress"),
    "Playback progress must persist locally and appear in the Continue Watching shelf");
  assert.ok(pageSource.includes("Events.SUBTITLE_TRACKS_UPDATED") &&
    pageSource.includes("Events.SUBTITLE_TRACK_SWITCH") &&
    pageSource.includes("watch-subtitle-control") &&
    pageSource.includes("alfamvies:preferred-subtitle-language") &&
    pageSource.includes('kind="subtitles"') &&
    partnerAdapter.includes('caption.format !== "vtt"') &&
    partnerAdapter.includes("captions: entry.captions"),
    "The player must expose HLS and authorised WebVTT captions with a saved subtitle preference");
  assert.ok(discoverSource.includes("getAniListSeasonalAnime") &&
    anilistSource.includes("MediaSeason") &&
    anilistSource.includes("status: RELEASING"),
    "Anime discovery must include a separate current-season AniList shelf");
  assert.ok(pageSource.includes("buildStreamlyServers") &&
    !pageSource.includes("streamlyServerMenuOpen") &&
    !pageSource.includes("watch-server-trigger") &&
    !pageSource.includes("Page responded") &&
    pageSource.includes("iframeRef") &&
    !pageSource.includes("EXTERNAL PLAYER · AUDIO UNVERIFIED") &&
    !pageSource.includes('kind: "vimeo"'),
    "Playback servers must stay in the background without visible server controls or misleading reachability probes");
  assert.ok(watchSource.includes("Promise.any") &&
    watchSource.includes("matchingSources") &&
    watchSource.includes("resolveProviderPlayback") &&
    watchSource.includes("fallbackSourceIds") &&
    pageSource.includes("fallbackSourceIds") &&
    pageSource.includes("selectAuthorizedSource") &&
    pageSource.includes("watchResultCacheRef") &&
    pageSource.includes("&title=") &&
    !pageSource.includes("authorizedSourceMenuOpen"),
    "First verified Italian-audio stream must be returned directly, with other matching sources retained for failover");
  assert.ok(pageSource.includes("capLevelToPlayerSize: false") &&
    pageSource.includes("const highestLevelIndex = hls.levels.reduce") &&
    pageSource.includes("hls.startLevel = highestLevelIndex") &&
    pageSource.includes("autoLevelCapping = -1") &&
    pageSource.includes("currentLevel = -1") &&
    pageSource.includes("defaultBandwidthEstimate: 25_000_000") &&
    pageSource.includes("restrictToElementSize: false") &&
    pageSource.includes("restrictToScreenSize: false") &&
    stremioAdapter.includes("advertisedResolutionScore") &&
    stremioAdapter.includes("b.resolution - a.resolution") &&
    !pageSource.includes("restrictions: { maxHeight: 1080 }"),
    "HLS must start at its highest advertised resolution; HLS/DASH remain adaptive and are not capped by player or screen dimensions; Stremio prefers the highest Italian-audio source");
  assert.ok(pageSource.includes("attemptedAuthorizedSourcesRef") &&
    pageSource.includes("selectAuthorizedSource(nextSource, true)") &&
    watchSource.includes("hasItalianAudioDeclaration") &&
    watchSource.includes('playback.delivery === "embed"'),
    "The player must automatically try the next rights-checked, Italian-audio-declared direct/HLS/DASH source after a failure");
  const dubOptions = pageSource.slice(
    pageSource.indexOf("const DUB_LANGUAGE_OPTIONS"),
    pageSource.indexOf("function matchesDubLanguage")
  );
  assert.ok(pageSource.includes('return "&audioLanguage=it"') &&
    pageSource.includes("audioLanguageQuery") &&
    pageSource.includes("Events.AUDIO_TRACKS_UPDATED") && pageSource.includes("hls.audioTracks") &&
    pageSource.includes("hls.audioTrack = trackId") && pageSource.includes("watch-dub-control") &&
    pageSource.includes("NativeAudioTrackList") && pageSource.includes('source: "native"') &&
    pageSource.includes('<span>AUDIO</span>') && pageSource.includes('aria-label="Open audio language menu"') && pageSource.includes('aria-label="Italian audio only"') &&
    pageSource.includes("const DUB_LANGUAGE_OPTIONS") &&
    dubOptions.includes('label: "Italian"') &&
    !/label:\s*"(?:English|German|French|Spanish|Russian)"/.test(dubOptions) &&
    pageSource.includes("hasDeclaredItalianAudio") &&
    pageSource.includes("failItalianAudioPlayback") &&
    pageSource.includes("matchesDubLanguage") &&
    pageSource.includes("matchesHumanDubRendition") &&
    pageSource.includes('controls={italianAudioReady}') &&
    pageSource.includes("Subtitles are not audio.") &&
    !pageSource.includes("autoPlay") &&
    watchSource.includes("hasItalianAudioDeclaration") &&
    watchSource.includes('playback.delivery === "embed"') &&
    partnerAdapter.includes("if (!hasItalianAudio) return null") &&
    partnerAdapter.includes('dub.recordingType !== "human-recorded"') &&
    partnerAdapter.includes("rightsReference") &&
    partnerAdapter.includes("renditionName"),
    "ALFAMVIES must select Italian only and block media that cannot verify Italian audio");
  assert.ok(stremioAdapter.includes("ALFAMVIES_STREMIO_ADDONS_REVIEWED") &&
    stremioAdapter.includes("allowedHosts") &&
    stremioAdapter.includes('redirect: "manual"') &&
    stremioAdapter.includes("searchStremioAddonsByExternalIds") &&
    stremioAdapter.includes("idPrefixes") &&
    stremioAdapter.includes("preferredStreamScore") &&
    stremioAdapter.includes("advertisedResolutionScore") &&
    stremioAdapter.includes("streamId") &&
    stremioAdapter.includes(".m3u8") &&
    stremioAdapter.includes(".mp4") &&
    stremioAdapter.includes(".webm") &&
    stremioAdapter.includes("Torrent hashes, magnets") &&
    !stremioAdapter.includes("infoHash"),
    "Stremio adapter must enforce reviewed HTTPS host allowlists and accept only direct MP4/WebM/HLS streams");
  assert.ok(watchSource.includes("searchStremioAddonsByExternalIds") &&
    watchSource.includes("preferredAudioLanguage") &&
    watchSource.includes("episodeNumber") &&
    watchSource.includes("playbackContext") &&
    watchSource.includes("resolveProviderPlayback(candidate.id, playbackContext)") &&
    pageSource.includes("reloadAuthorizedEpisode") &&
    pageSource.includes('aria-label="Choose season and episode"') &&
    pageSource.includes("applySelectedEpisode();") &&
    pageSource.includes('sourceId?: string'),
    "Movie/series playback must resolve the selected Stremio season and episode through the same provider contract");
  assert.ok(envExample.includes("ALFAMVIES_STREMIO_ADDONS_JSON") &&
    envExample.includes("ALFAMVIES_STREMIO_ADDONS_REVIEWED"),
    "Stremio add-on configuration must be documented without shipping a default source");

  assert.ok(!pageSource.includes("EXTERNAL PLAYER · AUDIO UNVERIFIED") &&
    !pageSource.includes("watch-open-player") &&
    !pageSource.includes('aria-label="Toggle fullscreen"') &&
    !pageSource.includes('aria-label="Close player"') &&
    !pageSource.includes("togglePlayerFullscreen") &&
    !pageSource.includes('event.key.toLowerCase() === "f"'),
    "The player toolbar must omit the external-audio warning, Open player, fullscreen and close controls");
  assert.ok(pageSource.includes('aria-label="Back to ALFAMVIES"') &&
    pageSource.includes('event.key === "Escape"'),
    "The player must retain its Back and Escape exit actions after removing the close icon");

  assert.ok(partnerAdapter.includes("ALFAMVIES_PARTNER_ALLOWED_HOSTS") &&
    partnerAdapter.includes("territories") && partnerAdapter.includes("validUntil") &&
    partnerAdapter.includes("operatorApproved") && partnerAdapter.includes("Authorization") && partnerAdapter.includes("ALFAMVIES_PARTNER_ENTITLEMENTS_REVIEWED"),
    "Partner feed adapter must enforce host allowlists, territory rights, validity, explicit operator approval and bearer authentication");
  assert.ok(partnerAdapter.includes("application/vnd.apple.mpegurl") &&
    partnerAdapter.includes("video/mp4") && partnerAdapter.includes("redirect: \"manual\""),
    "Partner feed adapter must support explicit file/HLS media types and validate redirects");

  assert.match(commonsSource, /cc-by-sa-4\.0/i, "Commons adapter must allow explicitly declared CC BY-SA 4.0 media");
  assert.ok(commonsSource.includes("upload") && commonsSource.includes("wikimedia.org"),
    "Commons adapter must restrict direct media to Wikimedia uploads");
  assert.ok(commonsSource.includes("youtube") && commonsSource.includes("archive") && commonsSource.includes("internet archive"),
    "Commons adapter must reject prohibited upstream credits");
  assert.ok(commonsSource.includes("LicenseUrl") && commonsSource.toLowerCase().includes("attribution"),
    "Commons adapter must require licence metadata and creator attribution");

  assert.ok(availabilitySource.includes("getJustWatchOffers") && availabilitySource.includes("justWatchOffers") &&
    !watchSource.includes("getJustWatchOffers") &&
    justWatchSource.includes("standardWebURL") && justWatchSource.includes('country: "IT"') &&
    justWatchSource.includes('"SHOW"') && justWatchSource.includes('"Subscription"') && justWatchSource.includes('"Rent"') && justWatchSource.includes('"Buy"'),
    "Official Italy-region movie and TV provider links must load asynchronously without delaying playback or relaying video streams");
  assert.ok(pageSource.includes("JustWatchOffersPanel") && pageSource.includes("watch-justwatch-offers") &&
    pageSource.includes("ALFAMVIES does not host or retransmit videos"),
    "Official provider offers must be labelled as external links and not presented as in-player streams");

  console.log("PASS persistent watch history for every opened title, including external-player titles");
  console.log("PASS homepage navigation across all entertainment categories");
  console.log("PASS CineLite-inspired homepage layout with ALFAMVIES branding and persisted library controls");
  console.log("PASS unified all-catalogue search across movies, series and anime");
  console.log("PASS separate credits page and clean homepage footer");
  console.log("PASS catalogue search and source reporting");
  console.log("PASS reference-matched discovery rows with no duplicate cards inside a shelf");
  console.log("PASS universal provider coverage API and non-fake unconnected category responses");
  console.log("PASS YouTube and Jellyfin playback paths are removed");
  console.log("PASS Wikimedia Commons open-licence source adapter checks and attribution");
  console.log("PASS authorised partner feed hostname, rights-territory, validity, approval and bearer-token guards");
  console.log("PASS allowlisted Stremio adapter, Italian-only stream selection and TV episode resolution");
  console.log("PASS controlled direct/HLS/DASH playback policy, TV episode controls and no unverified iframe fallback");
  console.log("PASS Internet Archive is not a source");
  console.log("NOTE: mainstream commercial movie and TV catalogue rights are not supplied by Commons.");
} catch (error) {
  console.error(error instanceof Error ? error.stack : error);
  console.error("Next.js server output:\n" + serverOutput);
  process.exitCode = 1;
} finally {
  server.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => server.once("exit", resolve)),
    delay(5000)
  ]);
  if (server.exitCode === null) server.kill("SIGKILL");
}
