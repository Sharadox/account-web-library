"use client";
import { useState } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { useAccountAction } from "@sharadox/account-web-library/account-action";
import { formatAccountTime } from "@sharadox/account-web-library/account-time";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { PendingRows } from "@sharadox/account-web-library/pending-rows";
import { ScopeList } from "@sharadox/account-web-library/scope-list";
import type { ConnectedPanelProperties } from "@sharadox/account-web-library/connected-panel/type";
import styles from "./index.module.scss";

/**
 * The applications and programs that may use the account, what each may do, and taking that back.
 *
 * @example
 * <ConnectedPanel locale="en" connected={connected} disconnect={disconnect} />
 */
export function ConnectedPanel({ locale, connected, disconnect }: ConnectedPanelProperties) {
  const { run } = useAccountAction();
  const [removing, setRemoving] = useState<string | null>(null);
  const words = ACCOUNT_WORDS.access;
  if (!connected)
    return (
      <Card>
        <PendingRows
          locale={locale}
          rows={2}
          values={["18ch", "32ch"]}
          className={styles.list}
          rowClassName={styles.item}
        />
      </Card>
    );
  return (
    <Card>
      {connected.length === 0 ? (
        <p className={styles.empty}>{say(words.noneConnected, locale)}</p>
      ) : (
        <ul className={styles.list}>
          {connected.map((row) => (
            <li key={row.id} className={styles.item} aria-busy={removing === row.id || undefined}>
              <div className={styles.about}>
                <strong>{row.client.name}</strong>
                <span>
                  {say(words.since, locale)} {formatAccountTime(row.createdAt, locale)} ·{" "}
                  {row.lastUsedAt
                    ? `${say(words.lastUsed, locale)} ${formatAccountTime(row.lastUsedAt, locale)}`
                    : say(words.neverUsed, locale)}
                  {row.endsWithSignIn && ` · ${say(words.endsWithSignIn, locale)}`}
                </span>
                <ScopeList locale={locale} scope={row.scope} />
              </div>
              <Button
                look="secondary"
                pending={removing === row.id}
                pendingLabel={say(ACCOUNT_WORDS.common.removing, locale)}
                onClick={async () => {
                  setRemoving(row.id);
                  await run(() => disconnect(row.id), { success: say(ACCOUNT_WORDS.common.done, locale) });
                  setRemoving(null);
                }}
              >
                {say(words.disconnect, locale)}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
