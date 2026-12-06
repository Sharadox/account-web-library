import { expect, test } from "vitest";
import { canonicalLanguage, DEFAULT_LANGUAGE, isLanguageIdentifier } from "@sharadox/account-web-library/language";

test("English is the default language", () => {
  expect(DEFAULT_LANGUAGE).toBe("en");
});

test("a language is a BCP 47 identifier, written in its canonical form", () => {
  for (const identifier of ["en", "pt-PT", "zh-Hant-TW", "PT-pt"]) expect(isLanguageIdentifier(identifier)).toBe(true);
  for (const identifier of ["", "portuguese", "pt_PT", "p", "pt-", "en-x", "x".repeat(36), "en--us"])
    expect(isLanguageIdentifier(identifier)).toBe(false);
  expect(canonicalLanguage("PT-pt")).toBe("pt-PT");
  expect(canonicalLanguage("EN")).toBe("en");
  expect(canonicalLanguage("not a language")).toBeUndefined();
});
