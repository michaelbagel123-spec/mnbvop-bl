import assert from "node:assert/strict";
import test from "node:test";
import { createTypoSearchVariants } from "../lib/search-suggestions.js";

test("one-word typos around the middle produce a likely spelling candidate", () => {
  assert.ok(createTypoSearchVariants("Darkthouse").includes("Darkhouse"));
});

test("typo fallback is bounded and only runs for a single sufficiently long word", () => {
  assert.ok(createTypoSearchVariants("Spider-Man").length <= 4);
  assert.deepEqual(createTypoSearchVariants("dark"), []);
  assert.deepEqual(createTypoSearchVariants("dark house"), []);
  assert.ok(createTypoSearchVariants("abcdefghij", 2).length <= 2);
});
