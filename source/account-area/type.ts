import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

/** The areas of Account Settings, in the order of its menu. */
export type AccountAreaKey =
  "profile" | "authentication" | "encryption" | "access" | "communications" | "applications" | "punishments" | "data";

/** One area with its sections, as links. */
export interface AccountArea {
  key: AccountAreaKey;
  label: string;
  /** What the area is, under its title, in plain words. */
  description: string;
  href: string;
  sections: { key: string; label: string; href: string }[];
}

export interface AccountAreaOptions {
  locale: AccountLocale;
}
