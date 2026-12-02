import assert from "node:assert/strict";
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
  assert.match(html, /REDGLASS/i, "Homepage HTML must contain the brand");
  console.log("PASS homepage: HTTP 200 and REDGLASS HTML rendered");

  const search = await request("/api/search?q=Hulk", 20000);
  assert.equal(search.status, 200, "Movie search must return HTTP 200");
  const searchBody = await search.json();
  assert.ok(Array.isArray(searchBody.results), "Search response must contain a results array");
  assert.equal(typeof searchBody.configured, "boolean", "Search response must expose catalogue configuration state");
  for (const movie of searchBody.results) {
    assert.equal(typeof movie.id, "string", "Every search result must have a movie ID");
    assert.equal(typeof movie.title, "string", "Every search result must have a title");
  }
  console.log("PASS search API: HTTP 200, valid JSON and normalized movie results (" + searchBody.results.length + " results)");
  console.log("TMDB catalogue token configured:", searchBody.configured);
  console.log("Hulk search titles:", searchBody.results.map((movie) => movie.title).join(" | ") || "(none)");
  assert.ok(
    searchBody.results.some((movie) => movie.title.toLowerCase().includes("hulk")),
    "Hulk search must return commercial catalogue results even without a TMDB token"
  );
  assert.ok(
    searchBody.results.some((movie) => movie.id.startsWith("cinemeta:")),
    "No-key catalogue fallback must return a Cinemeta IMDb identifier"
  );
  console.log("PASS commercial catalogue fallback: Hulk returned without a TMDB API token");

  const nightSearch = await request("/api/search?q=Night%20of%20the%20Living%20Dead", 20000);
  assert.equal(nightSearch.status, 200, "Known film search must return HTTP 200");
  const nightSearchBody = await nightSearch.json();
  assert.ok(Array.isArray(nightSearchBody.results), "Known film search must return a results array");
  const nightFromSearch = nightSearchBody.results.find((movie) => movie.id === "archive:NightOfTheLivingDead1968-Restored");
  assert.ok(nightFromSearch, "Search must find the known playable archive film");
  const selectedWatch = await request("/api/watch?id=" + encodeURIComponent(nightFromSearch.id), 20000);
  assert.equal(selectedWatch.status, 200, "Watch Now for a search result must return HTTP 200");
  const selectedWatchBody = await selectedWatch.json();
  assert.equal(selectedWatchBody.kind, "direct", "Watch Now for a playable search result must resolve direct playback");
  console.log("PASS search-to-watch flow: " + nightFromSearch.title + " resolves directly from its movie card");

  const hulkCard = searchBody.results.find((movie) => movie.id.startsWith("cinemeta:") && movie.title.toLowerCase().includes("hulk"));
  assert.ok(hulkCard, "Hulk movie card must use a Cinemeta ID");
  const hulkWatch = await request("/api/watch?id=" + encodeURIComponent(hulkCard.id), 25000);
  assert.equal(hulkWatch.status, 200, "Cinemeta movie card Watch Now must return HTTP 200");
  const hulkWatchBody = await hulkWatch.json();
  assert.ok(
    ["direct", "youtube", "providers"].includes(hulkWatchBody.kind),
    "Cinemeta movie card Watch Now must resolve movie metadata and proceed to a playback/provider lookup"
  );
  console.log("PASS commercial movie Watch Now: " + hulkCard.title + " resolved as '" + hulkWatchBody.kind + "'");

  const invalidWatch = await request("/api/watch?id=not-a-movie");
  assert.equal(invalidWatch.status, 400, "Invalid movie IDs must be rejected cleanly");
  console.log("PASS watch validation: malformed IDs return HTTP 400");

  const movieWatch = await request("/api/watch?id=tmdb%3A1927", 30000);
  assert.equal(movieWatch.status, 200, "Watch resolver must return a handled response for a valid TMDB-style ID");
  const watchBody = await movieWatch.json();
  assert.ok(
    ["direct", "youtube", "providers", "alternative"].includes(watchBody.kind),
    "Watch resolver must return a documented response kind"
  );
  console.log("PASS watch resolver: HTTP 200, handled response kind '" + watchBody.kind + "'");

  const archiveWatch = await request(
    "/api/watch?id=archive%3ANightOfTheLivingDead1968-Restored",
    20000
  );
  assert.equal(archiveWatch.status, 200, "Known archive film must return HTTP 200");
  const archiveBody = await archiveWatch.json();
  assert.equal(archiveBody.kind, "direct", "Known playable archive film must resolve to a direct video");
  assert.equal(new URL(archiveBody.film.videoUrl).protocol, "https:", "Direct film must include an HTTPS video URL");
  console.log("PASS direct playback resolver: Night of the Living Dead resolved to a direct stream");

  const videoResponse = await fetch(archiveBody.film.videoUrl, {
    headers: { Range: "bytes=0-1023" },
    signal: AbortSignal.timeout(20000)
  });
  assert.ok([200, 206].includes(videoResponse.status), "Direct film stream must accept a byte-range or full response");
  assert.match(videoResponse.headers.get("content-type") || "", /video|octet-stream/i, "Direct stream must return a video-compatible content type");
  const reader = videoResponse.body?.getReader();
  assert.ok(reader, "Direct stream must have a readable body");
  const firstChunk = await reader.read();
  assert.ok(firstChunk.value && firstChunk.value.length > 0, "Direct film stream must return video bytes");
  await reader.cancel();
  console.log("PASS direct stream delivery: HTTP " + videoResponse.status + ", " + firstChunk.value.length + " bytes read");

  console.log("All REDGLASS smoke tests passed.");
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
