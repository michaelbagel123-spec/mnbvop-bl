import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import test from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const source = await readFile(new URL("../lib/aniflow.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ES2022,
    target: ts.ScriptTarget.ES2022
  }
}).outputText;
const resolver = await import("data:text/javascript;base64," + Buffer.from(compiled).toString("base64"));

async function withApiResponse(payload, run) {
  const previousFetch = globalThis.fetch;
  const previousUrl = process.env.ALFAMVIES_ANIFLOW_API_URL;
  let requestedUrl = "";
  process.env.ALFAMVIES_ANIFLOW_API_URL = "https://resolver.example";
  globalThis.fetch = async (input) => {
    requestedUrl = String(input);
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };

  try {
    await run(() => requestedUrl);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.ALFAMVIES_ANIFLOW_API_URL;
    else process.env.ALFAMVIES_ANIFLOW_API_URL = previousUrl;
  }
}

test("uses one HLS master when it exposes multiple actual audio renditions", async () => {
  const playlist = "/api/proxy/m3u8?url=https%3A%2F%2Fcdn.example%2Fmaster.m3u8";
  const payload = {
    success: true,
    title: "Example Film",
    year: "2024",
    sources: [{
      serverName: "Katana Multi",
      quality: "1080p",
      videoUrl: playlist,
      audioTracks: [
        { id: "en", lang: "en", label: "English" },
        { id: "it", lang: "it", label: "Italian" }
      ]
    }]
  };

  await withApiResponse(payload, async (requestedUrl) => {
    const result = await resolver.resolveAniFlowPlayback("movie", "550");
    assert.equal(result?.title, "Example Film");
    assert.equal(result?.playlistUrl, "https://resolver.example" + playlist);
    assert.equal(result?.audioVariants, undefined);
    assert.equal(requestedUrl(), "https://resolver.example/api/movie/play?tmdb_id=550");
  });
});

test("exposes distinct explicitly labelled language streams as MANGO variants", async () => {
  const payload = {
    success: true,
    title: "Example Series",
    year: "2022",
    sources: [
      {
        serverName: "Edge (English)",
        quality: "1080p",
        videoUrl: "/api/proxy/m3u8?url=https%3A%2F%2Fcdn.example%2Fen.m3u8",
        audioTracks: [{ id: "en", lang: "en", label: "English" }]
      },
      {
        serverName: "Prism (Italian)",
        quality: "720p",
        videoUrl: "/api/proxy/m3u8?url=https%3A%2F%2Fcdn.example%2Fit.m3u8",
        audioTracks: [{ id: "it", lang: "it", label: "Italian" }]
      }
    ]
  };

  await withApiResponse(payload, async (requestedUrl) => {
    const result = await resolver.resolveAniFlowPlayback("tv", "1399", 2, 5);
    assert.equal(
      requestedUrl(),
      "https://resolver.example/api/tv/play?tmdb_id=1399&season=2&episode=5"
    );
    assert.equal(result?.audioVariants?.length, 2);
    const english = result.audioVariants.find((variant) => variant.language === "en");
    const italian = result.audioVariants.find((variant) => variant.language === "it");
    assert.equal(english?.default, true);
    assert.equal(italian?.default, false);
    assert.equal(result.playlistUrl, english.url);
    assert.match(italian.url, /audio=it/);
  });
});

test("does not invent language variants from generic source names", async () => {
  const payload = {
    success: true,
    sources: [
      {
        serverName: "Edge",
        quality: "1080p",
        videoUrl: "/api/proxy/m3u8?url=https%3A%2F%2Fcdn.example%2Ffirst.m3u8",
        audioTracks: [{ id: "en", lang: "en" }]
      },
      {
        serverName: "Prism",
        quality: "720p",
        videoUrl: "/api/proxy/m3u8?url=https%3A%2F%2Fcdn.example%2Fsecond.m3u8",
        audioTracks: [{ id: "it", lang: "it" }]
      }
    ]
  };

  await withApiResponse(payload, async () => {
    const result = await resolver.resolveAniFlowPlayback("movie", "550");
    assert.ok(result?.playlistUrl);
    assert.equal(result.audioVariants, undefined);
  });
});

test("rejects a source language label that conflicts with its audio track metadata", async () => {
  const payload = {
    success: true,
    sources: [{
      serverName: "Prism (Italian)",
      quality: "1080p",
      videoUrl: "/api/proxy/m3u8?url=https%3A%2F%2Fcdn.example%2Fwrong-language.m3u8",
      audioTracks: [{ id: "en", lang: "en", label: "English" }]
    }]
  };

  await withApiResponse(payload, async () => {
    const result = await resolver.resolveAniFlowPlayback("movie", "550");
    assert.ok(result?.playlistUrl);
    assert.equal(result.audioVariants, undefined);
  });
});

test("rejects non-HTTPS stream URLs", async () => {
  const payload = {
    success: true,
    sources: [{
      serverName: "Edge (English)",
      quality: "1080p",
      videoUrl: "http://cdn.example/movie.m3u8",
      m3u8: "http://cdn.example/movie.m3u8",
      audioTracks: [{ id: "en", lang: "en" }]
    }]
  };

  await withApiResponse(payload, async () => {
    const result = await resolver.resolveAniFlowPlayback("movie", "550");
    assert.equal(result, null);
  });
});
