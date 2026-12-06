import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

export interface AvatarCardProperties {
  locale: AccountLocale;
  /** The account's Name (for its initials) and its Avatar's address (null: none), on their way. */
  account: Promise<{ name: string; avatarUrl: string | null }>;
  /**
   * The server action around `setAvatar`: the form's `avatar` field is the chosen File, whose `type` and `name` the
   * action passes as `contentType` and `fileName`.
   */
  changeAvatar: (form: FormData) => Promise<ScreenAnswer>;
  /** The server action around `removeAvatar`. */
  removeAvatar: () => Promise<ScreenAnswer>;
}
