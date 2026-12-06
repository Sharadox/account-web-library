"use client";
import { Suspense, use } from "react";
import { Card } from "@sharadox/interface-web-library/card";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { Switch } from "@sharadox/interface-web-library/switch";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { AUTHENTICATION_CODE_COMMUNICATION } from "@sharadox/account-web-library/communication-disabled";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import styles from "./index.module.scss";
import type {
  CommunicationListProperties,
  CommunicationView,
} from "@sharadox/account-web-library/communication-list/type";

type Shown = Omit<CommunicationListProperties, "communications"> & { communications?: CommunicationView[] };

/** The card, with a switch per Communication or (still on their way) one disabled switch and a skeleton. */
function CommunicationsView({ locale, communications, words, setCommunication }: Shown) {
  const run = useScreenAction(locale);
  const change = (identifier: string) => (on: boolean) =>
    run(() => setCommunication({ identifier, enabled: on }), ACCOUNT_WORDS.common.saved);
  return (
    <Card>
      <div className={styles.list}>
        {communications ? (
          communications.map(({ identifier, enabled }) => {
            const locked = identifier.startsWith(AUTHENTICATION_CODE_COMMUNICATION);
            return (
              <div key={identifier} className={styles.row}>
                <Switch
                  label={identifierWord(words, identifier)}
                  checked={locked || enabled}
                  disabled={locked}
                  onChange={change(identifier)}
                />
                {locked && <span className={styles.note}>{say(ACCOUNT_WORDS.notifications.locked, locale)}</span>}
              </div>
            );
          })
        ) : (
          <div className={styles.row}>
            <Switch label="" checked={false} disabled onChange={change("")} />
            <SkeletonValue width="20ch" label={say(ACCOUNT_WORDS.common.loading, locale)} />
          </div>
        )}
      </div>
    </Card>
  );
}

/** The card once the Communications are there. */
function LoadedCommunications({ communications, ...properties }: CommunicationListProperties) {
  return <CommunicationsView {...properties} communications={use(communications)} />;
}

/**
 * The Communications the account may get, a switch each (it flips at once with a loader, and back if refused);
 * Authentication Codes are always on, so their switch is locked on. The card shows at once; the switches stream in.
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
