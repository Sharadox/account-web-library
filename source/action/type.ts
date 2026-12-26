import type { Way } from "@sharadox/account-web-library/way/type";

/** How an Action is done in one way: whether it needs a completed Authentication in the last 10 minutes. */
export interface ActionWaySetting {
  requiresAuthentication: boolean;
}

/** The ways an Action is done (at least one), each with its Authentication requirement. */
export type ActionWays = Partial<Record<Way, ActionWaySetting>>;

/** What defining an Action came to (`way-invalid`: no way, or one that isn't create, read, write or delete). */
export type ActionDefine =
  | { defined: true; actionId: string }
  | { defined: false; reason: "owner" | "defined-identifier-invalid" | "way-invalid" };

/** What deleting an Action came to. */
export type ActionDelete = { deleted: true } | { deleted: false; reason: "owner" | "none" };

/** One way of a defined Action. */
export interface DefinedActionWay {
  way: Way;
  requiresAuthentication: boolean;
}

/** An Action an Application defines, with its ways (in the order create, read, write, delete). */
export interface DefinedAction {
  id: string;
  identifier: string;
  ways: DefinedActionWay[];
}
