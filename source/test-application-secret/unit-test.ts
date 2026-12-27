import { expect, test } from "vitest";
import { readTestApplicationSecrets } from "@sharadox/account-web-library/test-application-secret";

const SECRET = "calendar-secret-0123456789abcdefghijklmnop";
const OTHER = "credentials-secret-0123456789abcdefghijklm";

test("reads a JSON list of Application identifiers and their secrets", () => {
  expect(
    readTestApplicationSecrets(
      JSON.stringify([
        { identifier: "sharadox-calendar-web-application", secret: SECRET },
        { identifier: "Write Posts", secret: OTHER },
      ]),
    ),
  ).toEqual([
    { identifier: "sharadox-calendar-web-application", secret: SECRET },
    { identifier: "Write Posts", secret: OTHER },
  ]);
});

test("nothing set is no secret", () => {
  expect(readTestApplicationSecrets(undefined)).toEqual([]);
  expect(readTestApplicationSecrets("  ")).toEqual([]);
});

test.each([
  ["text that is not JSON", `[{"identifier":"calendar","secret":"${SECRET}"`],
  ["JSON that is not a list", JSON.stringify({ identifier: "calendar", secret: SECRET })],
  ["an entry that is not an object", JSON.stringify([SECRET])],
  ["an entry that is null", JSON.stringify([null])],
  ["an entry without an identifier", JSON.stringify([{ secret: SECRET }])],
  ["an identifier that is not one", JSON.stringify([{ identifier: ` ${SECRET} `, secret: SECRET }])],
  ["a secret that is not text", JSON.stringify([{ identifier: "calendar", secret: 12 }])],
  ["a secret shorter than 32 characters", JSON.stringify([{ identifier: "calendar", secret: SECRET.slice(0, 31) }])],
  ["another field", JSON.stringify([{ identifier: "calendar", secret: SECRET, note: SECRET }])],
  [
    "an Application twice",
    JSON.stringify([
      { identifier: "calendar", secret: SECRET },
      { identifier: "Calendar", secret: OTHER },
    ]),
  ],
])("refuses %s, never repeating the value", (_, text) => {
  let message = "";
  try {
    readTestApplicationSecrets(text);
  } catch (error) {
    message = (error as Error).message;
  }
  expect(message).toMatch(/^TEST_APPLICATION_SECRETS: /);
  expect(message).not.toContain(SECRET);
  expect(message).not.toContain(SECRET.slice(0, 31));
  expect(message).not.toContain(OTHER);
  expect(message).not.toContain("calendar");
});
