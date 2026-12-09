import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  buildAudioTrackOptions,
  createHlsAudioPreference,
  matchesAudioTrackPreference
} from "../lib/audio-language.js";

test("audio tracks use readable language names and preserve track descriptions", () => {
  const rows = buildAudioTrackOptions([
    { id: 0, lang: "it", name: "Italian" },
    { id: 1, lang: "en-US", name: "Stereo" },
    { id: 2, lang: "jpn", name: "" },
    { id: 3, lang: "und", name: "Director commentary" }
  ]);
  assert.deepEqual(rows.map((track) => track.name), [
    "Italian",
    "English · Stereo",
    "Japanese",
    "Director commentary"
  ]);
});

test("duplicate language labels are disambiguated by track order", () => {
  const rows = buildAudioTrackOptions([
    { id: 0, lang: "it", name: "Italian" },
    { id: 1, lang: "ita", name: "Italian" }
  ]);
  assert.deepEqual(rows.map((track) => track.name), [
    "Italian · Track 1",
    "Italian · Track 2"
  ]);
});

test("HLS.js receives a language-tag preference or a track-name preference", () => {
  assert.deepEqual(createHlsAudioPreference("it-IT"), { lang: "it-IT" });
  assert.deepEqual(createHlsAudioPreference("English"), { name: "English" });
  assert.equal(createHlsAudioPreference("  "), undefined);
});

test("saved preferences match ISO two-letter, three-letter and regional language tags", () => {
  assert.ok(matchesAudioTrackPreference({ id: 0, lang: "ita", name: "Italian" }, "it-IT"));
  assert.ok(matchesAudioTrackPreference({ id: 1, lang: "eng", name: "English" }, "en"));
  assert.ok(matchesAudioTrackPreference({ id: 2, lang: "en", name: "English" }, "English"));
  assert.ok(matchesAudioTrackPreference({ id: 3, name: "Italian" }, "Italian"));
  assert.ok(!matchesAudioTrackPreference({ id: 4, lang: "ja", name: "Japanese" }, "Italian"));
});


const appSource = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

test("ALFAMVIES uses HLS.js 1.7.5 and exposes every advertised audio media group", () => {
  assert.equal(packageJson.dependencies["hls.js"], "^1.7.5");
  assert.ok(appSource.includes("hls.allAudioTracks"));
  assert.ok(appSource.includes("hls.setAudioOption(hlsTrack)"));
  assert.ok(appSource.includes("hls.setAudioOption(preferredTrack)"));
  assert.ok(appSource.includes("Events.AUDIO_TRACK_SWITCHED"));
  assert.ok(!appSource.includes("hls.audioTrack = trackId"));
});
