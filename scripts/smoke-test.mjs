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
    if (server.exitCode !== null) {
      throw new Error("Next.js server exited before becoming ready.\n" + serverOutput);
    }
    try {
      const response = await request("/", 1500);
      if (response.ok) return;
    } catch {
      // The server is still starting.
    }
    await delay(500);
  }
  throw new Error("Next.js server did not become ready in 30 seconds.\n" + serverOutput);
}

try {
  await waitForServer();

  const home = await request("/");
  assert.equal(home.status, 200, "Homepage must return HTTP 200");
  const html = await home.text();
  assert.match(html, /ALFAMVIES/i, "Homepage HTML must contain the ALFAMVIES brand");
  for (const category of ["Movies", "Series", "Anime", "Cartoons"]) {
    assert.ok(html.includes(category), "Homepage must expose the " + category + " category");
  }
  console.log("PASS homepage: ALFAMVIES renders all four media categories");

  const clientSource = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(clientSource, /onClick=\{\(\) => void openTitle\(item\)\}/, "Selecting a title card must immediately call the playback resolver");
  assert.match(clientSource, /autoPlay/, "The in-page video player must attempt autoplay");
  assert.match(clientSource, /player\.play\(\)/, "The video player must attempt playback when the source resolves");
  console.log("PASS click-to-play UI: title selection opens the player and attempts autoplay");

  const hulkSearch = await request("/api/search?q=Hulk&type=movie", 20000);
  assert.equal(hulkSearch.status, 200, "Movie search must return HTTP 200");
  const hulkBody = await hulkSearch.json();
  assert.equal(hulkBody.category, "movie", "Search must echo the requested category");
  assert.ok(Array.isArray(hulkBody.results), "Search response must contain a results array");
  assert.ok(
    hulkBody.results.some((item) => item.title.toLowerCase().includes("hulk")),
    "Hulk search must return catalogue results"
  );
  console.log("PASS movie search: Hulk appears in movie results (" + hulkBody.results.length + " titles)");

  const seriesSearch = await request("/api/search?q=Breaking%20Bad&type=series", 20000);
  assert.equal(seriesSearch.status, 200, "Series search must return HTTP 200");
  const seriesBody = await seriesSearch.json();
  assert.equal(seriesBody.category, "series", "Series search must identify its category");
  assert.ok(Array.isArray(seriesBody.results), "Series search must return a results array");
  assert.ok(seriesBody.results.some((item) => item.mediaType === "tv"), "Series results must be typed as TV");
  console.log("PASS series catalogue: series results are typed separately from movies");

  for (const category of ["anime", "cartoon"]) {
    const response = await request("/api/search?q=Avatar&type=" + category, 20000);
    assert.equal(response.status, 200, category + " search must return HTTP 200");
    const body = await response.json();
    assert.equal(body.category, category, category + " response must retain category");
    assert.ok(Array.isArray(body.results), category + " response must contain a results array");
    console.log("PASS " + category + " catalogue endpoint: HTTP 200");
  }

  const nightSearch = await request("/api/search?q=Night%20of%20the%20Living%20Dead&type=movie", 20000);
  assert.equal(nightSearch.status, 200, "Known film search must return HTTP 200");
  const nightBody = await nightSearch.json();
  const playableCard = nightBody.results.find((item) =>
    item.id === "archive:NightOfTheLivingDead1968-Restored"
  );
  assert.ok(playableCard, "Search must find the known verified open-license film");
  assert.equal(playableCard.directAvailable, true, "Known open-license item must be marked playable");
  const selectedWatch = await request("/api/watch?id=" + encodeURIComponent(playableCard.id), 20000);
  assert.equal(selectedWatch.status, 200, "Selecting a playable card must return HTTP 200");
  const selectedBody = await selectedWatch.json();
  assert.equal(selectedBody.kind, "direct", "Selecting the known playable card must resolve a direct video");
  console.log("PASS search → select title → direct player: " + playableCard.title);

  const hulkCard = hulkBody.results.find((item) =>
    item.id.startsWith("cinemeta:movie:") && item.title.toLowerCase().includes("hulk")
  );
  if (hulkCard) {
    const hulkWatch = await request("/api/watch?id=" + encodeURIComponent(hulkCard.id), 30000);
    assert.equal(hulkWatch.status, 200, "Hulk playback lookup must return a handled HTTP response");
    const result = await hulkWatch.json();
    assert.ok(
      ["direct", "youtube", "vimeo", "providers", "alternative"].includes(result.kind),
      "Hulk lookup must return a documented playback state"
    );
    console.log("Hulk in-player status:", result.kind, "(only direct/youtube/vimeo count as playable)");
  }

  const invalidWatch = await request("/api/watch?id=not-a-title");
  assert.equal(invalidWatch.status, 400, "Invalid IDs must be rejected cleanly");
  console.log("PASS playback validation: malformed IDs return HTTP 400");

  const archiveWatch = await request("/api/watch?id=archive%3ANightOfTheLivingDead1968-Restored", 20000);
  assert.equal(archiveWatch.status, 200, "Known archive film must return HTTP 200");
  const archiveBody = await archiveWatch.json();
  assert.equal(archiveBody.kind, "direct", "Known playable film must resolve to a direct video");
  assert.equal(new URL(archiveBody.film.videoUrl).protocol, "https:", "Direct stream must use HTTPS");

  const videoResponse = await fetch(archiveBody.film.videoUrl, {
    headers: { Range: "bytes=0-1023" },
    signal: AbortSignal.timeout(20000)
  });
  assert.ok([200, 206].includes(videoResponse.status), "Direct film stream must return video bytes");
  assert.match(videoResponse.headers.get("content-type") || "", /video|octet-stream/i, "Stream must have a video-compatible content type");
  const reader = videoResponse.body?.getReader();
  assert.ok(reader, "Direct stream must have a readable body");
  const firstChunk = await reader.read();
  assert.ok(firstChunk.value && firstChunk.value.length > 0, "Stream must return video data");
  await reader.cancel();
  console.log("PASS stream delivery: HTTP " + videoResponse.status + ", " + firstChunk.value.length + " bytes read");

  console.log("All ALFAMVIES smoke tests passed. Commercial playback is counted only when a direct player source is actually returned.");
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
