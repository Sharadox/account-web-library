"use client";
import { Suspense, use, useState, type CSSProperties, type ReactNode } from "react";
import { Card } from "@sharadox/interface-web-library/card";
import { Select } from "@sharadox/interface-web-library/select";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { Switch } from "@sharadox/interface-web-library/switch";
import { Tip } from "@sharadox/interface-web-library/tip";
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
    <div className={styles.skeleton}>
      <SkeletonValue width="20ch" label={say(ACCOUNT_WORDS.common.loading, locale)} />
      <div>
        <Switch label="" checked={false} disabled onChange={change({ identifier: "", type: "application" })} />
      </div>
    </div>
  );
  const describe = (identifier: string) => {
    const own =
      ACCOUNT_WORDS.communicationDescription[identifier as keyof typeof ACCOUNT_WORDS.communicationDescription];
    return descriptions[identifier] ?? (own && say(own, locale));
  };
  // The columns, named once in each card's header: the Application (the bell), then each of the account's Emails.
  const items = pages.items ?? [];
  const inApplication = items.some(({ application }) => application !== null);
  const emails = items.find(({ contacts }) => contacts && contacts.length > 0)?.contacts ?? [];
  const [chosenEmail, setChosenEmail] = useState<string | undefined>(undefined);
  const shownEmail = emails.some(({ contactId }) => contactId === chosenEmail) ? chosenEmail : emails[0]?.contactId;
  const columns = `minmax(0, 1fr) repeat(${Number(inApplication) + emails.length}, minmax(96px, 200px))`;
  const header = (
    // The switches carry their own names (the Communication and its column); the header only shows them, apart from
    // each Email column's tip, which gives its full address.
    <div className={styles.header} data-testid="communication-columns">
      <span aria-hidden="true" />
      {inApplication && <span aria-hidden="true">{say(text.inApplication, locale)}</span>}
      {emails.map(({ contactId, address }) => (
        <span
          key={contactId}
          role="group"
          aria-label={address}
          className={styles.column}
          data-column={contactId}
          data-chosen={contactId === shownEmail ? "" : undefined}
        >
          <span className={styles.columnName}>
            <span aria-hidden="true">{say(text.emailShort, locale)}</span>
            <Tip label={address} text={address} />
          </span>
          <span className={styles.address} aria-hidden="true">
            {address}
          </span>
        </span>
      ))}
    </div>
  );
  const row = ({ identifier, required: locked, application, contacts }: CommunicationView) => {
    const name = identifierWord(words, identifier);
    const description = describe(identifier);
    const cell = (column: string, control: ReactNode) => (
      <div
        key={column}
        className={styles.cell}
        data-column={column}
        data-chosen={column === "application" || column === shownEmail ? "" : undefined}
      >
        {control}
      </div>
    );
    return (
      <li key={identifier} role="group" aria-label={name} className={styles.row}>
        <div className={styles.text}>
          <span className={styles.name}>{name}</span>
          {description && <span className={styles.description}>{description}</span>}
          {locked && <span className={styles.note}>{say(text.locked, locale)}</span>}
        </div>
        {inApplication &&
          cell(
            "application",
            application !== null && (
              <WaySwitch
                way={{ action: "communication-setting", way: "write" }}
                label={`${name}: ${say(text.inApplication, locale)}`}
                shownLabel={say(text.inApplicationShort, locale)}
                checked={locked || application}
                disabled={locked}
                onChange={change({ identifier, type: "application" })}
              />
            ),
          )}
        {emails.map(({ contactId, address }) => {
          const contact = contacts?.find((candidate) => candidate.contactId === contactId);
          return cell(
            contactId,
            contact && (
              <WaySwitch
                way={{ action: "communication-setting", way: "write" }}
                label={`${name}: ${address}`}
                shownLabel={say(text.emailShort, locale)}
                checked={locked || contact.enabled}
                disabled={locked}
                onChange={change({ identifier, type: "contact", contactId })}
              />
            ),
          );
        })}
      </li>
    );
  };
  // The site's categories, then the account's own, then whatever no category holds, each a card when not empty.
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
    <div className={styles.cards} style={{ "--communication-columns": columns } as CSSProperties}>
      {emails.length > 1 && (
        <Select
          className={styles.emailChoice}
          label={say(text.emailShown, locale)}
          options={emails.map(({ contactId, address }) => ({ value: contactId, label: address }))}
          value={shownEmail}
          onChange={setChosenEmail}
        />
      )}
      {pages.items ? (
        cards.map(({ title, description, shown }) => (
          <Card key={title} title={title} description={description}>
            <div className={styles.grid}>
              {header}
              <ul className={styles.list} aria-label={title}>
                {shown.map(row)}
              </ul>
            </div>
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
 * own, Your Account, then Other Communications for the rest). Each card is a grid: one header row naming the columns once (In This Application, then each Email), then
 * each Communication's row: its name, one line saying what it is (`descriptions`; the account's own built in), and one
 * switch per column, named after the Communication and the column ("Quotation Sent: ana@example.com"),
 * for the types it goes on (a switch flips at once with a loader, and back if refused); a required one (Authentication
 * Codes) is always on, so its switches are locked on. The card shows at once; the switches stream in, a page of
 * Communications at a time (the next as the list's end scrolls near). On a phone the header goes and each row shows two
 * compact switches with short words (Application, Email); with several Emails, a select chooses which one's column
 * shows.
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
