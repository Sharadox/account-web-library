import type { ReactNode } from "react";

/** What an application's notice page needs. */
export interface ApplicationNoticePageProperties {
  /** The page's main heading. */
  title: string;
  /** The sentence under it, saying why. */
  description: string;
  /** What follows (a card with what the person can do). */
  children?: ReactNode;
}
