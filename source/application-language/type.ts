/** What declaring an Application's languages came to: the languages it speaks now (English first), or why not. */
export type ApplicationLanguageSetting =
  { set: true; languages: string[] } | { set: false; reason: "language-invalid" };
