import type { ReactNode } from "react";

export interface AccountAvatarProperties {
  name: string;
  /** The account's picture (any image type, shown as uploaded), or null for initials. */
  avatarUrl: string | null;
  /** Its width and height in pixels (36 by default). */
  size?: number;
  className?: string;
  /** It is the account in use's own Avatar: a picture just chosen (`setAvatarPreview`) shows here at once. */
  preview?: boolean;
  /** What shows without a picture, in place of the initials (the bar's Avatar button: the account icon). */
  empty?: ReactNode;
}
