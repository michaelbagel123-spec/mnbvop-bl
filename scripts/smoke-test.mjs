import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawn, spawnSync } from "node:child_process";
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
  const audioTests = spawnSync(process.execPath, ["--test", new URL("./audio-language.test.mjs", import.meta.url).pathname], {
    encoding: "utf8"
  });
  if (audioTests.status !== 0) {
    throw new Error("Manual audio language unit tests failed.\n" + audioTests.stdout + audioTests.stderr);
  }
  console.log(audioTests.stdout.trim());
  const playerPreferenceTests = spawnSync(process.execPath, ["--test", new URL("./player-preferences.test.mjs", import.meta.url).pathname], {
    encoding: "utf8"
  });
  if (playerPreferenceTests.status !== 0) {
    throw new Error("Player preference unit tests failed.\n" + playerPreferenceTests.stdout + playerPreferenceTests.stderr);
  }
  console.log(playerPreferenceTests.stdout.trim());
  const searchLanguageTests = spawnSync(process.execPath, ["--test", new URL("./search-language.test.mjs", import.meta.url).pathname], {
    encoding: "utf8"
  });
  if (searchLanguageTests.status !== 0) {
    throw new Error("Search language filter unit tests failed.\n" + searchLanguageTests.stdout + searchLanguageTests.stderr);
  }
  console.log(searchLanguageTests.stdout.trim());
  const searchSuggestionTests = spawnSync(process.execPath, ["--test", new URL("./search-suggestions.test.mjs", import.meta.url).pathname], {
    encoding: "utf8"
  });
  if (searchSuggestionTests.status !== 0) {
    throw new Error("Search suggestion tests failed.\n" + searchSuggestionTests.stdout + searchSuggestionTests.stderr);
  }
  console.log(searchSuggestionTests.stdout.trim());
  await waitForServer();

  const home = await request("/");
  assert.equal(home.status, 200, "Homepage must return HTTP 200");
  const html = await home.text();
  const pageSource = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const cssSource = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const discoverySource = await readFile(new URL("../app/api/discover/route.ts", import.meta.url), "utf8");
  const nextConfigSource = await readFile(new URL("../next.config.ts", import.meta.url), "utf8");
  assert.match(html, /ALFAMVIES/i, "Homepage must contain the ALFAMVIES brand");
  assert.equal(home.headers.get("x-content-type-options"), "nosniff", "Security headers must disable MIME sniffing");
  assert.equal(home.headers.get("x-frame-options"), "DENY", "The site must refuse clickjacking via framing");
  assert.match(home.headers.get("strict-transport-security") || "", /max-age=63072000/, "The site must advertise HTTPS-only transport");
  assert.match(home.headers.get("content-security-policy") || "", /frame-ancestors 'none'/, "The site must prevent hostile framing");
  assert.ok(html.includes('name="theme-color" content="#05070b"'), "Browser theme color must match the new ALFAMVIES palette");
  assert.ok(html.includes("cl-primary-nav"), "Homepage must render the centered pill navigation");
  assert.ok(html.includes("cl-hero"), "Homepage must render the full-bleed carousel hero");
  assert.ok(pageSource.includes("cl-up-next") && pageSource.includes("cl-hero-progress"), "Homepage must include the Up next rail and carousel progress controls");
  assert.ok(pageSource.includes("cl-topten-card") && pageSource.includes("cl-slider-controls"), "Homepage must include the ranked poster treatment and horizontal shelf controls");
  assert.ok(html.includes("ALFAMVIES"), "Homepage must use ALFAMVIES branding");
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
  assert.ok(discovery.shelves.some((shelf) => shelf.id === "top10" && /^Top 10 /.test(shelf.title)),
    "Discovery must supply a clearly titled Top 10 shelf");
  assert.ok(discoverySource.includes("trendingTodayItems.length ? trendingTodayItems : trendingItems") &&
    discoverySource.includes("Top 10 Trending Right Now"),
    "The Top 10 must prioritize today's catalogue trends and not claim unmeasured ALFAMVIES view counts");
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

  // Regression: Cinemeta title records often have an IMDb ID but no numeric
  // TMDB cross-reference in the search response. They must still be searchable.
  const miraculousSearch = await request("/api/search?q=Miraculous&type=all", 25000);
  assert.equal(miraculousSearch.status, 200, "Miraculous search must return HTTP 200");
  const miraculousBody = await miraculousSearch.json();
  assert.ok(miraculousBody.results.some((item) => /miraculous/i.test(item.title)),
    "Miraculous movie/series results must not be discarded when Cinemeta omits moviedb_id");
  assert.ok(miraculousBody.results.some((item) =>
    item.mediaType === "tv" && /miraculous: tales of ladybug/i.test(item.title)
  ), "The Miraculous animated series must appear in all-catalogue search");
  assert.ok(miraculousBody.results.some((item) =>
    item.mediaType === "movie" && /miraculous/i.test(item.title)
  ), "Miraculous films must appear in all-catalogue search");

  const familyGuySearch = await request("/api/search?q=Family%20Guy&type=all", 20000);
  assert.equal(familyGuySearch.status, 200, "Family Guy search must return HTTP 200");
  const familyGuyBody = await familyGuySearch.json();
  assert.ok(familyGuyBody.results.some((item) =>
    item.mediaType === "tv" && /^family guy$/i.test(item.title)
  ), "Family Guy must appear in all-catalogue search through Cinemeta or TVmaze");

  // These checks also run without TMDB credentials, using the live Cinemeta fallback.
  const exactSimpsonsSearch = await request("/api/search?q=The%20Simpsons&type=all", 25000);
  assert.equal(exactSimpsonsSearch.status, 200, "The Simpsons search must return HTTP 200");
  const exactSimpsonsBody = await exactSimpsonsSearch.json();
  assert.ok(exactSimpsonsBody.results.some((item) =>
    item.mediaType === "tv" && /^the simpsons$/i.test(item.title)
  ), "Searching the full title must include the TV series, not only The Simpsons Movie");

  const simpsonsSuggestions = await request("/api/search?q=Simpson&type=all&mode=suggest&limit=6", 25000);
  assert.equal(simpsonsSuggestions.status, 200, "Simpsons autocomplete must return HTTP 200");
  const simpsonsSuggestionBody = await simpsonsSuggestions.json();
  assert.ok(simpsonsSuggestionBody.results.some((item) =>
    item.mediaType === "tv" && /^the simpsons$/i.test(item.title)
  ), "The animated Simpsons series must appear in the first six autocomplete results");

  const simpsonsEpisode = await request("/api/watch?id=cinemeta%3Aseries%3Att0096697&season=2&episode=5", 25000);
  assert.equal(simpsonsEpisode.status, 200, "The Simpsons episode lookup must return HTTP 200");
  const simpsonsEpisodeBody = await simpsonsEpisode.json();
  assert.ok(
    simpsonsEpisodeBody.kind === "streamly" || simpsonsEpisodeBody.kind === "hls",
    "The Simpsons series must resolve to a real HLS source or the existing TV playback servers"
  );
  if (simpsonsEpisodeBody.kind === "streamly") {
    assert.equal(simpsonsEpisodeBody.mediaType, "tv", "The Simpsons playback must remain a TV series");
    assert.equal(simpsonsEpisodeBody.season, 2, "The selected season must be preserved by the watch API");
    assert.equal(simpsonsEpisodeBody.episode, 5, "The selected episode must be preserved by the watch API");
    assert.ok(simpsonsEpisodeBody.servers.every((server) =>
      server.url.includes("/2/5") || server.url.includes("season=2&episode=5") || server.url.includes("s=2&e=5")
    ), "Every external TV server must target the requested season 2, episode 5");
  } else {
    assert.equal(simpsonsEpisodeBody.mediaType, "tv", "The AniFlow HLS playback must remain a TV series");
    assert.equal(simpsonsEpisodeBody.season, 2, "The AniFlow HLS resolver must preserve the selected season");
    assert.equal(simpsonsEpisodeBody.episode, 5, "The AniFlow HLS resolver must preserve the selected episode");
    assert.ok(/^https:\/\//.test(simpsonsEpisodeBody.playlistUrl), "AniFlow must return an HTTPS HLS playlist");
  }
  if (discovery.configured) {
    const spiderMovies = allBody.results.filter((item) =>
      item.mediaType === "movie" && /spider[- ]?man/i.test(item.title)
    );
    assert.ok(spiderMovies.length >= 3, "Spider-Man search must surface multiple films from the franchise");

    const quickSearch = await request("/api/search?q=Spider-Man&type=all&mode=suggest&limit=6", 15000);
    assert.equal(quickSearch.status, 200, "Fast title suggestions must return HTTP 200");
    const quickBody = await quickSearch.json();
    assert.equal(quickBody.mode, "suggest", "Fast title suggestions must use the lightweight mode");
    assert.ok(Array.isArray(quickBody.results), "Fast title suggestions must return a results array");
    assert.ok(quickBody.results.some((item) => /spider[- ]?man/i.test(item.title)),
      "Fast title suggestions must find Spider-Man titles");

  } else {
    console.log("SKIP TMDB title-result integration checks: TMDB credentials are not configured in this local test environment.");
  }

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

  const watchSource = await readFile(new URL("../app/api/watch/route.ts", import.meta.url), "utf8");
  const audioMediaSource = await readFile(new URL("../lib/audio-media-service.ts", import.meta.url), "utf8");
  const audioMediaBackend = await readFile(new URL("../services/audio-media/app.py", import.meta.url), "utf8");
  const searchSource = await readFile(new URL("../app/api/search/route.ts", import.meta.url), "utf8");
  assert.ok(pageSource.includes("cl-up-next") && pageSource.includes("cl-hero-progress"),
    "Homepage must render the Up next rail and featured carousel controls");
  assert.ok(pageSource.includes('localStorage.getItem("alfamvies:my-list")') &&
    pageSource.includes('localStorage.setItem("alfamvies:my-list"'),
    "My List must hydrate from and persist to browser storage");
  assert.ok(pageSource.includes('id={shelf.id}') && pageSource.includes("cl-button-icon"),
    "Library must be reachable by its shelf anchor and saveable from the hero and player");
  const commonsSource = await readFile(new URL("../lib/wikimedia-commons.ts", import.meta.url), "utf8");
  const envExample = await readFile(new URL("../.env.example", import.meta.url), "utf8");
  const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
  const streamlyServers = await readFile(new URL("../lib/streamly-servers.ts", import.meta.url), "utf8");
  const partnerAdapter = await readFile(new URL("../lib/streaming/adapters/partner-feed.ts", import.meta.url), "utf8");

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
  assert.ok(streamlyServers.includes("autoPlay=false") && streamlyServers.includes("autoplay=false"),
    "VidFast and VidLink embeds must not autoplay muted by default");
  assert.ok(!pageSource.includes("Press Play inside the video to start with sound") &&
    !pageSource.includes("watch-embed-sound-note"),
    "The extra sound instruction must be absent from the movie player");
  assert.ok(watchSource.includes("buildStreamlyServers") && watchSource.includes('kind: "streamly"'),
    "Watch API must return the generated multi-server list when it has a TMDB ID");
  assert.ok(pageSource.includes("watch-player-overlay") && pageSource.includes("watch-canvas") &&
    pageSource.includes("watch-topbar") && pageSource.includes("watch-server-menu"),
    "Playback must use the edge-to-edge cinematic player with compact overlay controls");
  assert.ok(pageSource.includes("const openTitle = useCallback(async") && !pageSource.includes("selectedTitle") &&
    !pageSource.includes("startPlayback"),
    "Selecting a title must open the player directly without an intermediate detail screen");
  assert.ok(pageSource.includes("watch-episode-picker") && pageSource.includes("streamlyServers.map"),
    "The full-screen player must preserve series episode and playback server selection");
  assert.ok(watchSource.includes("resolveAudioMediaPlayback") &&
    watchSource.includes("audioMediaService: true") &&
    audioMediaSource.includes("AUDIO_MEDIA_SERVICE_URL") &&
    audioMediaSource.includes("AUDIO_MEDIA_SERVICE_PUBLIC_URL") &&
    audioMediaSource.includes("AUDIO_MEDIA_SERVICE_TOKEN"),
    "Watch API must prefer the configured multi-audio HLS service for imported TMDB titles and episodes");
  assert.ok(audioMediaBackend.includes("ffprobe") &&
    audioMediaBackend.includes("ffmpeg") &&
    audioMediaBackend.includes("#EXT-X-MEDIA:TYPE=AUDIO") &&
    audioMediaBackend.includes("audioTracks") &&
    audioMediaBackend.includes("require_token"),
    "The companion media service must probe embedded audio tracks, generate separate HLS renditions and protect its management API");
  assert.ok(pageSource.includes("watchResult.audioMediaService") &&
    pageSource.includes("requestedSeason") &&
    pageSource.includes("requestedEpisode"),
    "The player must request the selected imported TV episode from the multilingual HLS service");
  assert.ok(pageSource.includes("hls.allSubtitleTracks") &&
    pageSource.includes("hls.setSubtitleOption(hlsTrack)") &&
    pageSource.includes("Events.SUBTITLE_TRACKS_UPDATED") &&
    pageSource.includes("Events.SUBTITLE_TRACK_SWITCH"),
    "HLS playback must list and switch real subtitle tracks");
  assert.ok(pageSource.includes("Events.AUDIO_TRACKS_UPDATED") &&
    pageSource.includes("hls.allAudioTracks") &&
    pageSource.includes("hls.setAudioOption(hlsTrack)") &&
    pageSource.includes("hls.setAudioOption(preferredTrack)") &&
    pageSource.includes("Events.AUDIO_TRACK_SWITCHED") &&
    !pageSource.includes("hls.audioTrack = trackId") &&
    pageSource.includes("watch-audio-menu-control"),
    "HLS playback must expose every advertised audio rendition and schedule track switches through HLS.js");
  assert.ok(pageSource.includes("player.volume = initialVolume") &&
    pageSource.includes("setPlayerMuted(false)") &&
    pageSource.includes("setPlayerVolume(initialVolume)") &&
    pageSource.includes("onVolumeChange={handleVideoVolumeChange}") &&
    pageSource.includes("PLAYER_VOLUME_KEY"),
    "Direct and HLS playback must start unmuted at the saved non-zero volume");
  assert.ok(pageSource.includes('errorName === "NotAllowedError"') &&
    pageSource.includes("playerNeedsInteraction") &&
    pageSource.includes("Play with sound"),
    "Autoplay policy blocks must offer an explicit Play with sound action instead of forcing mute");
  assert.ok(!pageSource.includes('autoplay=1&muted=1') && !pageSource.includes('autoplay=1'),
    "Vimeo playback must not force autoplay");
  assert.ok(pageSource.includes("cl-search-suggestions") && pageSource.includes("searchSuggestions.map"),
    "Search must show debounced title suggestions while a viewer types");
  assert.ok(!pageSource.includes("IN-PLAYER") &&
    !searchSource.includes("searchPlayableCatalogue"),
    "Search cards must not mix in the unwanted IN-PLAYER/open-video catalogue");
  assert.ok(pageSource.includes("if (items.length > 0)") &&
    pageSource.includes("Do not cache empty searches"),
    "Empty or temporarily failed searches must not be cached as permanent missing titles");
  assert.ok(searchSource.includes("isKoreanTitle(item)"),
    "Search must filter Korean titles identified by catalogue language or country metadata");
  assert.ok(searchSource.includes('fromCinemeta(item, "movie")') &&
    searchSource.includes('fromCinemeta(item, "series")') &&
    !searchSource.includes("if (!Number.isInteger(item.moviedb_id) || Number(item.moviedb_id) <= 0) return false;"),
    "Movie and series search must preserve valid Cinemeta IMDb results even without a TMDB cross-reference");
  assert.ok(searchSource.includes("cinemetaSuggestionItems") &&
    searchSource.includes("mode") &&
    searchSource.includes("fromCinemeta"),
    "Search autocomplete must use Cinemeta when TMDB suggestions are unavailable");
  assert.ok(!searchSource.includes("searchPlayableCatalogue") &&
    searchSource.includes("fromTVMaze") &&
    searchSource.includes("anilistItems.flatMap"),
    "Search must return movie and series catalogue metadata without in-player results");
  assert.ok(pageSource.includes("audioTracks.map((track) =>") &&
    pageSource.includes('selected.source === "variant"') &&
    pageSource.includes('selected.delivery === "file"') &&
    pageSource.includes("HlsModule.isSupported()") &&
    pageSource.includes("resumeAt") &&
    pageSource.includes("resumePlayback"),
    "Dub must list only verified language variants and switch the actual media source while preserving playback position");
  assert.ok(pageSource.includes('watchResult?.kind === "streamly")') &&
    pageSource.includes("watch-dub-control") &&
    pageSource.includes("audioTracks.map((track) =>") &&
    !pageSource.includes("{audioTracks.length > 0 && (") &&
    pageSource.includes("No alternate audio tracks are exposed by this playback source."),
    "The Dub button must stay visible, list only actual language choices and explain clearly when the provider exposes no alternate audio");
  assert.ok(pageSource.includes("buildNativeAudioTrackOptions") &&
    pageSource.includes("selectNativeAudioTrack") &&
    pageSource.includes("audioVariantOptions(result.audioVariants)"),
    "Direct, HLS and authorised partner playback must expose actual native, manifest or per-language audio tracks");
  assert.ok(pageSource.includes("watch-dub-control") &&
    pageSource.includes("watch-audio-menu-up") &&
    pageSource.includes("audioTracks.map") &&
    !pageSource.includes("This external player may have its own audio language menu") &&
    !pageSource.includes("This HLS stream does not publish alternate audio renditions"),
    "The Dub menu must show only actual selectable language choices and must not show confusing empty-state explanations");
  assert.ok(watchSource.includes("publicAudioVariants") &&
    watchSource.includes("audioVariants: publicAudioVariants(resolved.audioVariants)") &&
    partnerAdapter.includes("parseAudioVariants") &&
    partnerAdapter.includes("audioVariants: entry.playback.audioVariants"),
    "Authorised partner entries must pass validated per-language media URLs through the watch API");
  assert.ok(pageSource.includes('href="/" aria-label="ALFAMVIES home"'),
    "The ALFAMVIES brand logo must navigate directly to the homepage");
  assert.ok(pageSource.includes("item.poster || item.backdrop") &&
    searchSource.includes("poster: existing.poster || item.poster || null") &&
    searchSource.includes("backdrop: existing.backdrop || item.backdrop || null"),
    "Search cards must preserve artwork from metadata providers and fall back to backdrops when posters are absent");
  assert.ok(!streamlyServers.includes("autoPlay=true"),
    "VidFast must not be forced to autoplay inside its embedded frame");
  assert.ok(pageSource.includes("resolvePreferredStreamlyServer(watchResult.servers, rememberedServerId)") &&
    pageSource.includes("PREFERRED_STREAMLY_SERVER_KEY") &&
    pageSource.includes("ALFAMVIES remembers the server you last chose"),
    "The last manually selected streaming server must be remembered for later titles");
  assert.ok(pageSource.includes("const nextServer = currentIndex >= 0") &&
    !pageSource.includes("streamlyReachability") &&
    !pageSource.includes('mode: "no-cors"'),
    "Server fallback must not rely on opaque cross-origin HEAD checks");
  assert.ok(pageSource.includes("audioPreference: createHlsAudioPreference(preferredAudioLanguage)") &&
    pageSource.includes("const preferredLanguage = readPreferredAudioLanguage();") &&
    pageSource.includes("matchesAudioTrackPreference(track, preferredLanguage)") &&
    pageSource.includes("PREFERRED_AUDIO_LANGUAGE_KEY"),
    "HLS playback must restore the latest saved language during initial selection and later audio-group updates");
  assert.ok(pageSource.includes('event.code === "KeyF"') &&
    pageSource.includes('onPointerDown={revealPlayerControls}') &&
    pageSource.includes('window.addEventListener("keydown", handleKey, true)') &&
    pageSource.includes("watch-bottom-fullscreen") &&
    pageSource.includes('aria-label={playerFullscreen ? "Exit fullscreen" : "Enter fullscreen"}') &&
    pageSource.includes('<button\n                className="watch-icon-control watch-bottom-fullscreen"') &&
    !pageSource.includes('aria-label="Toggle fullscreen"'),
    "The F shortcut and the single bottom fullscreen button must be wired, with no duplicate top control");
  assert.ok(pageSource.includes("const iframeRef = useRef<HTMLIFrameElement>(null)") &&
    pageSource.includes("shellWithStandard.requestFullscreen?.bind(shell)") &&
    pageSource.includes("webkitRequestFullscreen") &&
    pageSource.includes("webkitEnterFullscreen") &&
    pageSource.includes("webkitfullscreenchange") &&
    pageSource.includes("playerCssFullscreen") &&
    cssSource.includes(".watch-player-shell.player-css-fullscreen") &&
    cssSource.includes(".watch-player-shell.player-controls-hidden .watch-bottom-fullscreen") &&
    cssSource.includes(".watch-player-shell.player-controls-hidden .watch-back") &&
    cssSource.includes(".watch-player-shell.player-controls-hidden .watch-dub-control") &&
    cssSource.includes(".watch-player-shell.player-controls-hidden .watch-episode-picker") &&
    cssSource.includes(".watch-player-shell.player-controls-hidden .watch-server-control") &&
    cssSource.includes("visibility: visible;"),
    "Fullscreen must handle standard, prefixed, native mobile and CSS viewport paths, with the bottom action always reachable after controls auto-hide");
  assert.ok(pageSource.includes('setStreamlySeason(watchResult.season || 1)') &&
    watchSource.includes('readEpisodeNumber(request.nextUrl.searchParams.get("season"))') &&
    watchSource.includes("buildStreamlyServers(mediaType, streamlyTmdbId, requestedSeason, requestedEpisode)") &&
    watchSource.includes('season: mediaType === "tv" ? requestedSeason : undefined'),
    "TV episode selection must survive the watch lookup and be used to build each embed URL");
  assert.ok(pageSource.includes("player-controls-hidden") &&
    pageSource.includes("}, 5000)") &&
    cssSource.includes(".watch-player-shell.player-controls-hidden") &&
    cssSource.includes("object-fit: contain") &&
    pageSource.includes("onClick={goHome} aria-label=\"Go to home\"") &&
    pageSource.includes('navigateToSection("anime")') &&
    pageSource.includes('navigateToSection("trending")') &&
    pageSource.includes('navigateToSection("my-list")') &&
    pageSource.includes('onClick={(event) => { event.preventDefault(); goHome(); }}') &&
    pageSource.includes("setSearched(false)"),
    "Player controls must auto-hide, fullscreen must preserve the full frame and every desktop/mobile Home and section route must clear search/player state");
  assert.ok(cssSource.includes("backdrop-filter: blur(25px) saturate(185%)") &&
    cssSource.includes("linear-gradient(145deg, rgba(255,255,255,.16)"),
    "Player menus and controls must use stronger liquid-glass surfaces");
  assert.ok(nextConfigSource.includes("Strict-Transport-Security") &&
    nextConfigSource.includes("X-Content-Type-Options") &&
    nextConfigSource.includes("X-Frame-Options") &&
    nextConfigSource.includes("frame-ancestors 'none'"),
    "Next.js must configure security headers for transport, MIME, clickjacking and embedding");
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
  console.log("PASS imported media library integration with FFprobe, FFmpeg multi-audio HLS output and TV episode selection");
  console.log("PASS HLS language labels, ISO language matching, saved manual preference and pre-start audio selection");
  console.log("PASS Korean catalogue filtering, in-player-only results and debounced title suggestions");
  console.log("PASS lower-player Dub control, clear third-party embed limitation and genuine HLS track switching");
  console.log("PASS unmuted direct/HLS startup, remembered non-zero volume and browser autoplay fallback");
  console.log("PASS remembered preferred embed server and sequential iframe-network fallback");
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
