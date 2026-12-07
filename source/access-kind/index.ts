import type { AccessKind, CreatableAccessKind } from "@sharadox/account-web-library/access-kind/type";

/** Every kind of Access, in this order everywhere (the rows of the `access_kind` table). */
export const ACCESS_KINDS: readonly AccessKind[] = ["human", "artificial-intelligence", "application"];

/** The kinds Create Access may make, chosen by its creator without a default; signing in makes `human` ones. */
export const CREATABLE_ACCESS_KINDS: readonly CreatableAccessKind[] = ["artificial-intelligence", "application"];

/**
 * Whether a value is a kind of Access.
 *
 * @example
 * if (!isAccessKind(row.kind)) throw new Error("unknown kind");
 */
export function isAccessKind(value: unknown): value is AccessKind {
  return ACCESS_KINDS.includes(value as AccessKind);
}

/**
 * Whether a value is a kind Create Access may make (`artificial-intelligence` or `application`, never `human`).
 *
 * @example
 * if (!isCreatableAccessKind(form.get("kind"))) return { status: "refused", reason: "kind" };
 */
export function isCreatableAccessKind(value: unknown): value is CreatableAccessKind {
  return CREATABLE_ACCESS_KINDS.includes(value as CreatableAccessKind);
}
