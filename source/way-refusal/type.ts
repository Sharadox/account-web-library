import type { ReactNode } from "react";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { Way } from "@sharadox/account-web-library/way/type";
import type { WayAnswer } from "@sharadox/account-web-library/way-answer-list/type";

/** One way of one of the account system's Actions: what a control does, or what a section reads. */
export interface ActionWay {
  action: string;
  way: Way;
}

/** Whether a control is disabled, and why when the account may not do its way. */
export interface WayRefusal {
  disabled: boolean;
  /** The refusal's words, in the reader's language (absent while loading, or when allowed). */
  refusal?: string;
}

export interface WayRefusalProviderProperties {
  locale: AccountLocale;
  /**
   * What `may` answers for each way of the site's Application, for the account in use (`listWayAnswers`, computed on
   * the server), on its way; null: not known (every control stays enabled, and the server decides).
   */
  answers: Promise<readonly WayAnswer[] | null>;
  children: ReactNode;
}
