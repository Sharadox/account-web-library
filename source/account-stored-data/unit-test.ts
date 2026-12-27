import { expect, test } from "vitest";
import { ACCOUNT_FIELD_REGISTRY } from "@sharadox/account-web-library/account-field-registry";
import { ACCOUNT_STORED_DATA } from "@sharadox/account-web-library/account-stored-data";
import { ACCOUNT_WORDS } from "@sharadox/account-web-library/account-words";

test("every piece the account system stores comes from its field registry, with the registry's protection and reason words", () => {
  const by = (protection: string) =>
    ACCOUNT_STORED_DATA.filter((field) => field.protection === protection).map(({ key }) => key);
  expect(by("end-to-end")).toEqual(["device-shares", "private-keys", "wrapped-keys"]);
  expect(by("server")).toEqual(["name", "authenticator-secret", "email", "identifier", "punishment-review-statement"]);
  expect(by("not-yet")).toEqual([]);
  expect(by("none").sort()).toEqual(
    [
      "link-used-by-server",
      "time-used-by-server",
      "number-used-by-server",
      "hash-one-way",
      "application-setting",
      "public-key",
      "passkey-identifier",
      "salt-not-secret",
      "system-record",
    ].sort(),
  );
  // Every reason the registry gives is there, with the words of ACCOUNT_WORDS.fieldReason.
  const reasons = new Set(ACCOUNT_FIELD_REGISTRY.entries.flatMap(({ reason }) => (reason ? [reason] : [])));
  for (const reason of reasons)
    expect(ACCOUNT_STORED_DATA.some((field) => field.reason === ACCOUNT_WORDS.fieldReason[reason as never])).toBe(true);
  expect(ACCOUNT_STORED_DATA.find(({ key }) => key === "email")!.reason).toBe(
    ACCOUNT_WORDS.fieldReason["email-opened-to-send"],
  );
  for (const field of ACCOUNT_STORED_DATA) expect(field.label.en.length).toBeGreaterThan(0);
});
