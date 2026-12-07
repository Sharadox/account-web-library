/** What changing an account's Identifier came to. */
export type IdentifierSet =
  { changed: true; identifierId: string } | { changed: false; reason: "invalid" | "taken" | "punishment" | "ban" };
