export interface AccountAvatarProperties {
  name: string;
  /** The account's picture (any image type, shown as uploaded), or null for initials. */
  avatarUrl: string | null;
  /** Its width and height in pixels (36 by default). */
  size?: number;
  className?: string;
}
