"use client";
import { Suspense, use, useState, type FormEvent } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { Checkbox } from "@sharadox/interface-web-library/checkbox";
import { CopyButton } from "@sharadox/interface-web-library/copy-button";
import { Select } from "@sharadox/interface-web-library/select";
import { TextField } from "@sharadox/interface-web-library/text-field";
import { useToast } from "@sharadox/interface-web-library/toast";
import { WayButton } from "@sharadox/account-web-library/way-button";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { CREATABLE_ACCESS_KINDS, isCreatableAccessKind } from "@sharadox/account-web-library/access-kind";
import styles from "./index.module.scss";
import type { Way } from "@sharadox/account-web-library/way/type";
import type {
  AccessCreatePanelProperties,
  ActionReference,
} from "@sharadox/account-web-library/access-create-panel/type";

type Shown = Omit<AccessCreatePanelProperties, "actions"> & { actions?: ActionReference[] };

/** The Actions grouped by their Application, in the order given. */
const byApplication = (actions: ActionReference[]) => {
  const groups = new Map<string, ActionReference[]>();
  for (const action of actions)
    groups.set(action.applicationIdentifier, [...(groups.get(action.applicationIdentifier) ?? []), action]);
  return [...groups];
};

/** The card: Create Access (disabled while the Actions are on their way), its form, then the token once. */
function CreateView({ locale, actions, words, createAccess }: Shown) {
  const [stage, setStage] = useState<"closed" | "form" | "token">("closed");
  const [dated, setDated] = useState(false);
  const [chosenApplication, setChosenApplication] = useState("");
  const [kind, setKind] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const { notify } = useToast();
  const text = ACCOUNT_WORDS.access;
  const common = ACCOUNT_WORDS.common;
  const applications = actions ? byApplication(actions) : [];
  const shown = applications.find(([identifier]) => identifier === chosenApplication)?.[1] ?? [];

  const open = () => {
    setStage("form");
    setChosenApplication(applications[0]![0]);
    setKind("");
    setDated(false);
    setError(null);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isCreatableAccessKind(kind)) return setError(explainRefusal({ reason: "kind" }, locale));
    const form = new FormData(event.currentTarget);
    const authorizations = form
      .getAll("action")
      .map(String)
      .map((value) => {
        const split = value.lastIndexOf(":");
        return { actionIdentifier: value.slice(0, split), way: value.slice(split + 1) as Way };
      });
    let expiresAt: string | null = null;
    if (dated) {
      const moment = new Date(String(form.get("expiresAt")));
      if (Number.isNaN(moment.getTime()) || moment.getTime() <= Date.now())
        return setError(explainRefusal({ reason: "expiration" }, locale));
      expiresAt = moment.toISOString();
    }
    setPending(true);
    setError(null);
    const answer = await createAccess({ kind, applicationIdentifier: chosenApplication, authorizations, expiresAt });
    setPending(false);
    if ("token" in answer) {
      setToken(answer.token);
      setStage("token");
      notify(say(common.created, locale), "success");
    } else setError(explainRefusal(answer, locale));
  };

  return (
    <Card
      description={say(text.createText, locale)}
      action={
        stage === "closed" && (
          <WayButton
            way={{ action: "access", way: "create" }}
            icon="plus"
            disabled={applications.length === 0}
            onClick={open}
          >
            {say(ACCOUNT_WORDS.section.createAccess, locale)}
          </WayButton>
        )
      }
    >
      {stage === "form" && (
        <form className={styles.form} onSubmit={(event) => void submit(event)}>
          <Select
            label={say(text.kind, locale)}
            value={kind}
            onChange={setKind}
            placeholder={say(text.kindPick, locale)}
            options={CREATABLE_ACCESS_KINDS.map((value) => ({
              value,
              label: say(ACCOUNT_WORDS.accessKind[value], locale),
            }))}
          />
          <Select
            label={say(text.application, locale)}
            value={chosenApplication}
            onChange={setChosenApplication}
            options={applications.map(([identifier]) => ({
              value: identifier,
              label: identifierWord(words, identifier),
            }))}
          />
          <fieldset className={styles.group}>
            <legend>{say(text.specificActions, locale)}</legend>
            {shown.map((action) => (
              <Checkbox
                key={`${chosenApplication}.${action.actionIdentifier}:${action.way}`}
                name="action"
                value={`${action.actionIdentifier}:${action.way}`}
                label={`${identifierWord(words, action.actionIdentifier, chosenApplication)} · ${say(ACCOUNT_WORDS.way[action.way], locale)}`}
              />
            ))}
          </fieldset>
          <Select
            label={say(text.expiration, locale)}
            value={dated ? "date" : "never"}
            onChange={(value) => setDated(value === "date")}
            options={[
              { value: "never", label: say(text.noExpiration, locale) },
              { value: "date", label: say(text.chosenDate, locale) },
            ]}
          />
          {dated && <TextField label={say(text.date, locale)} name="expiresAt" type="datetime-local" />}
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
          <div className={styles.buttons}>
            <Button type="submit" pending={pending} pendingLabel={say(common.creating, locale)}>
              {say(common.create, locale)}
            </Button>
            <Button look="secondary" disabled={pending} onClick={() => setStage("closed")}>
              {say(common.cancel, locale)}
            </Button>
          </div>
        </form>
      )}
      {stage === "token" && (
        <div className={styles.token}>
          <p className={styles.label}>{say(text.token, locale)}</p>
          <div className={styles.value}>
            <code>{token}</code>
            <CopyButton value={token} label={say(common.copy, locale)} copiedLabel={say(common.copied, locale)} />
          </div>
          <p className={styles.once}>{say(text.tokenOnce, locale)}</p>
          <div className={styles.buttons}>
            <Button look="secondary" onClick={() => setStage("closed")}>
              {say(common.close, locale)}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

/** The card once the Actions are there. */
function LoadedCreate({ actions, ...properties }: AccessCreatePanelProperties) {
  return <CreateView {...properties} actions={use(actions)} />;
}

/**
 * Creating an Access for an artificial intelligence agent or a program's code: Create Access opens the form, with its
 * kind to choose (Artificial Intelligence or Application, no default: a Create without one is refused here; never
 * Human, which only signing in makes), its one Application (an Access is
 * valid in one Application only; the first is chosen) and that Application's specific Actions to choose (none
 * chosen: whatever the account may there) and its expiration (No Expiration, or a date and
 * time, which must be in the future). The token is shown once, with a copy button, until closed. The card shows at
 * once; the Actions stream in.
 *
 * @example
 * <AccessCreatePanel locale="en" actions={readActions()} words={words} createAccess={createAccess} />
 */
export function AccessCreatePanel(properties: AccessCreatePanelProperties) {
  return (
    <Suspense fallback={<CreateView {...properties} actions={undefined} />}>
      <LoadedCreate {...properties} />
    </Suspense>
  );
}
