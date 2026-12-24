import type { ReactNode } from "react";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { PageMore } from "@sharadox/account-web-library/paged-list/type";
import type { ActionWay } from "@sharadox/account-web-library/way-refusal/type";

/** One item of a list: a thing with a name, its Delete button and anything about it. */
export interface IdentifierListItem {
  /** What it is known by (its identifier); given back to `onDelete`. */
  id: string;
  /** Its words, also naming its Delete button ("Delete Refund an Order"). */
  name: string;
  /** A line about it (its Punishment, "Requires Authentication"). */
  detail?: ReactNode;
  /** Its addition or removal is on its way: a loader, and no Delete. */
  pending: boolean;
  /** It can't be deleted (the Index Role). */
  locked?: boolean;
  /** More inside its card (a group's Actions and members). */
  children?: ReactNode;
}

export interface IdentifierListProperties {
  locale: AccountLocale;
  /** The list's heading ("Actions"); none when the section around it has one. */
  title?: string;
  description?: ReactNode;
  /** The Add button's words ("Add Action"). */
  addLabel: string;
  /** The field of the new item's identifier or address. */
  fieldLabel: string;
  fieldTip?: string;
  fieldType?: "text" | "url";
  /** What's wrong with a value as it's typed, or null: shown on the field, and as a notification on Add. */
  validate?: (value: string) => string | null;
  /** More named fields in the form (a Punishment, a checkbox). */
  extraFields?: ReactNode;
  /** The items; undefined while on their way (Add waits, a skeleton row shows). */
  items: IdentifierListItem[] | undefined;
  /** Said when there are none. */
  emptyLabel: string;
  /**
   * The new item, trimmed and checked, with the whole form; the form closes at once. It may answer the refusal's
   * words (the server's) once known: the form opens again as typed, with them on the field.
   */
  onAdd: (value: string, form: FormData) => void | Promise<string | null>;
  onDelete: (id: string) => void;
  /** A paged list's end (`usePagedList`): a skeleton row while the next page is on its way, then its mark. */
  more?: PageMore;
  /** For what can't be undone: Delete asks first, in a dialog with this title and text. */
  confirmDelete?: { title: string; text: string };
  /** The way Add does: disabled up front, with why, when the account may not (`WayButton`). */
  addWay?: ActionWay;
  /** The way each Delete does, likewise. */
  deleteWay?: ActionWay;
}
