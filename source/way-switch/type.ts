import type { SwitchProperties } from "@sharadox/interface-web-library/switch/type";
import type { ActionWay } from "@sharadox/account-web-library/way-refusal/type";

/** A switch and the way of the account system's Action it does. */
export type WaySwitchProperties = SwitchProperties & { way: ActionWay };
