/** What declaring an Application's languages came to: the languages it speaks now (English first), or why not. */
export type ApplicationLanguageSetting =
  { set: true; languages: string[] } | { set: false; reason: "language-invalid" };

/** What an owner changing an Application's languages came to (`application-owner`: not its owner, or no such one). */
export type ApplicationLanguageChange = ApplicationLanguageSetting | { set: false; reason: "application-owner" };
