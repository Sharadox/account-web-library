import type { ButtonProperties } from "@sharadox/interface-web-library/button/type";
import type { ActionWay } from "@sharadox/account-web-library/way-refusal/type";

/** A button (never a link: a link can't be disabled) and the way of the account system's Action it does (none: a plain button). */
export type WayButtonProperties = Extract<ButtonProperties, { href?: undefined }> & {
  way?: ActionWay;
  /** A reason of its own the button can't be used now (the words of its tip): disabled, the tip saying it. */
  reason?: string;
};
