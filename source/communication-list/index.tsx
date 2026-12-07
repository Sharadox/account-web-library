"use client";
import { Suspense, use } from "react";
import { Card } from "@sharadox/interface-web-library/card";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { Switch } from "@sharadox/interface-web-library/switch";
import { WaySwitch } from "@sharadox/account-web-library/way-switch";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import styles from "./index.module.scss";
import type {
  CommunicationSwitch,
  CommunicationListProperties,
  CommunicationView,
} from "@sharadox/account-web-library/communication-list/type";
import { usePagedList } from "@sharadox/account-web-library/paged-list";
import type { Page } from "@sharadox/account-web-library/page/type";

type Shown = Omit<CommunicationListProperties, "communications"> & { communications?: Page<CommunicationView> };

/** The card, with a group of switches per Communication or (still on their way) one disabled switch and a skeleton. */
type CommunicationTarget = CommunicationSwitch extends infer Change
  ? Change extends CommunicationSwitch
    ? Omit<Change, "enabled">
    : never
  : never;

function CommunicationsView({ locale, communications, words, setCommunication, readCommunicationSettingPage }: Shown) {
  const pages = usePagedList(communications, readCommunicationSettingPage, ({ identifier }) => identifier);
  const run = useScreenAction(locale);
  const change = (target: CommunicationTarget) => (on: boolean) =>
    run(() => setCommunication({ ...target, enabled: on } as CommunicationSwitch), ACCOUNT_WORDS.common.saved);
  const text = ACCOUNT_WORDS.communications;
  const skeleton = (
    <div className={styles.group}>
      <Switch label="" checked={false} disabled onChange={change({ identifier: "", type: "application" })} />
      <SkeletonValue width="20ch" label={say(ACCOUNT_WORDS.common.loading, locale)} />
    </div>
  );
  return (
    <Card>
      <div className={styles.list}>
        {pages.items
          ? pages.items.map(({ identifier, required: locked, application, contacts }) => {
              const name = identifierWord(words, identifier);
              return (
                <div key={identifier} role="group" aria-label={name} className={styles.group}>
                  <div className={styles.heading}>
                    <span>{name}</span>
                    {locked && <span className={styles.note}>{say(text.locked, locale)}</span>}
                  </div>
                  {application !== null && (
                    <WaySwitch
                      way={{ action: "communication-setting", way: "write" }}
                      label={say(text.inApplication, locale)}
                      checked={locked || application}
                      disabled={locked}
                      onChange={change({ identifier, type: "application" })}
                    />
                  )}
                  {contacts?.map(({ contactId, address, enabled }) => (
                    <WaySwitch
                      way={{ action: "communication-setting", way: "write" }}
                      key={contactId}
                      label={address}
                      checked={locked || enabled}
                      disabled={locked}
                      onChange={change({ identifier, type: "contact", contactId })}
                    />
                  ))}
                </div>
              );
            })
          : skeleton}
        {pages.loading && skeleton}
        {pages.sentinel}
      </div>
    </Card>
  );
}

/** The card once the Communications are there. */
function LoadedCommunications({ communications, ...properties }: CommunicationListProperties) {
  return <CommunicationsView {...properties} communications={use(communications)} />;
}

/**
 * The Communications the account may get, each a group with a switch for the Application (the bell) and one per Email,
 * for the types it goes on (a switch flips at once with a loader, and back if refused); a required one (Authentication
 * Codes) is always on, so its switches are locked on. The card shows at once; the switches stream in, a page of
 * Communications at a time (the next as the list's end scrolls near).
 *
 * @example
 * <CommunicationList locale="en" communications={readCommunications()} words={words} setCommunication={setCommunication} />
 */
export function CommunicationList(properties: CommunicationListProperties) {
  return (
    <Suspense fallback={<CommunicationsView {...properties} communications={undefined} />}>
      <LoadedCommunications {...properties} />
    </Suspense>
  );
}
