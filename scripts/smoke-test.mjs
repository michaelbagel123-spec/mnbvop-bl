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
  assert.match(html, /ALFAMVIES/i, "Homepage must contain the ALFAMVIES brand");
  for (const category of ["Movies", "Series", "Anime", "Cartoons"]) {
    assert.ok(html.includes(category), "Homepage must expose " + category);
  }

  const search = await request("/api/search?q=Hulk&type=movie", 20000);
  assert.equal(search.status, 200, "Search endpoint must return HTTP 200");
  const body = await search.json();
  assert.equal(body.category, "movie", "Search must echo the requested category");
  assert.ok(Array.isArray(body.results), "Search must return a results array");
  assert.ok(!body.results.some((item) => String(item.id).startsWith("archive:")),
    "Search must not return Internet Archive sources");
  assert.ok(!body.catalogueSources?.includes("internet-archive"),
    "Search metadata must not advertise Internet Archive as a source");

  const archiveWatch = await request("/api/watch?id=archive%3Aanything");
  assert.equal(archiveWatch.status, 400, "Legacy archive IDs must no longer resolve");
  const invalidWatch = await request("/api/watch?id=not-a-title");
  assert.equal(invalidWatch.status, 400, "Malformed title IDs must be rejected");

  const jellyfinStatusResponse = await request("/api/jellyfin/status");
  assert.equal(jellyfinStatusResponse.status, 200, "Jellyfin status endpoint must return HTTP 200");
  const jellyfinStatus = await jellyfinStatusResponse.json();
  assert.equal(jellyfinStatus.configured, false, "Jellyfin must remain disabled when server credentials are not configured in CI");
  assert.equal(jellyfinStatus.connected, false, "An unconfigured Jellyfin server must not report connected");
  assert.ok(!("apiKey" in jellyfinStatus), "Jellyfin status must never expose an API key");

  const jellyfinProxy = await request("/api/jellyfin/proxy/Videos/00000000-0000-0000-0000-000000000000/master.m3u8");
  assert.equal(jellyfinProxy.status, 404, "Jellyfin proxy must fail closed when no server credentials are configured");

  const watchSource = await readFile(new URL("../app/api/watch/route.ts", import.meta.url), "utf8");
  const searchSource = await readFile(new URL("../app/api/search/route.ts", import.meta.url), "utf8");
  const tmdbSource = await readFile(new URL("../lib/tmdb.ts", import.meta.url), "utf8");
  const jellyfinSource = await readFile(new URL("../lib/jellyfin.ts", import.meta.url), "utf8");
  const discoverSource = await readFile(new URL("../app/api/discover/route.ts", import.meta.url), "utf8");
  const envExample = await readFile(new URL("../.env.example", import.meta.url), "utf8");
  assert.match(tmdbSource, /TMDB_API_KEY/, "TMDB v3 API key must be supported server-side");
  assert.match(tmdbSource, /TMDB_READ_ACCESS_TOKEN/, "TMDB Read Access Token must remain supported");
  assert.match(envExample, /JELLYFIN_SERVER_URL=/, "Jellyfin server URL must be documented");
  assert.match(envExample, /JELLYFIN_API_KEY=/, "Jellyfin API key must be documented");
  assert.match(envExample, /JELLYFIN_USER_ID=/, "Jellyfin user ID must be documented");
  assert.match(jellyfinSource, /X-Emby-Token/, "Jellyfin credentials must be attached only by the server integration");
  assert.match(searchSource, /searchJellyfin/, "Search must query the connected Jellyfin library");
  assert.match(jellyfinSource, /PlaybackInfo/, "Jellyfin playback must resolve media sources before creating an HLS URL");
  assert.match(jellyfinSource, /mediaSourceId/, "Jellyfin HLS URL must include the selected media source ID");
  assert.match(watchSource, /await jellyfinPlaybackUrl/, "Watch Now must await Jellyfin playback resolution");
  assert.match(discoverSource, /getCinemetaTop/, "Homepage must have a no-key Cinemeta discovery fallback");

  assert.ok(!watchSource.includes("archive.org") && !watchSource.includes("@/lib/archive"),
    "Playback resolver must not call Internet Archive");
  assert.ok(!searchSource.includes("archive.org") && !searchSource.includes("@/lib/archive"),
    "Search resolver must not call Internet Archive");

  console.log("PASS homepage and category navigation");
  console.log("PASS metadata search no longer includes Internet Archive");
  console.log("PASS legacy Archive playback IDs are rejected");
  console.log("PASS TMDB API key and Read Access Token configuration are supported");
  console.log("PASS Jellyfin status, server-only credentials and fail-closed proxy checks");
  console.log("NOTE: actual Jellyfin playback requires a reachable configured server and library.");
  console.log("NOTE: commercial supplier playback is not yet configured or end-to-end tested.");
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
