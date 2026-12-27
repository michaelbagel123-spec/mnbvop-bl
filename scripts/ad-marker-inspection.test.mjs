import test from "node:test";
import assert from "node:assert/strict";
import { inspectAdMarkers } from "../lib/streaming/ad-marker-inspection.mjs";

test("normal HLS playlist is reported clean and left unmodified", () => {
  const manifest = "#EXTM3U\n#EXT-X-VERSION:3\n#EXTINF:6.0,\nsegment-001.ts\n#EXT-X-ENDLIST";
  const before = manifest;
  const result = inspectAdMarkers(manifest, "hls");
  assert.equal(result.status, "no-known-markers");
  assert.equal(result.format, "hls");
  assert.deepEqual(result.findings, []);
  assert.equal(manifest, before);
});

test("HLS cue markers are reported without rewriting the playlist", () => {
  const manifest = "#EXTM3U\n#EXT-X-CUE-OUT:30\n#EXTINF:6.0,\nad-001.ts\n#EXT-X-CUE-IN\n#EXT-X-ENDLIST";
  const result = inspectAdMarkers(manifest, "hls");
  assert.equal(result.status, "markers-found");
  assert.deepEqual(result.findings.map((item) => item.code), ["hls-cue-out", "hls-cue-in"]);
  assert.ok(result.findings.every((item) => item.confidence === "signal"));
});

test("ordinary HLS DATERANGE metadata is not automatically classified as an ad", () => {
  const manifest = '#EXTM3U\n#EXT-X-DATERANGE:ID="chapter-1",CLASS="chapter",START-DATE="2026-01-01T00:00:00Z"';
  assert.equal(inspectAdMarkers(manifest).status, "no-known-markers");
});

test("explicit HLS ad DATERANGE and SCTE-35 signals are detected", () => {
  const manifest = '#EXTM3U\n#EXT-X-DATERANGE:ID="ad-1",CLASS="com.apple.hls.interstitial",SCTE35-OUT=0xFC';
  const result = inspectAdMarkers(manifest, "hls");
  assert.equal(result.status, "markers-found");
  assert.ok(result.findings.some((item) => item.code === "hls-ad-daterange"));
});

test("normal DASH manifest is reported clean", () => {
  const manifest = '<?xml version="1.0"?><MPD><Period id="main"><AdaptationSet mimeType="video/mp4"/></Period></MPD>';
  assert.equal(inspectAdMarkers(manifest).status, "no-known-markers");
});

test("DASH SCTE EventStream is detected", () => {
  const manifest = '<MPD><Period id="p1"><EventStream schemeIdUri="urn:scte:scte35:2013:xml+bin"/></Period></MPD>';
  const result = inspectAdMarkers(manifest, "dash");
  assert.equal(result.status, "markers-found");
  assert.ok(result.findings.some((item) => item.code === "dash-ad-eventstream"));
});

test("unknown and oversized inputs fail closed as diagnostics, not playback decisions", () => {
  assert.equal(inspectAdMarkers("not a manifest").status, "unsupported-format");
  assert.equal(inspectAdMarkers("x".repeat(2_000_001), "hls").status, "too-large");
  assert.equal(inspectAdMarkers(null, "hls").status, "invalid-input");
});
