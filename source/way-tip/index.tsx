"use client";
import { Tip } from "@sharadox/interface-web-library/tip";
import styles from "./index.module.scss";
import type { WayTipProperties } from "@sharadox/account-web-library/way-tip/type";

/**
 * A control the account may not use, with a tip beside it saying why (`refusal`, from `useWayRefusal`); without a
 * refusal, the control alone. `WayButton` does the same for buttons.
 *
 * @example
 * const { disabled, refusal } = useWayRefusal({ action: "communication-setting", way: "write" });
 * <WayTip refusal={refusal}><Switch disabled={disabled} … /></WayTip>
 */
export function WayTip({ refusal, children }: WayTipProperties) {
  if (!refusal) return children;
  return (
    <span className={styles.refused} data-way-refused="">
      {children}
      <Tip label={refusal} text={refusal} />
    </span>
  );
}
