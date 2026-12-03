import type { KeyObject } from "node:crypto";

/** What a token is signed with. */
export interface TokenSigning {
  privateKey: KeyObject;
  /** The `kid` readers find the public key by. */
  keyId: string;
  /** The header's `typ` (`JWT`, `logout+jwt`). */
  type: string;
  /** More header fields. */
  header?: Record<string, unknown>;
}

/** A token whose signature is right. Its claims (who for, until when) are still to be checked. */
export interface SignedToken {
  header: Record<string, unknown>;
  claims: Record<string, unknown>;
}
