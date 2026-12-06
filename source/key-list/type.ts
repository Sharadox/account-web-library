import type { ReactNode } from "react";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

/** One item of a list: a thing with a name, its Delete button and anything about it. */
export interface KeyListItem {
  /** What it is known by (its key); given back to `onDelete`. */
  id: string;
  /** Its words, also naming its Delete button ("Delete Refund an Order"). */
  name: string;
  /** A line about it (its Penalty, "Requires Authentication"). */
  detail?: ReactNode;
  /** Its addition or removal is on its way: a loader, and no Delete. */
  pending: boolean;
  /** It can't be deleted (the Index Authorization Group). */
  locked?: boolean;
  /** More inside its card (a group's Actions and members). */
  children?: ReactNode;
}

export interface KeyListProperties {
  locale: AccountLocale;
  /** The list's heading ("Actions"); none when the section around it has one. */
  title?: string;
  description?: ReactNode;
  /** The Add button's words ("Add Action"). */
  addLabel: string;
  /** The field of the new item's key or address. */
  fieldLabel: string;
  fieldTip?: string;
  fieldType?: "text" | "url";
  /** What's wrong with a value as it's typed, or null. */
  validate?: (value: string) => string | null;
  /** More named fields in the form (a Penalty, a checkbox). */
  extraFields?: ReactNode;
  /** The items; undefined while on their way (Add waits, a skeleton row shows). */
  items: KeyListItem[] | undefined;
  /** Said when there are none. */
  emptyLabel: string;
  /** The new item, trimmed and checked, with the whole form; the form closes at once. */
  onAdd: (value: string, form: FormData) => void;
  onDelete: (id: string) => void;
  /** For what can't be undone: Delete asks first, in a dialog with this title and text. */
  confirmDeletion?: { title: string; text: string };
}
