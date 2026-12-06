import type { ImageCheck } from "@sharadox/account-web-library/image-check/type";

/** A new Avatar, as uploaded. */
export interface AvatarChange {
  accountId: string;
  bytes: Uint8Array;
  /** The type the upload declared (checked against its bytes). */
  contentType: string;
  /** The largest file, in bytes (5 MiB by default). */
  maximumBytes?: number;
  now?: number;
}

/** What changing the Avatar came to. */
export type AvatarChangeResult =
  | { changed: true; fileId: string; key: string }
  | {
      changed: false;
      /** The check's reason; `application`: the server's Application doesn't exist yet; `account`: no such account. */
      reason: Extract<ImageCheck, { accepted: false }>["reason"] | "application" | "account";
    };
