import type { ReactNode } from "react";
import type { ActionWay } from "@sharadox/account-web-library/way-refusal/type";

export interface WayGateProperties {
  /** The way that reads the content (`{ action: "account", way: "read" }`); none: always shown. */
  way?: ActionWay;
  children: ReactNode;
}
