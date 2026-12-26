/** What claiming an Identifier came to. */
export type IdentifierClaim =
  { claimed: true; identifierId: string } | { claimed: false; reason: "invalid" | "taken" | "punishment" };
