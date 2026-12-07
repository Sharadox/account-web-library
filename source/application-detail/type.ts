import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type {
  ApplicationActions,
  ApplicationDetail,
  ApplicationPageReads,
} from "@sharadox/account-web-library/application-list/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";

export interface ApplicationDetailPanelProperties extends ApplicationActions, ApplicationPageReads {
  locale: AccountLocale;
  application: ApplicationDetail;
  /** The Application's words for its identifiers. */
  words: IdentifierWords;
}
