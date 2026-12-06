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

  const search = await request("/api/search?q=Cicada&type=movie", 25000);
  assert.equal(search.status, 200, "Search endpoint must return HTTP 200");
  const body = await search.json();
  assert.equal(body.category, "movie", "Search must echo the requested category");
  assert.ok(Array.isArray(body.results), "Search must return a results array");
  assert.ok(Array.isArray(body.catalogueSources), "Search must report its metadata and media sources");
  assert.ok(!body.results.some((item) => String(item.id).startsWith("archive:")),
    "Search must not return Internet Archive sources");
  assert.ok(!body.catalogueSources.includes("internet-archive"),
    "Search metadata must not advertise Internet Archive as a source");

  const invalidWatch = await request("/api/watch?id=not-a-title");
  assert.equal(invalidWatch.status, 400, "Malformed title IDs must be rejected");

  const watchSource = await readFile(new URL("../app/api/watch/route.ts", import.meta.url), "utf8");
  const searchSource = await readFile(new URL("../app/api/search/route.ts", import.meta.url), "utf8");
  const pageSource = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const commonsSource = await readFile(new URL("../lib/wikimedia-commons.ts", import.meta.url), "utf8");
  const envExample = await readFile(new URL("../.env.example", import.meta.url), "utf8");
  const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");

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

  assert.match(commonsSource, /cc-by-sa-4\.0/i, "Commons adapter must allow explicitly declared CC BY-SA 4.0 media");
  assert.ok(commonsSource.includes("upload") && commonsSource.includes("wikimedia.org"),
    "Commons adapter must restrict direct media to Wikimedia uploads");
  assert.ok(commonsSource.includes("youtube") && commonsSource.includes("archive") && commonsSource.includes("internet archive"),
    "Commons adapter must reject prohibited upstream credits");
  assert.ok(commonsSource.includes("LicenseUrl") && commonsSource.toLowerCase().includes("attribution"),
    "Commons adapter must require licence metadata and creator attribution");

  console.log("PASS homepage and category navigation");
  console.log("PASS catalogue search and source reporting");
  console.log("PASS YouTube and Jellyfin playback paths are removed");
  console.log("PASS Wikimedia Commons open-licence source adapter checks and attribution");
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
