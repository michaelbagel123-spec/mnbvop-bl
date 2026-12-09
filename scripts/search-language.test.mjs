import assert from "node:assert/strict";
import test from "node:test";
import { isKoreanTitle } from "../lib/search-language.js";

test("detects Korean language codes and language names", () => {
  assert.equal(isKoreanTitle({ original_language: "ko" }), true);
  assert.equal(isKoreanTitle({ original_language: "ko-KR" }), true);
  assert.equal(isKoreanTitle({ language: "Korean" }), true);
  assert.equal(isKoreanTitle({ language: "kor" }), true);
});

test("detects South Korean origin metadata", () => {
  assert.equal(isKoreanTitle({ origin_country: ["KR"] }), true);
  assert.equal(isKoreanTitle({ country: ["South Korea"] }), true);
  assert.equal(isKoreanTitle({ country: ["Republic of Korea"] }), true);
});

test("does not classify English, Japanese or unknown metadata as Korean", () => {
  assert.equal(isKoreanTitle({ original_language: "en", origin_country: ["US"] }), false);
  assert.equal(isKoreanTitle({ original_language: "ja", origin_country: ["JP"] }), false);
  assert.equal(isKoreanTitle({}), false);
  assert.equal(isKoreanTitle(undefined), false);
});
