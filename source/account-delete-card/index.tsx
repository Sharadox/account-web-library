"use client";
import { Suspense, use, useState, type FormEvent } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { Dialog } from "@sharadox/interface-web-library/dialog";
import { TextField } from "@sharadox/interface-web-library/text-field";
import { WayButton } from "@sharadox/account-web-library/way-button";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import styles from "./index.module.scss";
import type { AccountDeleteCardProperties } from "@sharadox/account-web-library/account-delete-card/type";

/** The card, with Delete Account waiting while the Identifier is on its way. */
function DeleteView({
  locale,
  identifier,
  deleteAccount,
}: Omit<AccountDeleteCardProperties, "identifier"> & { identifier?: string }) {
  const run = useScreenAction(locale);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [pending, setPending] = useState(false);
  const words = ACCOUNT_WORDS.data;
  const confirmed = identifier !== undefined && typed.trim().toLowerCase() === identifier.toLowerCase();

  const close = () => {
    setOpen(false);
    setTyped("");
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    await run(deleteAccount, ACCOUNT_WORDS.common.deleted);
    setPending(false);
  };

  return (
    <Card
      tone="danger"
      description={say(words.deleteText, locale)}
      action={
        <WayButton
          way={{ action: "account", way: "delete" }}
          look="danger"
          icon="trash"
          disabled={identifier === undefined}
          onClick={() => setOpen(true)}
        >
          {say(words.deleteAccount, locale)}
        </WayButton>
      }
    >
      <Dialog
        open={open}
        onClose={close}
        title={say(words.deleteAccount, locale)}
        closeLabel={say(ACCOUNT_WORDS.common.close, locale)}
      >
        {open && (
          <form className={styles.form} onSubmit={(event) => void submit(event)}>
            <TextField
              label={say(words.confirmDelete, locale)}
              prefix="@"
              value={typed}
              onChange={(event) => setTyped(event.currentTarget.value)}
              autoComplete="off"
              spellCheck={false}
              autoFocus
            />
            <div className={styles.buttons}>
              <Button type="submit" look="danger" disabled={!confirmed} pending={pending}>
                {say(words.deleteAccount, locale)}
              </Button>
              <Button look="secondary" onClick={close} disabled={pending}>
                {say(ACCOUNT_WORDS.common.cancel, locale)}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </Card>
  );
}

/** The card once the Identifier is there. */
function LoadedDelete({ identifier, ...properties }: AccountDeleteCardProperties) {
  return <DeleteView {...properties} identifier={use(identifier)} />;
}

/**
 * Delete Account, for good: a danger card whose button opens a dialog asking to type the Identifier (in any case);
 * the button shows a loader while it runs, and a refusal (files that couldn't be deleted) is notified. Applications the
 * account owns go with it, everything in them included. The site's action
 * signs out and leads away once the account is gone.
 *
 * @example
 * <AccountDeleteCard locale="en" identifier={readIdentifier()} deleteAccount={deleteAccount} />
 */
export function AccountDeleteCard(properties: AccountDeleteCardProperties) {
  return (
    <Suspense fallback={<DeleteView {...properties} identifier={undefined} />}>
      <LoadedDelete {...properties} />
    </Suspense>
  );
}
