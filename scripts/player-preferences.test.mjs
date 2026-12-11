import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_PLAYER_VOLUME,
  normalizePlayerVolume,
  resolvePreferredStreamlyServer
} from "../lib/player-preferences.js";

test("new viewers start with audible 80 percent volume", () => {
  assert.equal(DEFAULT_PLAYER_VOLUME, 0.8);
  assert.equal(normalizePlayerVolume(null), 0.8);
  assert.equal(normalizePlayerVolume(undefined), 0.8);
  assert.equal(normalizePlayerVolume("not-a-number"), 0.8);
});

test("saved volume is clamped to the usable media range", () => {
  assert.equal(normalizePlayerVolume("0.55"), 0.55);
  assert.equal(normalizePlayerVolume(0), 0);
  assert.equal(normalizePlayerVolume(-1), 0);
  assert.equal(normalizePlayerVolume(1.5), 1);
});

test("a remembered server is preferred when present", () => {
  const servers = [{ id: 1 }, { id: 2 }, { id: 3 }];
  assert.equal(resolvePreferredStreamlyServer(servers, "2"), 2);
});

test("an invalid or unavailable server preference safely falls back to the first server", () => {
  const servers = [{ id: 1 }, { id: 2 }];
  assert.equal(resolvePreferredStreamlyServer(servers, "9"), 1);
  assert.equal(resolvePreferredStreamlyServer(servers, "bad"), 1);
  assert.equal(resolvePreferredStreamlyServer([], "2"), null);
});
