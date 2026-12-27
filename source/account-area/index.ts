import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import type { AccountArea, AccountAreaKey, AccountAreaOptions } from "@sharadox/account-web-library/account-area/type";
import type { Words } from "@sharadox/account-web-library/account-words/type";

const S = ACCOUNT_WORDS.section;

/** The end of an address that opens the account menu on the browser's accounts, to pick one (after a deletion). */
export const CHOOSE_ACCOUNT = "#choose-account";

/**
 * Every area of Account Settings, one page each, at the root of the account site (`account.<domain>`, owner's
 * decision 2026-12-19): `/<locale>` for the Profile, `/<locale>/<path>` for the rest; and its sections, one under
 * another.
 */
export const ACCOUNT_AREAS: readonly {
  key: AccountAreaKey;
  /** Its address after `/<locale>` (the Authentication area's leaves `/authentication` to the Authentication page). */
  path: string;
  sections: readonly [string, Words][];
}[] = [
  {
    key: "profile",
    path: "",
    sections: [
      ["avatar", S.avatar],
      ["name", S.name],
      ["identifier", S.identifier],
      ["language", S.language],
      ["roles", S.roles],
    ],
  },
  {
    key: "authentication",
    path: "authentication-methods",
    sections: [
      ["emails", S.emails],
      ["passkeys", S.passkeys],
      ["authenticator-applications", S.authenticatorApplications],
    ],
  },
  {
    key: "encryption",
    path: "encryption",
    sections: [
      ["encryption-keys", S.encryptionKeys],
      ["encryption-passkeys", S.encryptionPasskeys],
      ["stored-data", S.storedData],
    ],
  },
  {
    key: "access",
    path: "access",
    sections: [
      ["accesses", S.accesses],
      ["create-access", S.createAccess],
    ],
  },
  {
    key: "communications",
    path: "communications",
    sections: [
      ["inbox", S.inbox],
      ["communications", S.communications],
    ],
  },
  {
    key: "applications",
    path: "applications",
    sections: [
      ["applications", S.applications],
      ["punishment-reviews", S.punishmentReviews],
    ],
  },
  {
    key: "punishments",
    path: "punishments",
    sections: [["punishments", S.punishments]],
  },
  {
    key: "data",
    path: "data",
    sections: [
      ["download", S.download],
      ["delete", S.delete],
    ],
  },
];

/**
 * The address of an area, or of one of its sections on the area's page.
 *
 * @example
 * accountSectionPath("en", "access", "accesses"); // "/en/access#accesses"
 */
export function accountSectionPath(locale: string, area: AccountAreaKey, section?: string): string {
  const { path } = ACCOUNT_AREAS.find(({ key }) => key === area)!;
  return `/${locale}${path ? `/${path}` : ""}${section ? `#${section}` : ""}`;
}

/**
 * The Authentication page (signing in, creating an Account, or an Action's Authentication), with the address it goes
 * back to afterwards.
 *
 * @example
 * accountAuthenticationPath("en", "/en/data"); // "/en/authentication?return=%2Fen%2Fdata"
 */
export function accountAuthenticationPath(locale: string, returnAddress?: string): string {
  const path = `/${locale}/authentication`;
  return returnAddress ? `${path}?return=${encodeURIComponent(returnAddress)}` : path;
}

/** The Authentication page's query parameter that says another account is being added (Add Account). */
export const ADD_ACCOUNT = "add";

/**
 * Add Account: the Authentication page with `?add`, which signs in another account even while one already is (a
 * signed-in person opening the Authentication page without it is sent on to where it would lead), with the address it
 * goes back to afterwards.
 *
 * @example
 * accountAddPath("en"); // "/en/authentication?add"
 */
export function accountAddPath(locale: string, returnAddress?: string): string {
  const back = returnAddress ? `&return=${encodeURIComponent(returnAddress)}` : "";
  return `/${locale}/authentication?${ADD_ACCOUNT}${back}`;
}

/**
 * Which area of Account Settings an address is in; undefined outside them (the Authentication page, a
 * Communication's disable page).
 *
 * @example
 * accountAreaOfPath("/en/access"); // "access"
 */
export function accountAreaOfPath(path: string): AccountAreaKey | undefined {
  const [, locale, segment = "", ...rest] = path.split("/");
  if (!locale || rest.length > 0) return undefined;
  return ACCOUNT_AREAS.find((area) => area.path === segment)?.key;
}

/**
 * The areas of Account Settings with their sections, labelled and linked in the reader's language.
 *
 * @example
 * const areas = accountAreas({ locale: "en" });
 */
export function accountAreas({ locale }: AccountAreaOptions): AccountArea[] {
  return ACCOUNT_AREAS.map(({ key, sections }) => ({
    key,
    label: say(ACCOUNT_WORDS.area[key], locale),
    description: say(ACCOUNT_WORDS.areaText[key], locale),
    href: accountSectionPath(locale, key),
    sections: sections.map(([section, words]) => ({
      key: section,
      label: say(words, locale),
      href: accountSectionPath(locale, key, section),
    })),
  }));
}

/**
 * Whether an area has that section.
 *
 * @example
 * isAccountSection("data", "delete"); // true
 */
export function isAccountSection(area: string, section: string): area is AccountAreaKey {
  return ACCOUNT_AREAS.some(({ key, sections }) => key === area && sections.some(([name]) => name === section));
}
