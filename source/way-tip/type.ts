import type { ReactNode } from "react";

export interface WayTipProperties {
  /** Why the control is disabled (`useWayRefusal`'s `refusal`); none: the control alone. */
  refusal?: string;
  /** The control (a switch, a select). */
  children: ReactNode;
}
