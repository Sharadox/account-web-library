import type {
  ApplicationActions,
  ApplicationPartProperties,
  PagedPartProperties,
} from "@sharadox/account-web-library/application-list/type";

export interface ApplicationAddressListProperties
  extends
    ApplicationPartProperties,
    PagedPartProperties,
    Pick<ApplicationActions, "addReturnAddress" | "removeReturnAddress"> {
  returnAddresses: string[];
}
