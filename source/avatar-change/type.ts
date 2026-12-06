import type { UploadCheckOptions, UploadRefusal } from "@sharadox/account-web-library/upload-check/type";

/** A new Avatar, as uploaded, with the limits it must keep (`checkUpload`'s defaults otherwise). */
export interface AvatarChange extends Omit<UploadCheckOptions, "declaredType"> {
  accountId: string;
  bytes: Uint8Array;
  /** The type the upload declared (`file.type`, checked against its bytes). */
  contentType: string;
  now?: number;
}

/** What changing the Avatar came to. */
export type AvatarChangeResult =
  | { changed: true; fileId: string; key: string }
  | {
      changed: false;
      /**
       * The upload check's reason; `application`: the server's Application doesn't exist yet; `account`: no such
       * account; `file-storage`: the old Avatar's object couldn't be deleted (the old Avatar stays).
       */
      reason: UploadRefusal | "application" | "account" | "file-storage";
    };

/** What removing the Avatar came to: removed, nothing to remove, or `file-storage` (its object is still there). */
export type AvatarRemoval = { removed: true } | { removed: false; reason?: "file-storage" };
