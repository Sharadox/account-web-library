import { expect, test } from "vitest";
import { ACCOUNT_STORED_DATA } from "@sharadox/account-web-library/account-stored-data";

test("every piece the account system stores, with its protection; whatever isn't encrypted says why", () => {
  const by = (protection: string) =>
    ACCOUNT_STORED_DATA.filter((field) => field.protection === protection).map(({ key }) => key);
  expect(by("end-to-end")).toEqual(["private-keys", "wrapped-keys"]);
  expect(by("server")).toEqual(["authenticator-secret"]);
  // Field encryption hasn't landed yet: honestly Not Encrypted Yet until it does.
  expect(by("not-yet")).toEqual(["name", "identifier", "email", "punishment-review-statement"]);
  expect(by("none")).toEqual(["ids", "times", "hashes", "public-keys", "settings"]);
  for (const field of ACCOUNT_STORED_DATA) {
    expect(field.label.en.length).toBeGreaterThan(0);
    if (field.protection === "none") expect(field.reason?.en.length).toBeGreaterThan(0);
  }
  expect(ACCOUNT_STORED_DATA.find(({ key }) => key === "hashes")!.reason!.en).toBe("Only a fingerprint is kept.");
});
