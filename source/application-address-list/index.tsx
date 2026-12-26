"use client";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { IdentifierList } from "@sharadox/account-web-library/identifier-list";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";
import { isReturnAddress } from "@sharadox/account-web-library/return-address-check";
import { useListAdd } from "@sharadox/account-web-library/list-add";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import type { ApplicationAddressListProperties } from "@sharadox/account-web-library/application-address-list/type";

/**
 * An Application's return addresses, where Sign In with… sends people back (matched exactly): each with Delete, and
 * Add checking the address as it's typed (https, or http on localhost). Changes show at once and go back if refused.
 *
 * @example
 * <ApplicationAddressList locale="en" application={{ id, key }} words={words} returnAddresses={addresses} addReturnAddress={…} removeReturnAddress={…} />
 */
export function ApplicationAddressList({
  locale,
  application,
  returnAddresses,
  addReturnAddress,
  removeReturnAddress,
  more,
}: ApplicationAddressListProperties) {
  const list = useOptimisticList(returnAddresses, (address) => address);
  const run = useScreenAction(locale);
  const listAdd = useListAdd(locale);
  const text = ACCOUNT_WORDS.applications;
  const common = ACCOUNT_WORDS.common;
  const applicationId = application.id;
  return (
    <IdentifierList
      locale={locale}
      more={more}
      addWay={{ action: "application-address", way: "create" }}
      deleteWay={{ action: "application-address", way: "delete" }}
      title={say(text.returnAddresses, locale)}
      description={say(text.returnAddressesText, locale)}
      addLabel={say(text.addReturnAddress, locale)}
      fieldLabel={say(text.returnAddress, locale)}
      fieldTip={say(text.returnAddressTip, locale)}
      fieldType="url"
      validate={(value) =>
        !isReturnAddress(value)
          ? explainRefusal({ reason: "address-invalid" }, locale)
          : // Adding one already listed would change nothing: said as listed instead of a silent "Added".
            list.items.some(({ item }) => item === value)
            ? explainRefusal({ reason: "listed" }, locale)
            : null
      }
      emptyLabel={say(text.noReturnAddresses, locale)}
      items={list.items.map(({ item, pending }) => ({ id: item, name: item, pending }))}
      onAdd={(address) =>
        listAdd(
          (send) => list.add(address, send),
          () => addReturnAddress({ applicationId, address }),
          common.added,
        )
      }
      onDelete={(address) =>
        void list.remove(address, () => run(() => removeReturnAddress({ applicationId, address }), common.deleted))
      }
    />
  );
}
