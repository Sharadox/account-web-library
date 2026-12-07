import type { ReactNode } from "react";
import type { ActionWay } from "@sharadox/account-web-library/way-refusal/type";

export interface AccountSectionProperties {
  /** Where jumps to it land (`#devices`): the section's key. */
  id: string;
  /** Its name, the heading. */
  title: string;
  /** A line under the heading. */
  description?: ReactNode;
  /** Named, but without a visible heading (the only section on its page). */
  hideTitle?: boolean;
  /**
   * The way that reads its content (`{ action: "account", way: "read" }`): when the account may not do it, a short
   * notice saying why takes the content's place (`WayGate`), the heading kept.
   */
  read?: ActionWay;
  children: ReactNode;
}
