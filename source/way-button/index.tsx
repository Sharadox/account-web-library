"use client";
import { Button } from "@sharadox/interface-web-library/button";
import { useWayRefusal } from "@sharadox/account-web-library/way-refusal";
import { WayTip } from "@sharadox/account-web-library/way-tip";
import type { WayButtonProperties } from "@sharadox/account-web-library/way-button/type";

/**
 * A button that does one way of one of the account system's Actions: disabled up front when the account may not do
 * it, with a tip beside it saying why (the refusal's words), as `WayRefusalProvider` says; otherwise the interface's
 * `Button`, its own `disabled` kept. Without a `way`, a plain `Button`. A `reason` of its own (the last Email, say)
 * disables it too, its tip saying that reason (the way's refusal, when there is one, is said instead). The server still refuses what the account may
 * not do.
 *
 * @example
 * <WayButton way={{ action: "avatar", way: "delete" }} look="secondary" icon="trash" onClick={remove}>Delete</WayButton>
 */
export function WayButton({ way, reason, ...properties }: WayButtonProperties) {
  const { disabled, refusal } = useWayRefusal(way);
  return (
    <WayTip refusal={refusal ?? reason}>
      <Button {...properties} disabled={Boolean(properties.disabled) || disabled || reason !== undefined} />
    </WayTip>
  );
}
