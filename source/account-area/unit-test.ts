import { expect, test } from "vitest";
import {
  accountAreaOfPath,
  accountAreas,
  accountAddPath,
  accountAuthenticationPath,
  accountSectionPath,
  ADD_ACCOUNT,
  isAccountSection,
} from "@sharadox/account-web-library/account-area";

test("Account Settings: eight areas at the root of the account site (/<locale>), each one page with its sections to jump to", () => {
  const areas = accountAreas({ locale: "en" });
  expect(areas.map(({ label }) => label)).toEqual([
    "Profile",
    "Authentication",
    "Encryption",
    "Access",
    "Communications",
    "Applications",
    "Punishments",
    "Data",
  ]);
  expect(areas[0]).toEqual({
    key: "profile",
    label: "Profile",
    description: "Who you are here: your picture, your name, your language, and what your Account is allowed to do.",
    href: "/en",
    sections: [
      { key: "avatar", label: "Avatar", href: "/en#avatar" },
      { key: "name", label: "Name", href: "/en#name" },
      { key: "identifier", label: "Identifier", href: "/en#identifier" },
      { key: "language", label: "Language", href: "/en#language" },
      { key: "roles", label: "Roles", href: "/en#roles" },
    ],
  });
  expect(areas[1]!.href).toBe("/en/authentication-methods");
  expect(areas[1]!.sections.map(({ key }) => key)).toEqual(["emails", "passkeys", "authenticator-applications"]);
  // The keys of end-to-end encryption, the passkeys that open the data, and what is stored and how.
  expect(areas[2]!.href).toBe("/en/encryption");
  expect(areas[2]!.sections.map(({ key }) => key)).toEqual(["encryption-keys", "encryption-passkeys", "stored-data"]);
  expect(areas[3]!.sections.map(({ key }) => key)).toEqual(["accesses", "create-access"]);
  expect(areas[4]!.sections.map(({ key }) => key)).toEqual(["inbox", "communications"]);
  expect(areas[5]!.sections.map(({ key }) => key)).toEqual(["applications", "punishment-reviews"]);
  // Everyone has the Punishments area (whatever their Roles prohibit, it is where a Punishment Review is asked for).
  expect(areas[6]!.href).toBe("/en/punishments");
  expect(areas[6]!.sections.map(({ key }) => key)).toEqual(["punishments"]);
  expect(areas[7]!.sections.map(({ key }) => key)).toEqual(["download", "delete"]);
  expect(accountAreas({ locale: "pt" })[0]!.label).toBe("Perfil");
});

test("addresses, the sections that exist, and the area an address is in", () => {
  expect(accountSectionPath("pt", "data", "delete")).toBe("/pt/data#delete");
  expect(accountSectionPath("pt", "profile")).toBe("/pt");
  expect(accountSectionPath("en", "profile", "name")).toBe("/en#name");
  expect(accountAreaOfPath("/en")).toBe("profile");
  expect(accountAreaOfPath("/en/")).toBe("profile");
  expect(accountAreaOfPath("/pt/access")).toBe("access");
  expect(accountAreaOfPath("/pt/authentication-methods")).toBe("authentication");
  expect(accountAreaOfPath("/en/authentication")).toBeUndefined();
  expect(accountAreaOfPath("/en/communication/disable")).toBeUndefined();
  expect(accountAreaOfPath("/en/access/more")).toBeUndefined();
  expect(accountAreaOfPath("/")).toBeUndefined();
  expect(isAccountSection("data", "delete")).toBe(true);
  expect(isAccountSection("access", "avatar")).toBe(false);
  expect(isAccountSection("nowhere", "avatar")).toBe(false);
});

test("the Authentication page, with the address it goes back to", () => {
  expect(accountAuthenticationPath("en")).toBe("/en/authentication");
  expect(accountAuthenticationPath("pt", "/pt/data#deletion")).toBe(
    "/pt/authentication?return=%2Fpt%2Fdata%23deletion",
  );
});

test("Add Account: the Authentication page, saying another account is being added (signed in, it still signs in)", () => {
  expect(ADD_ACCOUNT).toBe("add");
  expect(accountAddPath("en")).toBe("/en/authentication?add");
  expect(accountAddPath("pt", "/pt/authorization?client=a")).toBe(
    "/pt/authentication?add&return=%2Fpt%2Fauthorization%3Fclient%3Da",
  );
});

test("every area says what it is, under its title, in both languages", () => {
  for (const locale of ["en", "pt"] as const)
    for (const area of accountAreas({ locale })) expect(area.description.length).toBeGreaterThan(20);
  expect(accountAreas({ locale: "en" })[7]!.description).toBe(
    "Get a copy of everything we keep about you, or delete your Account for good.",
  );
});
