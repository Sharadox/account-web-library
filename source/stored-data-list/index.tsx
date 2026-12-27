import { Icon } from "@sharadox/icon-web-library/icon";
import { Card } from "@sharadox/interface-web-library/card";
import { ACCOUNT_STORED_DATA } from "@sharadox/account-web-library/account-stored-data";
import type { StoredData } from "@sharadox/account-web-library/account-stored-data/type";
import { ACCOUNT_WORDS, say, sayNamed } from "@sharadox/account-web-library/account-words";
import type { StoredDataListProperties } from "@sharadox/account-web-library/stored-data-list/type";
import styles from "./index.module.scss";

const W = ACCOUNT_WORDS.stored;

/**
 * Everything an application stores about a person, piece by piece, in three groups each with its badge's words: End-to-
 * End Encrypted (only their devices open it; `applicationName` can't), Encrypted on Our Servers, and Not Encrypted
 * (each with its reason; what will be encrypted soon marked Not Encrypted Yet). A group with nothing in it isn't shown.
 *
 * @example
 * <StoredDataList locale="en" applicationName="Sharadox" />
 */
export function StoredDataList({ locale, applicationName, fields = ACCOUNT_STORED_DATA }: StoredDataListProperties) {
  const groups = [
    { key: "end-to-end", icon: "shield", title: W.endToEnd, text: sayNamed(W.endToEndText, locale, applicationName) },
    { key: "server", icon: "lock", title: W.server, text: say(W.serverText, locale) },
    { key: "none", icon: "eye", title: W.none, text: say(W.noneText, locale) },
  ] as const;
  const of = (group: string) =>
    fields.filter(({ protection }) => (protection === "not-yet" ? "none" : protection) === group);
  const item = (field: StoredData) => (
    <li key={field.key} className={styles.field}>
      <strong>{say(field.label, locale)}</strong>
      {field.protection === "not-yet" && <span>{say(W.notYet, locale)}</span>}
      {field.reason && <span>{say(field.reason, locale)}</span>}
    </li>
  );
  return (
    <div className={styles.groups}>
      {groups.map(
        (group) =>
          of(group.key).length > 0 && (
            <section key={group.key}>
              <Card title={say(group.title, locale)} description={group.text} action={<Icon name={group.icon} />}>
                <ul className={styles.list}>{of(group.key).map(item)}</ul>
              </Card>
            </section>
          ),
      )}
    </div>
  );
}
