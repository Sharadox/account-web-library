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

/** The account system's own Communications, in the order Your Account shows them. */
const ACCOUNT_COMMUNICATIONS = Object.keys(ACCOUNT_WORDS.communicationIdentifier);

function CommunicationsView({
  locale,
  communications,
  words,
  groups = [],
  descriptions = {},
  setCommunication,
  readCommunicationSettingPage,
}: Shown) {
  const pages = usePagedList(communications, readCommunicationSettingPage, ({ identifier }) => identifier);
  const run = useScreenAction(locale);
  const change = (target: CommunicationTarget) => (on: boolean) =>
    run(() => setCommunication({ ...target, enabled: on } as CommunicationSwitch), ACCOUNT_WORDS.common.saved);
  const text = ACCOUNT_WORDS.communications;
  const skeleton = (
    <div className={styles.row}>
      <SkeletonValue width="20ch" label={say(ACCOUNT_WORDS.common.loading, locale)} />
      <div className={styles.switches}>
        <Switch label="" checked={false} disabled onChange={change({ identifier: "", type: "application" })} />
      </div>
    </div>
  );
  const describe = (identifier: string) => {
    const own =
      ACCOUNT_WORDS.communicationDescription[identifier as keyof typeof ACCOUNT_WORDS.communicationDescription];
    return descriptions[identifier] ?? (own && say(own, locale));
  };
  const row = ({ identifier, required: locked, application, contacts }: CommunicationView) => {
    const name = identifierWord(words, identifier);
    const description = describe(identifier);
    return (
      <li key={identifier} role="group" aria-label={name} className={styles.row}>
        <div className={styles.text}>
          <span className={styles.name}>{name}</span>
          {description && <span className={styles.description}>{description}</span>}
          {locked && <span className={styles.note}>{say(text.locked, locale)}</span>}
        </div>
        <div className={styles.switches}>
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
      </li>
    );
  };
  // The site's categories, then the account's own, then whatever no category holds, each a card when not empty.
  const items = pages.items ?? [];
  const claimed = new Set(groups.flatMap(({ identifiers }) => identifiers));
  const categories = [
    ...groups,
    {
      title: say(text.accountGroup, locale),
      description: say(text.accountGroupText, locale),
      identifiers: ACCOUNT_COMMUNICATIONS.filter((identifier) => !claimed.has(identifier)),
    },
  ];
  const placed = new Set(categories.flatMap(({ identifiers }) => identifiers));
  const cards = [
    ...categories.map(({ title, description, identifiers }) => ({
      title,
      description,
      shown: identifiers.flatMap((identifier) => items.filter((item) => item.identifier === identifier)),
    })),
    {
      title: say(text.otherGroup, locale),
      description: say(text.otherGroupText, locale),
      shown: items
        .filter(({ identifier }) => !placed.has(identifier))
        .sort((first, second) =>
          identifierWord(words, first.identifier).localeCompare(identifierWord(words, second.identifier), locale),
        ),
    },
  ].filter(({ shown }) => shown.length > 0);
  return (
    <div className={styles.cards}>
      {pages.items ? (
        cards.map(({ title, description, shown }) => (
          <Card key={title} title={title} description={description}>
            <ul className={styles.list} aria-label={title}>
              {shown.map(row)}
            </ul>
          </Card>
        ))
      ) : (
        <Card>{skeleton}</Card>
      )}
      {pages.loading && <Card>{skeleton}</Card>}
      {pages.sentinel}
    </div>
  );
}

/** The card once the Communications are there. */
function LoadedCommunications({ communications, ...properties }: CommunicationListProperties) {
  return <CommunicationsView {...properties} communications={use(communications)} />;
}

/**
 * The Communications the account may get, grouped by category, one card each (the site's `groups`, then the account's
 * own, Your Account, then Other Communications for the rest), each Communication its own row: its name, one line
 * saying what it is (`descriptions`; the account's own built in), and a switch for the Application (the bell) and one
 * per Email,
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
