/** What defining an Action came to. */
export type ActionDefinition =
  { defined: true; actionId: string } | { defined: false; reason: "owner" | "key-invalid" };

/** What deleting an Action came to. */
export type ActionDeletion = { deleted: true } | { deleted: false; reason: "owner" | "none" };

/** An Action an Application defines. */
export interface DefinedAction {
  id: string;
  key: string;
  requiresAuthentication: boolean;
}
