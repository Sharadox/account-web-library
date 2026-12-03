"use client";
import { useState } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { CopyButton } from "@sharadox/interface-web-library/copy-button";
import { TextField } from "@sharadox/interface-web-library/text-field";
import { useAccountAction } from "@sharadox/account-web-library/account-action";
import { formatAccountTime } from "@sharadox/account-web-library/account-time";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { PendingRows } from "@sharadox/account-web-library/pending-rows";
import type { AgentPanelProperties } from "@sharadox/account-web-library/agent-panel/type";
import styles from "./index.module.scss";

interface Field {
  name: string;
  label: string;
  hint?: string;
  prefix?: string;
}

/** A small form with its own refusal, closed once it's done. */
function AddForm({
  locale,
  fields,
  save,
  onSave,
  onClose,
}: {
  locale: AgentPanelProperties["locale"];
  fields: Field[];
  save: string;
  onSave: (values: Record<string, string>) => Promise<string | null>;
  onClose: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className={styles.form}>
      {fields.map(({ name, ...field }) => (
        <TextField
          key={name}
          {...field}
          name={name}
          value={values[name] ?? ""}
          onChange={(event) => {
            const typed = event.currentTarget.value;
            setValues((before) => ({ ...before, [name]: typed }));
          }}
          autoComplete="off"
          spellCheck={false}
          maxLength={1_000}
        />
      ))}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.buttons}>
        <Button
          pending={pending}
          pendingLabel={say(ACCOUNT_WORDS.common.working, locale)}
          onClick={async () => {
            setPending(true);
            const refusal = await onSave(
              Object.fromEntries(fields.map(({ name }) => [name, (values[name] ?? "").trim()])),
            );
            setPending(false);
            if (refusal === null) onClose();
            else setError(refusal);
          }}
        >
          {save}
        </Button>
        <Button look="secondary" disabled={pending} onClick={onClose}>
          {say(ACCOUNT_WORDS.common.cancel, locale)}
        </Button>
      </div>
    </div>
  );
}

/**
 * The person's agents (programs that work alone), each with its id to copy and the keys it signs in with: made, given
 * keys (the public half only), and removed.
 *
 * @example
 * <AgentPanel locale="en" agents={agents} create={create} remove={remove} addKey={addKey} revokeKey={revokeKey} />
 */
export function AgentPanel({ locale, agents, create, remove, addKey, revokeKey }: AgentPanelProperties) {
  const words = ACCOUNT_WORDS.access;
  const common = ACCOUNT_WORDS.common;
  const { run, submit } = useAccountAction();
  // What has its form open: an agent's id for a key, "agent" for a new agent.
  const [adding, setAdding] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const close = () => setAdding(null);

  return (
    <Card>
      {!agents ? (
        <PendingRows
          locale={locale}
          rows={2}
          values={["18ch", "32ch"]}
          className={styles.list}
          rowClassName={styles.item}
        />
      ) : agents.length === 0 ? (
        <p className={styles.empty}>{say(common.none, locale)}</p>
      ) : (
        <ul className={styles.list}>
          {agents.map((agent) => (
            <li key={agent.id} className={styles.agent} aria-busy={removing === agent.id || undefined}>
              <div className={styles.about}>
                <strong>{agent.name}</strong>
                <span>
                  @{agent.identifier} · {say(words.since, locale)} {formatAccountTime(agent.createdAt, locale)}
                </span>
                <div className={styles.buttons}>
                  <code className={styles.secret}>{agent.id}</code>
                  <CopyButton
                    value={agent.id}
                    label={say(common.copy, locale)}
                    copiedLabel={say(common.copied, locale)}
                  />
                </div>
              </div>
              {agent.keys.length > 0 && (
                <ul className={styles.list} aria-label={say(words.agentKeys, locale)}>
                  {agent.keys.map((key) => (
                    <li key={key.id} className={styles.item} aria-busy={removing === key.id || undefined}>
                      <div className={styles.about}>
                        <strong>{key.name}</strong>
                        <span>
                          {key.lastUsedAt
                            ? `${say(words.lastUsed, locale)} ${formatAccountTime(key.lastUsedAt, locale)}`
                            : say(words.neverUsed, locale)}
                        </span>
                        <div className={styles.buttons}>
                          <code className={styles.secret}>{key.id}</code>
                          <CopyButton
                            value={key.id}
                            label={say(common.copy, locale)}
                            copiedLabel={say(common.copied, locale)}
                          />
                        </div>
                      </div>
                      <Button
                        look="secondary"
                        pending={removing === key.id}
                        pendingLabel={say(common.removing, locale)}
                        onClick={async () => {
                          setRemoving(key.id);
                          await run(() => revokeKey(agent.id, key.id), { success: say(common.done, locale) });
                          setRemoving(null);
                        }}
                      >
                        {say(words.revoke, locale)}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {adding === agent.id ? (
                <AddForm
                  locale={locale}
                  fields={[
                    { name: "name", label: say(words.agentKeyName, locale) },
                    {
                      name: "publicKey",
                      label: say(words.publicKey, locale),
                      hint: say(words.publicKeyText, locale),
                    },
                  ]}
                  save={say(common.save, locale)}
                  onSave={({ name, publicKey }) =>
                    submit(() => addKey(agent.id, { name: name!, publicKey: publicKey! }), {
                      success: say(common.saved, locale),
                    })
                  }
                  onClose={close}
                />
              ) : (
                <div className={styles.buttons}>
                  <Button look="secondary" onClick={() => setAdding(agent.id)}>
                    {say(words.addKey, locale)}
                  </Button>
                  <Button
                    look="plain"
                    icon="trash"
                    pending={removing === agent.id}
                    pendingLabel={say(common.removing, locale)}
                    onClick={async () => {
                      setRemoving(agent.id);
                      await run(() => remove(agent.id), { success: say(common.done, locale) });
                      setRemoving(null);
                    }}
                  >
                    {say(words.removeAgent, locale)}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {adding === "agent" ? (
        <AddForm
          locale={locale}
          fields={[
            { name: "name", label: say(ACCOUNT_WORDS.profile.name, locale) },
            {
              name: "identifier",
              label: say(ACCOUNT_WORDS.profile.identifier, locale),
              prefix: "@",
            },
          ]}
          save={say(words.createAgent, locale)}
          onSave={({ name, identifier }) =>
            submit(() => create({ name: name!, identifier: identifier! }), { success: say(common.done, locale) })
          }
          onClose={close}
        />
      ) : (
        <Button look="secondary" className={styles.add} disabled={!agents} onClick={() => setAdding("agent")}>
          {say(common.add, locale)}
        </Button>
      )}
    </Card>
  );
}
