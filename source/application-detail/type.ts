import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { ApplicationActions, ApplicationDetail } from "@sharadox/account-web-library/application-list/type";
import type { KeyWords } from "@sharadox/account-web-library/key-words/type";

export interface ApplicationDetailPanelProperties extends ApplicationActions {
  locale: AccountLocale;
  application: ApplicationDetail;
  /** The Application's words for its keys. */
  words: KeyWords;
}
