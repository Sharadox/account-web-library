/** What changing an account's Identifier came to. */
export type IdentifierChange =
  { changed: true; identifierId: string } | { changed: false; reason: "invalid" | "taken" | "punishment" | "ban" };
