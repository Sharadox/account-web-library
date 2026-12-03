"use client";
import { useState } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { Checkbox } from "@sharadox/interface-web-library/checkbox";
import { CopyButton } from "@sharadox/interface-web-library/copy-button";
import { Dialog } from "@sharadox/interface-web-library/dialog";
import { Select } from "@sharadox/interface-web-library/select";
import { TextField } from "@sharadox/interface-web-library/text-field";
import { useAccountAction } from "@sharadox/account-web-library/account-action";
import { formatAccountTime } from "@sharadox/account-web-library/account-time";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { PendingRows } from "@sharadox/account-web-library/pending-rows";
import { ScopeList } from "@sharadox/account-web-library/scope-list";
import type { ApiKeyPanelProperties } from "@sharadox/account-web-library/api-key-panel/type";
import styles from "./index.module.scss";

const DAYS = [7, 30, 90];

/**
 * The account's keys for programs: made with a name, what each may do and how long it works (shown once, to copy),
 * and revoked.
 *
 * @example
 * <ApiKeyPanel locale="en" keys={keys} available={permissions} create={create} revoke={revoke} />
 */
export function ApiKeyPanel({ locale, keys, available = [], create, revoke }: ApiKeyPanelProperties) {
  const words = ACCOUNT_WORDS.access;
  const common = ACCOUNT_WORDS.common;
  const making = useAccountAction();
  const ending = useAccountAction();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [scope, setScope] = useState<string[]>([]);
  const [days, setDays] = useState("30");
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  const close = () => {
    setAdding(false);
    setName("");
    setScope([]);
    setError(null);
  };
  const make = async () => {
    if (!name.trim()) return setError(say(ACCOUNT_WORDS.security.nameNeeded, locale));
    if (scope.length === 0) return setError(say(words.scopeNeeded, locale));
    const refusal = await making.submit(() => create({ name: name.trim(), scope, days: Number(days) }), {
      onDone: ({ key }) => {
        close();
        setMade(key);
      },
    });
    setError(refusal);
  };

  return (
    <Card>
      {!keys ? (
        <PendingRows
          locale={locale}
          rows={2}
          values={["18ch", "32ch"]}
          className={styles.list}
          rowClassName={styles.item}
        />
      ) : keys.length === 0 ? (
        <p className={styles.empty}>{say(common.none, locale)}</p>
      ) : (
        <ul className={styles.list}>
          {keys.map((key) => (
            <li key={key.id} className={styles.item} aria-busy={removing === key.id || undefined}>
              <div className={styles.about}>
                <strong>{key.name}</strong>
                <span>
                  {say(words.until, locale)} {formatAccountTime(key.expiresAt, locale)} ·{" "}
                  {key.lastUsedAt
                    ? `${say(words.lastUsed, locale)} ${formatAccountTime(key.lastUsedAt, locale)}`
                    : say(words.neverUsed, locale)}
                </span>
                <ScopeList locale={locale} scope={key.scope} />
              </div>
              <Button
                look="secondary"
                pending={removing === key.id}
                pendingLabel={say(common.removing, locale)}
                onClick={async () => {
                  setRemoving(key.id);
                  await ending.run(() => revoke(key.id), { success: say(common.done, locale) });
                  setRemoving(null);
                }}
              >
                {say(words.revoke, locale)}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <div className={styles.form}>
          <TextField
            label={say(words.keyName, locale)}
            name="name"
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            maxLength={100}
            autoFocus
          />
          <Select
            label={say(words.lasts, locale)}
            options={DAYS.map((count) => ({ value: String(count), label: `${count} ${say(words.days, locale)}` }))}
            value={days}
            onChange={setDays}
          />
          <fieldset className={styles.choices}>
            <legend>{say(words.mayDo, locale)}</legend>
            {available.length === 0 && <p className={styles.empty}>{say(words.nothingToAllow, locale)}</p>}
            {available.map(({ key, text }) => (
              <Checkbox
                key={key}
                label={text ?? key}
                checked={scope.includes(key)}
                onChange={(event) => {
                  const on = event.currentTarget.checked;
                  setScope((before) => (on ? [...before, key] : before.filter((one) => one !== key)));
                }}
              />
            ))}
          </fieldset>
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
          <div className={styles.buttons}>
            <Button pending={making.pending} pendingLabel={say(common.working, locale)} onClick={() => void make()}>
              {say(words.createKey, locale)}
            </Button>
            <Button look="secondary" disabled={making.pending} onClick={close}>
              {say(common.cancel, locale)}
            </Button>
          </div>
        </div>
      ) : (
        <Button look="secondary" className={styles.add} disabled={!keys} onClick={() => setAdding(true)}>
          {say(common.add, locale)}
        </Button>
      )}
      <Dialog
        open={made !== null}
        onClose={() => setMade(null)}
        title={say(words.newKey, locale)}
        closeLabel={say(common.close, locale)}
      >
        <p className={styles.empty}>{say(words.newKeyText, locale)}</p>
        <code className={styles.secret}>{made}</code>
        <div className={styles.buttons}>
          <CopyButton value={made ?? ""} label={say(common.copy, locale)} copiedLabel={say(common.copied, locale)} />
          <Button onClick={() => setMade(null)}>{say(common.close, locale)}</Button>
        </div>
      </Dialog>
    </Card>
  );
}
