import type {
  ApplicationActions,
  ApplicationPartProperties,
} from "@sharadox/account-web-library/application-list/type";

export interface ApplicationAddressListProperties
  extends ApplicationPartProperties, Pick<ApplicationActions, "addReturnAddress" | "removeReturnAddress"> {
  returnAddresses: string[];
}
