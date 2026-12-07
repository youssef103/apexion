import test from "node:test";
import assert from "node:assert/strict";
import {
  compatibleVoices,
  incompatibleLanguages,
  languageLabel,
  SOLO_LANGUAGES,
  VOICES,
} from "./catalog.ts";

test("multilingual voices must support every selected language", () => {
  const englishSpanish = compatibleVoices(["English", "Spanish"]);
  assert.ok(englishSpanish.length > 0);
  assert.ok(
    englishSpanish.every((voice) =>
      ["English", "Spanish"].every((language) =>
        voice.languages.includes(language),
      ),
    ),
  );

  const englishFrench = compatibleVoices(["English", "French"]);
  assert.ok(englishFrench.every((voice) => voice.languages.includes("French")));
  assert.ok(englishFrench.length < VOICES.length);
});

test("solo-only languages cannot be combined", () => {
  const solo = [...SOLO_LANGUAGES][0];
  assert.ok(solo);
  assert.match(
    String(incompatibleLanguages([solo, "English"])),
    /only be used on its own/,
  );
  assert.equal(incompatibleLanguages([solo]), null);
  assert.equal(incompatibleLanguages(["English", "Spanish"]), null);
});

test("language label keeps the first selection as primary", () => {
  assert.equal(languageLabel([]), "English");
  assert.equal(languageLabel(["English"]), "English");
  assert.equal(languageLabel(["English", "Spanish", "French"]), "English+2");
});
