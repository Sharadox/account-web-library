import type { EditablePanelProperties as InterfaceEditablePanelProperties } from "@sharadox/interface-web-library/editable-field/type";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { ActionWay } from "@sharadox/account-web-library/way-refusal/type";

/** interface-web-library's editable panel, its words in the account system's language and its Edit button a way's. */
export interface EditablePanelProperties extends Omit<InterfaceEditablePanelProperties, "words" | "editButton"> {
  locale: AccountLocale;
  /** The way Save does (`{ action: "account-name", way: "write" }`): Edit is disabled up front, with why, when the account may not. */
  way?: ActionWay;
}
