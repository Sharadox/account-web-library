import { expect, test } from "vitest";
import {
  accountAreaOfPath,
  accountAreas,
  accountAuthenticationPath,
  accountSectionPath,
  isAccountSection,
} from "@sharadox/account-web-library/account-area";

test("Account Settings: six areas under /<locale>/account, each one page with its sections to jump to", () => {
  const areas = accountAreas({ locale: "en" });
  expect(areas.map(({ label }) => label)).toEqual([
    "Profile",
    "Authentication",
    "Access",
    "Communications",
    "Applications",
    "Data",
  ]);
  expect(areas[0]).toEqual({
    key: "profile",
    label: "Profile",
    href: "/en/account",
    sections: [
      { key: "avatar", label: "Avatar", href: "/en/account#avatar" },
      { key: "name", label: "Name", href: "/en/account#name" },
      { key: "identifier", label: "Identifier", href: "/en/account#identifier" },
      { key: "language", label: "Language", href: "/en/account#language" },
      { key: "authorization-groups", label: "Authorization Groups", href: "/en/account#authorization-groups" },
    ],
  });
  expect(areas[1]!.href).toBe("/en/account/authentication-methods");
  expect(areas[1]!.sections.map(({ key }) => key)).toEqual(["emails", "authenticator-applications"]);
  expect(areas[2]!.sections.map(({ key }) => key)).toEqual(["accesses", "create-access"]);
  expect(areas[3]!.sections.map(({ key }) => key)).toEqual(["inbox", "communications"]);
  expect(areas[4]!.sections.map(({ key }) => key)).toEqual(["applications", "punishment-reviews"]);
  expect(areas[5]!.sections.map(({ key }) => key)).toEqual(["download", "deletion"]);
  expect(accountAreas({ locale: "pt" })[0]!.label).toBe("Perfil");
});

test("addresses, the sections that exist, and the area an address is in", () => {
  expect(accountSectionPath("pt", "data", "deletion")).toBe("/pt/account/data#deletion");
  expect(accountSectionPath("pt", "profile")).toBe("/pt/account");
  expect(accountSectionPath("en", "profile", "name")).toBe("/en/account#name");
  expect(accountAreaOfPath("/en/account")).toBe("profile");
  expect(accountAreaOfPath("/pt/account/access")).toBe("access");
  expect(accountAreaOfPath("/pt/account/authentication-methods")).toBe("authentication");
  expect(accountAreaOfPath("/en/account/authentication")).toBeUndefined();
  expect(accountAreaOfPath("/en/rules")).toBeUndefined();
  expect(accountAreaOfPath("/en")).toBeUndefined();
  expect(isAccountSection("data", "deletion")).toBe(true);
  expect(isAccountSection("access", "avatar")).toBe(false);
  expect(isAccountSection("nowhere", "avatar")).toBe(false);
});

test("the Authentication page, with the address it goes back to", () => {
  expect(accountAuthenticationPath("en")).toBe("/en/account/authentication");
  expect(accountAuthenticationPath("pt", "/pt/account/data#deletion")).toBe(
    "/pt/account/authentication?return=%2Fpt%2Faccount%2Fdata%23deletion",
  );
});
