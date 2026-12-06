import assert from "node:assert/strict";
import test from "node:test";
import {
  PAGE_LANGUAGES,
  isRtlLanguage,
  sanitizePageLanguage,
  storedPageLanguage,
} from "./page-language";

test("the default language clears the setting", () => {
  assert.equal(sanitizePageLanguage(""), "");
  assert.equal(sanitizePageLanguage(" en "), "");
  assert.equal(sanitizePageLanguage(undefined), "");
});

test("only offered languages are accepted", () => {
  assert.equal(sanitizePageLanguage("ar"), "ar");
  assert.equal(sanitizePageLanguage("fr"), "fr");
  assert.equal(sanitizePageLanguage("xx"), null);
  assert.equal(sanitizePageLanguage('en"><script>'), null);
});

test("every offered tag is well formed and unique", () => {
  const tags = PAGE_LANGUAGES.map((language) => language.tag);
  assert.equal(new Set(tags).size, tags.length);
  for (const tag of tags) assert.equal(storedPageLanguage(tag), tag);
});

test("stored tags outside the list survive, malformed ones do not", () => {
  assert.equal(storedPageLanguage("pt-BR"), "pt-BR");
  assert.equal(storedPageLanguage('en"><script>'), undefined);
  assert.equal(storedPageLanguage(undefined), undefined);
});

test("right-to-left languages match the publisher", () => {
  for (const tag of ["ar", "he", "fa", "ur", "ar-EG"]) assert.equal(isRtlLanguage(tag), true);
  for (const tag of ["en", "fr", "tr", "pt-BR"]) assert.equal(isRtlLanguage(tag), false);
});
