import assert from "node:assert/strict";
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
