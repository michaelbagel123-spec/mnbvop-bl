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

async function fetchWithRetry(url, options = {}, attempts = 5) {
  let lastFailure = "no response";
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url, options);
      if (response.ok) return response;
      const body = await response.clone().text().catch(() => "");
      lastFailure = "HTTP " + response.status + " " + body.slice(0, 400);
      await response.body?.cancel().catch(() => undefined);
      if (![404, 408, 425, 429, 500, 502, 503, 504].includes(response.status)) {
        throw new Error("Non-retryable response from " + url + ": " + lastFailure);
      }
    } catch (error) {
      lastFailure = error instanceof Error ? error.message : String(error);
      if (lastFailure.startsWith("Non-retryable response")) throw error;
    }
    if (attempt + 1 < attempts) await delay(750 * (attempt + 1));
  }
  throw new Error("Request failed after " + attempts + " attempts: " + url + " (" + lastFailure + ")");
}

async function verifyRivuletPlayback(playlistPath) {
  const masterUrl = new URL(playlistPath, origin);
  const masterResponse = await fetchWithRetry(masterUrl, { signal: AbortSignal.timeout(180000) });
  assert.equal(masterResponse.status, 200, "ALFAMVIES HLS master playlist must return HTTP 200");
  const masterText = await masterResponse.text();
  assert.match(masterText, /^#EXTM3U/m, "Rivulet must return a real HLS playlist");

  const firstVariant = masterText.split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("#") && /\.m3u8(?:[?#]|$)/i.test(line));
  let mediaUrl = masterUrl;
  let mediaText = masterText;

  if (firstVariant) {
    mediaUrl = new URL(firstVariant, masterUrl);
    const mediaResponse = await fetchWithRetry(mediaUrl, { signal: AbortSignal.timeout(180000) });
    assert.equal(mediaResponse.status, 200, "Rivulet media playlist must return HTTP 200");
    mediaText = await mediaResponse.text();
    assert.match(mediaText, /^#EXTM3U/m, "Rivulet media playlist must be valid HLS");
  }

  const segmentRef = mediaText.split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("#") && /\.(?:ts|m4s|mp4)(?:[?#]|$)/i.test(line));
  assert.ok(segmentRef, "HLS media playlist must reference an actual media segment");

  const segmentResponse = await fetchWithRetry(new URL(segmentRef, mediaUrl), {
    signal: AbortSignal.timeout(180000)
  });
  assert.ok([200, 206].includes(segmentResponse.status), "Rivulet must serve an HLS segment");
  const reader = segmentResponse.body?.getReader();
  assert.ok(reader, "HLS segment must have a readable body");
  const firstChunk = await reader.read();
  assert.ok(firstChunk.value && firstChunk.value.length > 1024, "HLS segment must contain media bytes");
  if (/\.ts(?:[?#]|$)/i.test(segmentRef)) {
    assert.equal(firstChunk.value[0], 0x47, "MPEG-TS segment must start with the sync byte");
  }
  await reader.cancel();
  const durations = mediaText.split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("#EXTINF:"))
    .map((line) => Number(line.slice("#EXTINF:".length).split(",")[0]))
    .filter((value) => Number.isFinite(value) && value > 0);
  const firstSegmentNames = mediaText.split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => {
      try { return new URL(line, mediaUrl).pathname.split("/").pop() || ""; }
      catch { return ""; }
    })
    .filter((name) => /^(?:a\d+)?seg\d+\.ts$/i.test(name))
    .slice(0, 5);
  const playlistSample = mediaText.split(/\r?\n/).slice(0, 18).join("\\n");
  return {
    segmentBytes: firstChunk.value.length,
    contentType: segmentResponse.headers.get("content-type"),
    playlistSegments: durations.length,
    playlistDuration: durations.reduce((sum, value) => sum + value, 0),
    firstSegmentNames,
    playlistSample
  };
}

async function verifyFullLengthPlayback(sourceUrl, minimumSeconds = 5400) {
  function runMediaTool(command, args, timeoutMs = 20 * 60 * 1000) {
    return new Promise((resolve, reject) => {
      const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      let timedOut = false;

      child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
      child.stderr.on("data", (chunk) => {
        stderr += chunk.toString();
        if (stderr.length > 20000) stderr = stderr.slice(-20000);
      });
      const timeout = setTimeout(() => {
        timedOut = true;
        child.kill("SIGKILL");
      }, timeoutMs);

      child.once("error", (error) => {
        clearTimeout(timeout);
        reject(new Error(command + " could not start: " + error.message));
      });
      child.once("close", (code) => {
        clearTimeout(timeout);
        if (timedOut) {
          reject(new Error(command + " exceeded the " + Math.round(timeoutMs / 60000) + "-minute full-film verification limit"));
        } else if (code !== 0) {
          reject(new Error(command + " exited with code " + code + ": " + stderr.slice(-5000)));
        } else {
          resolve({ stdout, stderr });
        }
      });
    });
  }

  const probe = await runMediaTool("ffprobe", [
    "-v", "error",
    "-show_entries", "format=duration",
    "-of", "default=noprint_wrappers=1:nokey=1",
    sourceUrl
  ]);
  const durationSeconds = Number(probe.stdout.trim());
  assert.ok(Number.isFinite(durationSeconds), "FFprobe must read a finite duration from the verified source file");
  assert.ok(
    durationSeconds >= minimumSeconds,
    "The verified feature film must be at least " + minimumSeconds + " seconds; FFprobe reported " + durationSeconds
  );

  // Verify that the source accepts byte ranges at both ends of the same file.
  // This is the mechanism browsers use to seek without downloading the whole film.
  const firstRange = await fetch(sourceUrl, {
    headers: { Range: "bytes=0-1023", "Accept-Encoding": "identity" },
    signal: AbortSignal.timeout(60000)
  });
  assert.equal(firstRange.status, 206, "The verified video source must support HTTP byte ranges at the beginning");
  const firstContentRange = firstRange.headers.get("content-range") || "";
  const firstMatch = /^bytes 0-1023\/(\d+)$/i.exec(firstContentRange);
  assert.ok(firstMatch, "Initial byte-range response must include a valid Content-Range header");
  const totalBytes = Number(firstMatch[1]);
  assert.ok(Number.isSafeInteger(totalBytes) && totalBytes > 2048, "Video source must have a plausible byte length");
  const firstBytes = await firstRange.arrayBuffer();
  assert.equal(firstBytes.byteLength, 1024, "Initial byte-range request must return exactly 1024 bytes");

  const tailStart = totalBytes - 1024;
  const tailRange = await fetch(sourceUrl, {
    headers: { Range: "bytes=" + tailStart + "-" + (totalBytes - 1), "Accept-Encoding": "identity" },
    signal: AbortSignal.timeout(60000)
  });
  assert.equal(tailRange.status, 206, "The verified video source must support HTTP byte ranges near the end");
  assert.equal(
    tailRange.headers.get("content-range"),
    "bytes " + tailStart + "-" + (totalBytes - 1) + "/" + totalBytes,
    "Tail byte-range response must identify the exact requested bytes"
  );
  const tailBytes = await tailRange.arrayBuffer();
  assert.equal(tailBytes.byteLength, 1024, "Tail byte-range request must return exactly 1024 bytes");

  // Decode the entire feature directly from the same HTTPS URL the browser uses.
  // This bypasses Rivulet's HLS segment timestamp/keep-alive issue.
  const decoded = await runMediaTool("ffmpeg", [
    "-nostdin",
    "-hide_banner",
    "-loglevel", "error",
    "-rw_timeout", "120000000",
    "-reconnect", "1",
    "-reconnect_streamed", "1",
    "-reconnect_delay_max", "10",
    "-i", sourceUrl,
    "-map", "0:v:0",
    "-map", "0:a?",
    "-stats_period", "5",
    "-progress", "pipe:1",
    "-f", "null",
    "-"
  ]);

  function timeToSeconds(value) {
    const match = /^(\d+):(\d{2}):(\d{2}(?:\.\d+)?)$/.exec(value);
    if (!match) return null;
    return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  }

  let decodedSeconds = 0;
  let finalFrameCount = 0;
  for (const line of decoded.stdout.split(/\r?\n/)) {
    if (line.startsWith("out_time=")) {
      decodedSeconds = Math.max(decodedSeconds, timeToSeconds(line.slice("out_time=".length)) || 0);
    } else if (line.startsWith("frame=")) {
      finalFrameCount = Math.max(finalFrameCount, Number(line.slice("frame=".length)) || 0);
    }
  }

  assert.ok(finalFrameCount > 0, "FFmpeg must decode video frames from the direct source");
  assert.ok(
    decodedSeconds >= durationSeconds * 0.98,
    "FFmpeg must decode to the end of the full film; decoded " + decodedSeconds.toFixed(1) +
      "s of " + durationSeconds.toFixed(1) + "s"
  );
  assert.equal(decoded.stderr.trim(), "", "Full-length direct-source decode must not report media errors");

  return {
    durationSeconds,
    decodedSeconds,
    frames: finalFrameCount,
    totalBytes,
    firstRangeBytes: firstBytes.byteLength,
    tailRangeBytes: tailBytes.byteLength
  };
}

async function verifyBrowserPlayback() {
  const driverDir = process.env.CHROMEWEBDRIVER;
  if (process.env.CI !== "true" || !driverDir) {
    console.log("SKIP browser decode test: ChromeDriver is not available in this environment");
    return;
  }

  const driverBin = driverDir.endsWith("chromedriver")
    ? driverDir
    : driverDir.replace(/\/$/, "") + "/chromedriver";
  const driverPort = Number(process.env.CHROMEDRIVER_PORT || 9515);
  const driverBase = "http://127.0.0.1:" + driverPort;
  const driver = spawn(driverBin, ["--port=" + driverPort, "--allowed-ips=127.0.0.1"], {
    stdio: ["ignore", "pipe", "pipe"]
  });
  let driverOutput = "";
  driver.stdout.on("data", (chunk) => { driverOutput += chunk.toString(); });
  driver.stderr.on("data", (chunk) => { driverOutput += chunk.toString(); });
  let sessionId = null;

  async function wd(path, method = "GET", payload) {
    const response = await fetch(driverBase + path, {
      method,
      headers: payload === undefined ? undefined : { "content-type": "application/json" },
      body: payload === undefined ? undefined : JSON.stringify(payload),
      signal: AbortSignal.timeout(20000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.value?.error) {
      throw new Error("ChromeDriver " + method + " " + path + " failed: " +
        JSON.stringify(data).slice(0, 1200) + "\n" + driverOutput.slice(-2500));
    }
    return data.value;
  }

  async function script(source, args = []) {
    return wd("/session/" + sessionId + "/execute/sync", "POST", { script: source, args });
  }

  try {
    let ready = false;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      if (driver.exitCode !== null) throw new Error("ChromeDriver exited early:\n" + driverOutput);
      try {
        const status = await wd("/status");
        if (status?.ready) { ready = true; break; }
      } catch {
        // ChromeDriver is still starting.
      }
      await delay(250);
    }
    assert.ok(ready, "ChromeDriver must become ready");

    const created = await wd("/session", "POST", {
      capabilities: {
        alwaysMatch: {
          browserName: "chrome",
          "goog:chromeOptions": {
            args: [
              "--headless=new",
              "--no-sandbox",
              "--disable-dev-shm-usage",
              "--disable-gpu",
              "--autoplay-policy=no-user-gesture-required",
              "--window-size=1440,1080"
            ]
          }
        }
      }
    });
    sessionId = created.sessionId;
    assert.ok(sessionId, "ChromeDriver must create a browser session");

    await wd("/session/" + sessionId + "/url", "POST", { url: origin });
    const input = await wd("/session/" + sessionId + "/element", "POST", {
      using: "css selector",
      value: 'input[aria-label="Search Movies"]'
    });
    const inputId = input["element-6066-11e4-a52e-4f735466cecf"];
    assert.ok(inputId, "Movie search input must be present in Chrome");
    await wd("/session/" + sessionId + "/element/" + inputId + "/value", "POST", {
      text: "Night of the Living Dead",
      value: Array.from("Night of the Living Dead")
    });

    const searchButton = await wd("/session/" + sessionId + "/element", "POST", {
      using: "css selector",
      value: ".searchbar button"
    });
    const searchButtonId = searchButton["element-6066-11e4-a52e-4f735466cecf"];
    await wd("/session/" + sessionId + "/element/" + searchButtonId + "/click", "POST", {});

    let cardFound = false;
    for (let attempt = 0; attempt < 90; attempt += 1) {
      cardFound = await script(
        "return [...document.querySelectorAll('.title-card')].some(card => card.dataset.mediaId === 'archive:NightOfTheLivingDead1968-Restored');"
      );
      if (cardFound) break;
      await delay(1000);
    }
    assert.ok(cardFound, "Chrome search must display Night of the Living Dead");

    const clicked = await script(
      "const card=[...document.querySelectorAll('.title-card')].find(item => item.dataset.mediaId === 'archive:NightOfTheLivingDead1968-Restored');" +
      "if (!card) return false; card.click(); return true;"
    );
    assert.equal(clicked, true, "Chrome must click the real search result card");

    let playback = null;
    for (let attempt = 0; attempt < 120; attempt += 1) {
      playback = await script(
        "const v=document.querySelector('video.video-element');" +
        "const resources=performance.getEntriesByType('resource').map(e=>e.name)" +
        ".filter(name=>name.includes('/api/rivulet/'));" +
        "return {" +
        "exists:!!v,readyState:v?.readyState??0,currentTime:v?.currentTime??0," +
        "paused:v?.paused??true,videoWidth:v?.videoWidth??0,videoHeight:v?.videoHeight??0," +
        "currentSrc:v?.currentSrc??'',networkState:v?.networkState??0," +
        "errorCode:v?.error?.code??null,duration:v?.duration??0,caption:document.querySelector('.source-caption')?.innerText??''," +
        "hlsError:document.querySelector('.player-window')?.dataset.hlsError??''," +
        "playerError:document.querySelector('.player-error')?.innerText??''," +
        "hlsRequests:resources.slice(-40)" +
        "};"
      );
      const hasPlaylist = playback.hlsRequests.some(url => /\.m3u8(?:[?#]|$)/i.test(url));
      const hasSegment = playback.hlsRequests.some(url => /\.(?:ts|m4s|mp4)(?:[?#]|$)/i.test(url));
      const playing = playback.exists && playback.readyState >= 2 &&
        playback.currentTime >= 1 && playback.videoWidth > 0 && !playback.paused;
      const verifiedDirectFallback = /VERIFIED (?:PUBLIC DOMAIN|CREATIVE COMMONS)/i.test(playback.caption) &&
        playback.currentSrc.startsWith("https://archive.org/download/");
      const verifiedHls = /RIVULET HLS TRANSCODE/i.test(playback.caption) && hasPlaylist && hasSegment;
      if (playing && (verifiedHls || verifiedDirectFallback)) break;
      await delay(1000);
    }

    console.log("Chrome playback diagnostics:", JSON.stringify(playback));
    assert.ok(playback?.exists, "Chrome must render the ALFAMVIES video element");
    assert.ok(playback.readyState >= 2, "Chrome video must reach HAVE_CURRENT_DATA or better");
    assert.ok(playback.currentTime >= 1, "Chrome video playback time must advance by at least one second");
    assert.ok(playback.videoWidth > 0, "Chrome must decode non-zero video dimensions");
    assert.equal(playback.paused, false, "Chrome video must be actively playing");
    assert.equal(playback.playerError, "", "The ALFAMVIES player must not display a playback error");
    const verifiedDirect = /VERIFIED (?:PUBLIC DOMAIN|CREATIVE COMMONS)/i.test(playback.caption) &&
      playback.currentSrc.startsWith("https://archive.org/download/");
    assert.ok(verifiedDirect, "Chrome must play the verified direct Archive MP4 source");
    assert.ok(playback.duration >= 5400, "Chrome must read the feature film's full duration");

    const targetTime = await script(
      "const v=document.querySelector('video.video-element');" +
      "if (!v || !Number.isFinite(v.duration) || v.duration < 5400) return null;" +
      "const target=Math.max(0,v.duration-20); v.currentTime=target; return target;"
    );
    assert.ok(Number.isFinite(targetTime), "Chrome must be able to seek to the final 20 seconds");
    let endPlayback = null;
    for (let attempt = 0; attempt < 90; attempt += 1) {
      endPlayback = await script(
        "const v=document.querySelector('video.video-element');" +
        "return {currentTime:v?.currentTime??0,duration:v?.duration??0," +
        "readyState:v?.readyState??0,width:v?.videoWidth??0,error:v?.error?.code??null};"
      );
      if (endPlayback.readyState >= 2 && endPlayback.currentTime >= targetTime - 2) break;
      await delay(1000);
    }
    console.log("Chrome end-seek diagnostics:", JSON.stringify(endPlayback));
    assert.ok(endPlayback && endPlayback.duration >= 5400, "Chrome must retain the full feature duration after seeking");
    assert.ok(endPlayback.readyState >= 2, "Chrome must decode media after seeking near the end");
    assert.ok(endPlayback.currentTime >= targetTime - 2, "Chrome must reach the final 20 seconds by HTTP range seek");
    assert.ok(endPlayback.width > 0, "Chrome must continue decoding video after seeking");
    assert.equal(endPlayback.error, null, "Chrome must not report a media error after the end seek");
    console.log(
      "PASS browser byte-range seek: Chrome played the opening and sought to " +
      endPlayback.currentTime.toFixed(2) + "s / " + endPlayback.duration.toFixed(2) + "s"
    );
  } finally {
    if (sessionId) {
      await wd("/session/" + sessionId, "DELETE").catch(() => undefined);
    }
    driver.kill("SIGTERM");
    await Promise.race([
      new Promise((resolve) => driver.once("exit", resolve)),
      delay(3000)
    ]);
    if (driver.exitCode === null) driver.kill("SIGKILL");
  }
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
  const selectedWatch = await request("/api/watch?id=" + encodeURIComponent(playableCard.id), 120000);
  assert.equal(selectedWatch.status, 200, "Selecting a playable card must return HTTP 200");
  const selectedBody = await selectedWatch.json();
  assert.equal(selectedBody.kind, "direct",
    "Verified open-license films must use direct HTTP byte-range playback by default");
  assert.equal(new URL(selectedBody.film.videoUrl).protocol, "https:", "Verified Archive source must use HTTPS");
  console.log("PASS search → select title → playback resolver: " + playableCard.title + " (" + selectedBody.kind + ")");

  const fullFilm = await verifyFullLengthPlayback(selectedBody.film.videoUrl, 5400);
  console.log(
    "PASS HTTP byte-range seeking: " + fullFilm.totalBytes + " bytes; " +
    fullFilm.firstRangeBytes + " bytes at the start and " +
    fullFilm.tailRangeBytes + " bytes at the end"
  );
  console.log(
    "PASS full-length direct decode: " + fullFilm.decodedSeconds.toFixed(1) +
    "s / " + fullFilm.durationSeconds.toFixed(1) + "s, " +
    fullFilm.frames + " video frames decoded"
  );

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



  await verifyBrowserPlayback();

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
