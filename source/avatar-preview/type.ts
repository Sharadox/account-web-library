/** A picture shown in place of the account in use's Avatar before the page has it: `url` while the Avatar is still `over`. */
export interface AvatarPreview {
  /** The picture to show (a chosen file's object address), or null: none (being removed). */
  url: string | null;
  /** The Avatar's address the page had when it started (null: none); once the page has another, the preview is over. */
  over: string | null;
}
