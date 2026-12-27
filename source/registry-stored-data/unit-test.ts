import { defineFieldRegistry } from "@sharadox/field-encryption-web-library/field-registry";
import { expect, test } from "vitest";
import { registryStoredData } from "@sharadox/account-web-library/registry-stored-data";

const registry = defineFieldRegistry([
  { schema: "shop", table: "note", column: "id", protection: "none", reason: "link" },
  { schema: "shop", table: "note", column: "text", protection: "server", reason: "shown" },
  { schema: "shop", table: "note", column: "author_id", protection: "none", reason: "link" },
  { schema: "shop", table: "note", column: "secret", protection: "end-to-end" },
  { schema: "shop", table: "draft", column: "text", protection: "server", reason: "shown" },
]);
const words = (en: string) => ({ en, pt: `${en} (pt)` });

test("one piece per label for what is encrypted and per reason for what isn't, in the registry's order, each with its reason's words", () => {
  expect(
    registryStoredData(registry, {
      columns: { "shop.note.text": "text", "shop.draft.text": "text", "shop.note.secret": "secret" },
      labels: { text: words("Your Notes"), secret: words("Your Secrets") },
      reasons: { link: words("Links."), shown: words("Shown to you.") },
      reasonLabels: { link: words("Record Numbers") },
    }),
  ).toEqual([
    { key: "link", label: words("Record Numbers"), protection: "none", reason: words("Links.") },
    { key: "text", label: words("Your Notes"), protection: "server", reason: words("Shown to you.") },
    { key: "secret", label: words("Your Secrets"), protection: "end-to-end" },
  ]);
});

test("refuses an encrypted column without a label, and a reason without its words or its label", () => {
  const base = {
    columns: { "shop.note.text": "text", "shop.draft.text": "text", "shop.note.secret": "secret" },
    labels: { text: words("Your Notes"), secret: words("Your Secrets") },
    reasons: { link: words("Links."), shown: words("Shown to you.") },
    reasonLabels: { link: words("Record Numbers") },
  };
  expect(() =>
    registryStoredData(registry, { ...base, columns: { "shop.note.text": "text", "shop.note.secret": "secret" } }),
  ).toThrow("shop.draft.text has no label");
  expect(() => registryStoredData(registry, { ...base, labels: { text: words("Your Notes") } })).toThrow(
    "shop.note.secret has no label",
  );
  expect(() => registryStoredData(registry, { ...base, reasons: { link: words("Links.") } })).toThrow(
    "the reason shown has no words",
  );
  expect(() => registryStoredData(registry, { ...base, reasonLabels: {} })).toThrow("the reason link has no label");
});
