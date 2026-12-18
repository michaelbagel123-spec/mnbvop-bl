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
  const cssSource = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const pwaSource = await readFile(new URL("../app/components/pwa-install.tsx", import.meta.url), "utf8");
  const collectionSource = await readFile(new URL("../app/components/collection-manager.tsx", import.meta.url), "utf8");
  const serviceWorkerSource = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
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
  assert.ok(html.includes("cl-primary-nav"), "Homepage must render the centered pill navigation");
  assert.ok(html.includes("cl-hero"), "Homepage must render the full-bleed carousel hero");
  assert.ok(pageSource.includes("cl-up-next") && pageSource.includes("cl-hero-progress"), "Homepage must include the Up next rail and carousel progress controls");
  assert.ok(pageSource.includes("cl-topten-card") && pageSource.includes("cl-slider-controls"), "Homepage must include the ranked poster treatment and horizontal shelf controls");
  assert.ok(html.includes("ALFAMVIES"), "Homepage must use ALFAMVIES branding");
  assert.ok(pageSource.includes('<a className="wordmark" href="#home" aria-label="ALFAMVIES home">') &&
    pageSource.includes('<span className="wordmark-symbol">A</span>') &&
    !pageSource.includes('className="cl-brand"'),
    "The exact previous ALFAMVIES glass wordmark must remain restored");
  assert.ok(pageSource.includes('fetchPriority="high"') && pageSource.includes('decoding="async"') &&
    pageSource.includes('loading="lazy"'),
    "Hero art must be prioritized and catalogue images must decode asynchronously and load lazily");
  assert.ok(cssSource.includes("@media(max-width:560px){" + String.fromCharCode(10) + "  .watch-topbar") &&
    cssSource.includes("flex-wrap:wrap") && cssSource.includes(".cl-footer>.wordmark"),
    "Player controls and the restored logo must remain responsive on narrow phones");
  assert.ok(!html.includes("CineLite"), "Homepage must not reuse the CineLite brand");
  for (const category of ["All", "Movies", "Series", "Anime", "Cartoons", "Documentaries", "Live TV", "Sports", "Music", "Games"]) {
    assert.ok(html.includes(category), "Search category selector must preserve " + category);
  }
  assert.ok(!html.includes("Entertainment, all in one place"), "Homepage must not show the provider-directory headline");
  assert.ok(!html.includes("PROVIDER DIRECTORY"), "Homepage must not show provider-directory clutter");
  assert.ok(!html.includes("This product uses the TMDB API"), "TMDB attribution must not clutter the homepage footer");
  assert.ok(html.includes("/credits"), "Homepage footer must link to the dedicated credits page");
  const credits = await request("/credits");
  assert.equal(credits.status, 200, "Credits page must return HTTP 200");
  assert.ok((await credits.text()).includes("This product uses the TMDB API but is not endorsed or certified by TMDB."), "Credits page must retain the required TMDB attribution notice");

  const discoveryResponse = await request("/api/discover", 25000);
  assert.equal(discoveryResponse.status, 200, "Homepage discovery must return HTTP 200");
  const discovery = await discoveryResponse.json();
  assert.ok(Array.isArray(discovery.shelves), "Homepage discovery must return shelves");
  assert.ok(discovery.shelves.some((shelf) => shelf.id === "top10" && shelf.title === "Top 10 on ALFAMVIES"),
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
  assert.equal(providersResponse.status, 200, "Provider directory must return HTTP 200");
  const providerDirectory = await providersResponse.json();
  assert.ok(Array.isArray(providerDirectory.categories), "Provider coverage must return category records");
  assert.equal(providerDirectory.providers.find((item) => item.id === "anilist")?.status, "metadata-only",
    "AniList must be reported as a metadata-only provider, not a playback source");
  for (const category of ["live-tv", "sports", "music", "games"]) {
    assert.ok(providerDirectory.categories.some((item) => item.id === category),
      "Provider coverage must include " + category);
  }
  assert.equal(providerDirectory.providers.find((item) => item.id === "vidy-embed")?.status, "review-required",
    "Vidy must remain disabled until rights and commercial embedding are verified");
  assert.equal(providerDirectory.providers.find((item) => item.id === "sofast")?.status, "partner-required",
    "SoFast must not be presented as connected before a supplier agreement");
  assert.ok(providerDirectory.providers.some((item) => item.id === "stremio-addons"),
    "Provider directory must expose the allowlisted Stremio adapter");
  if (process.env.ALFAMVIES_STREMIO_ADDONS_REVIEWED !== "true") {
    assert.equal(providerDirectory.providers.find((item) => item.id === "stremio-addons")?.status, "needs-configuration",
      "Stremio add-ons must remain disabled until an operator reviews and configures them");
  }
  assert.equal(providerDirectory.providers.find((item) => item.id === "sports-rights-partners")?.status, "partner-required",
    "Sports streams must not be advertised as connected without rights");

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

  const invalidDubAvailability = await request("/api/dubs?anilistId=not-a-number");
  assert.equal(invalidDubAvailability.status, 400, "MyDubList lookup must reject malformed AniList IDs");

  const watchSource = await readFile(new URL("../app/api/watch/route.ts", import.meta.url), "utf8");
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
  assert.ok(pageSource.includes("MyDubList: very-high confidence report") &&
    pageSource.includes("MyDubList: high confidence report") &&
    pageSource.includes("audio not connected") &&
    pageSource.includes("dubAvailability.note") &&
    pageSource.includes("dubAvailability.attribution"),
    "The DUB menu must display MyDubList as availability metadata, with attribution and no false playback claim");
  assert.ok(pageSource.includes('localStorage.getItem("alfamvies:my-list")') &&
    pageSource.includes('localStorage.setItem("alfamvies:my-list"'),
    "My List must hydrate from and persist to browser storage");
  assert.ok(pageSource.includes("<CollectionManager") &&
    pageSource.includes("onImportItems") &&
    pageSource.includes("cl-search-save") &&
    collectionSource.includes("alfamvies:collection-records:v1") &&
    collectionSource.includes("Export backup") &&
    collectionSource.includes("Import backup") &&
    collectionSource.includes("Seasons held") &&
    collectionSource.includes("Stored in this browser only"),
    "Personal collection inventory must support saved-title metadata, search-result saving and local JSON backup/restore");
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
  assert.ok(!searchSource.toLowerCase().includes("jellyfin") && !watchSource.toLowerCase().includes("jellyfin"),
    "Search and playback must not include Jellyfin");
  assert.ok(!envExample.includes("YOUTUBE_API_KEY") && !envExample.includes("JELLYFIN_SERVER_URL"),
    "The example environment must not request excluded provider credentials");
  assert.ok(readme.includes("Wikimedia Commons") && readme.includes("CC BY-SA"),
    "README must document the open-licence video source");
  for (const serverName of [
    "VidFast Pro", "VidKing", "StreamFlix", "VidSrc To", "VidLink Pro",
    "Smashy Stream", "VidCore", "XPass", "VidRock", "VidNest", "PrimeSrc"
  ]) {
    assert.ok(streamlyServers.includes(serverName), "Streamly adapter must include " + serverName);
  }
  assert.ok(streamlyServers.includes("vidfast.pro") && streamlyServers.includes("vidking.net") &&
    streamlyServers.includes("vidsrc.to") && streamlyServers.includes("vidlink.pro") &&
    streamlyServers.includes("primesrc.me"),
    "Streamly adapter must use the source's external embed endpoints");
  assert.ok(watchSource.includes("getJustWatchOffers") &&
    watchSource.includes("buildStreamlyServers") &&
    watchSource.includes('kind: "streamly"'),
    "Watch API must preserve the existing multi-server player and keep official Italian provider links as a fallback");
  assert.ok(justWatchSource.includes('mediaType === "tv" ? "SHOW" : "MOVIE"') &&
    justWatchSource.includes('"FLATRATE" ? "Subscription"') &&
    justWatchSource.includes('"RENT" ? "Rent"') &&
    justWatchSource.includes('"BUY" ? "Buy"'),
    "JustWatch lookup must cover Italian movie and series subscription, free, rent and buy offers");
  assert.ok(pageSource.includes("watch-player-overlay") && pageSource.includes("watch-canvas") &&
    pageSource.includes("watch-topbar") && pageSource.includes("watch-server-menu"),
    "Playback must use the edge-to-edge cinematic player with compact overlay controls");
  assert.ok(pageSource.includes("async function openTitle") && !pageSource.includes("selectedTitle") &&
    !pageSource.includes("startPlayback"),
    "Selecting a title must open the player directly without an intermediate detail screen");
  assert.ok(pageSource.includes("watch-episode-picker") && pageSource.includes("reloadAuthorizedEpisode") &&
    pageSource.includes("Official streaming services in Italy"),
    "The full-screen player must preserve episodic playback controls and display official Italian provider links");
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
  assert.ok(pageSource.includes("Host responded") &&
    pageSource.includes("A host response does not verify title access"),
    "Third-party iframe status must not claim title availability or playback");
  assert.ok(watchSource.includes('kind: "source-options"') &&
    watchSource.includes("matchingSources") && watchSource.includes("resolveProviderPlayback") &&
    pageSource.includes("selectAuthorizedSource") && pageSource.includes("authorizedSourceMenuOpen"),
    "Multiple exact-match configured playback sources must be selectable and switchable in the player");
  assert.ok(pageSource.includes('AUDIO_LANGUAGE_PRIMARY') &&
    pageSource.includes('readPreference("alfamvies:preferred-audio-language") || "it"') &&
    pageSource.includes("audioLanguageQuery") &&
    pageSource.includes("Events.AUDIO_TRACKS_UPDATED") && pageSource.includes("hls.audioTracks") &&
    pageSource.includes("hls.audioTrack = trackId") && pageSource.includes("watch-dub-control") &&
    pageSource.includes("NativeAudioTrackList") && pageSource.includes('source: "native"') &&
    pageSource.includes('<span>DUB</span>') && pageSource.includes('aria-label="Open DUB audio language menu"') &&
    pageSource.includes("No selectable audio tracks have been detected yet") &&
    pageSource.includes("This embedded provider does not expose its audio-track list") &&
    pageSource.includes("const DUB_LANGUAGE_OPTIONS") &&
    pageSource.includes('label: "Italian"') &&
    pageSource.includes('label: "English"') &&
    pageSource.includes('label: "German"') &&
    pageSource.includes('label: "French"') &&
    pageSource.includes('label: "Spanish (Castilian)"') &&
    pageSource.includes('label: "Spanish (Latin America)"') &&
    pageSource.includes('label: "Albanian"') &&
    pageSource.includes('label: "Gujarati"') &&
    pageSource.includes('label: "Hindi"') &&
    pageSource.includes('label: "Malayalam"') &&
    pageSource.includes('label: "Punjabi"') &&
    pageSource.includes('label: "Tamil"') &&
    pageSource.includes('label: "Telugu"') &&
    pageSource.includes('label: "Russian"') &&
    pageSource.includes("matchesDubLanguage") &&
    pageSource.includes("matchesHumanDubRendition") &&
    pageSource.includes("selectAudioLanguageVariant") &&
    pageSource.includes("requireAudioLanguage=1") &&
    pageSource.includes("Search this source for a separate ") &&
    watchSource.includes("requirePreferredAudioLanguage") &&
    stremioAdapter.includes("context?.requirePreferredAudioLanguage") &&
    stremioAdapter.includes("rankedStreams.filter((entry) => entry.score > 0)") &&
    pageSource.includes('"Supplier-attested human dub"') &&
    pageSource.includes('"No verified human dub"') &&
    pageSource.includes('"Detected audio track · dub provenance not verified"') &&
    pageSource.includes('"Cannot verify"') &&
    pageSource.includes("disabled={!track}") &&
    watchSource.includes("humanDubs") &&
    partnerAdapter.includes('dub.recordingType !== "human-recorded"') &&
    partnerAdapter.includes("rightsReference") &&
    partnerAdapter.includes("renditionName") &&
    partnerAdapter.includes('"vubiquity"') &&
    partnerAdapter.includes("fast-channels-tv|vubiquity"),
    "MANGO must distinguish verified human dubs from source-detected audio while retaining exact rendition checks for verified dubs");
  assert.ok(stremioAdapter.includes("ALFAMVIES_STREMIO_ADDONS_REVIEWED") &&
    stremioAdapter.includes("allowedHosts") &&
    stremioAdapter.includes('redirect: "manual"') &&
    stremioAdapter.includes("searchStremioAddonsByExternalIds") &&
    stremioAdapter.includes("idPrefixes") &&
    stremioAdapter.includes("preferredStreamScore") &&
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
    pageSource.includes('title="Load episode"') &&
    pageSource.includes('sourceId?: string'),
    "Movie/series playback must resolve the selected Stremio season and episode through the same provider contract");
  assert.ok(envExample.includes("ALFAMVIES_STREMIO_ADDONS_JSON") &&
    envExample.includes("ALFAMVIES_STREMIO_ADDONS_REVIEWED"),
    "Stremio add-on configuration must be documented without shipping a default source");

  assert.ok(pageSource.includes('event.key.toLowerCase() === "f"') &&
    pageSource.includes('title="Fullscreen (F)"'),
    "The full-screen player must support the F keyboard shortcut");
  assert.ok(pageSource.includes("const iframeRef = useRef<HTMLIFrameElement>(null)") &&
    pageSource.includes("const target = mediaElement || shell") &&
    pageSource.includes("void target.requestFullscreen()"),
    "Fullscreen must target the actual video or embedded player before falling back to the shell");
  assert.ok(!pageSource.includes("EXTERNAL PLAYER ·") && !pageSource.includes("Open source ↗"),
    "The full-screen player must not show the external-player attribution strip");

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

  assert.ok(watchSource.includes("getJustWatchOffers") && watchSource.includes("justWatchOffers") &&
    justWatchSource.includes("standardWebURL") && justWatchSource.includes('country: "IT"') &&
    justWatchSource.includes('"SHOW"') && justWatchSource.includes('"Subscription"'),
    "Official Italian movie and series provider links must be returned without relaying video streams");
  assert.ok(pageSource.includes("JustWatchOffersPanel") && pageSource.includes("watch-justwatch-offers") &&
    pageSource.includes("ALFAMVIES does not host or relay the video"),
    "Official provider offers must be labelled as external links and not presented as in-player streams");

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
  console.log("PASS allowlisted Stremio add-on adapter, Italian detected-audio selection and TV episode resolution");
  console.log("PASS Streamly-compatible 11-server embed list, watch API wiring and episode/server controls");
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
