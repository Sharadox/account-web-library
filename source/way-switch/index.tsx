"use client";
import { Switch } from "@sharadox/interface-web-library/switch";
import { useWayRefusal } from "@sharadox/account-web-library/way-refusal";
import { WayTip } from "@sharadox/account-web-library/way-tip";
import type { WaySwitchProperties } from "@sharadox/account-web-library/way-switch/type";

/**
 * A switch that does one way of one of the account system's Actions: disabled up front when the account may not do
 * it, with a tip beside it saying why, as `WayRefusalProvider` says; otherwise the interface's `Switch`, its own
 * `disabled` kept.
 *
 * @example
 * <WaySwitch way={{ action: "communication-setting", way: "write" }} label="Email" checked={on} onChange={set} />
 */
export function WaySwitch({ way, ...properties }: WaySwitchProperties) {
  const { disabled, refusal } = useWayRefusal(way);
  return (
    <WayTip refusal={refusal}>
      <Switch {...properties} disabled={Boolean(properties.disabled) || disabled} />
    </WayTip>
  );
}
