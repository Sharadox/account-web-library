import { expect, test } from "vitest";
import {
  canonicalLanguage,
  DEFAULT_LANGUAGE,
  formattingLocale,
  isLanguageIdentifier,
  languageFallbacks,
  languageIdentifier,
  resolveLanguage,
} from "@sharadox/account-web-library/language";

test("English is the default language", () => {
  expect(DEFAULT_LANGUAGE).toBe("en");
});

test("a language is a BCP 47 identifier, written in its canonical form", () => {
  for (const identifier of ["en", "pt", "pt-PT", "zh-Hant-TW", "PT-pt"])
    expect(isLanguageIdentifier(identifier)).toBe(true);
  for (const identifier of ["", "portuguese", "pt_PT", "p", "pt-", "en-x", "x".repeat(36), "en--us"])
    expect(isLanguageIdentifier(identifier)).toBe(false);
  expect(canonicalLanguage("PT-pt")).toBe("pt-PT");
  expect(canonicalLanguage("EN")).toBe("en");
  expect(canonicalLanguage("not a language")).toBeUndefined();
});

test("a language falls back to its base language, then English", () => {
  expect(languageFallbacks("pt-PT")).toEqual(["pt-PT", "pt", "en"]);
  expect(languageFallbacks("zh-Hant-TW")).toEqual(["zh-Hant-TW", "zh", "en"]);
  expect(languageFallbacks("PT")).toEqual(["pt", "en"]);
  expect(languageFallbacks("en-GB")).toEqual(["en-GB", "en"]);
  expect(languageFallbacks("not a language")).toEqual(["en"]);
  expect(languageFallbacks()).toEqual(["en"]);
});

test("the first of the fallbacks a list of languages has, in that list's spelling, else English", () => {
  expect(resolveLanguage(["en", "pt"], "pt-PT")).toBe("pt");
  expect(resolveLanguage(["en", "pt", "pt-BR"], "pt-br")).toBe("pt-BR");
  expect(resolveLanguage(["en", "pt"], "fr-FR")).toBe("en");
  expect(resolveLanguage(["en", "pt"])).toBe("en");
  expect(resolveLanguage(["pt"], "fr")).toBe("en");
});

test("where a region is needed (dates, numbers, og:locale): Portugal's Portuguese and American English", () => {
  expect(formattingLocale("pt")).toBe("pt-PT");
  expect(formattingLocale("en")).toBe("en-US");
  expect(formattingLocale("pt-BR")).toBe("pt-BR");
  expect(formattingLocale("fr")).toBe("fr");
});

test("a language is stored by its canonical identifier in lowercase, a row of the language table", () => {
  expect(languageIdentifier("PT")).toBe("pt");
  expect(languageIdentifier("pt-PT")).toBe("pt-pt");
  expect(languageIdentifier("zh-Hant-TW")).toBe("zh-hant-tw");
  for (const identifier of ["portuguese", "", "pt_PT"]) expect(languageIdentifier(identifier)).toBeUndefined();
});
