"use client";
import { useState, type FormEvent } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { Dialog } from "@sharadox/interface-web-library/dialog";
import { PendingMark } from "@sharadox/interface-web-library/pending-mark";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { TextField } from "@sharadox/interface-web-library/text-field";
import { useToast } from "@sharadox/interface-web-library/toast";
import { WayButton } from "@sharadox/account-web-library/way-button";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import styles from "./index.module.scss";
import type { IdentifierListItem, IdentifierListProperties } from "@sharadox/account-web-library/identifier-list/type";

/**
 * A list of things known by a identifier (an Application's Actions, Roles, Rules, return addresses): each in
 * its own card with its Delete button (none when locked) and a loader while its change is on its way, and an Add
 * button before any form; the form checks the value as it's typed and closes once it's sent. Add is never silent: a
 * value the check refuses stays with the refusal on its field and as a notification, and a refusal `onAdd` answers
 * (the server's, in words) brings the form back as typed with it on the field. With
 * `confirmDelete`, Delete asks first in a dialog (an Application, deleted with all it holds).
 *
 * @example
 * <IdentifierList locale="en" title="Actions" description="What people can do." addLabel="Add Action" fieldLabel="Identifier" emptyLabel="None yet." items={items} onAdd={add} onDelete={remove} />
 */
export function IdentifierList({
  locale,
  title,
  description,
  addLabel,
  fieldLabel,
  fieldTip,
  fieldType = "text",
  validate,
  extraFields,
  items,
  emptyLabel,
  onAdd,
  onDelete,
  confirmDelete,
  more,
  addWay,
  deleteWay,
}: IdentifierListProperties) {
  const [confirming, setConfirming] = useState<IdentifierListItem | null>(null);
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState("");
  // The server's refusal of the value last sent, shown on the field until the value changes.
  const [refused, setRefused] = useState<{ value: string; words: string } | null>(null);
  const { notify } = useToast();
  const common = ACCOUNT_WORDS.common;
  const skeletonRow = (
    <li className={styles.item}>
      <span className={styles.text}>
        <SkeletonValue width="16ch" label={say(common.loading, locale)} />
      </span>
    </li>
  );
  const checked = value.trim() && validate ? validate(value.trim()) : null;
  const error = refused && refused.value === value ? refused.words : checked;

  const close = () => {
    setAdding(false);
    setValue("");
    setRefused(null);
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = value.trim();
    if (!typed) return;
    if (checked) return notify(checked, "error");
    const answer = onAdd(typed, new FormData(event.currentTarget));
    const sent = value;
    close();
    const words = await answer;
    if (!words) return;
    setValue(sent);
    setRefused({ value: sent, words });
    setAdding(true);
  };

  return (
    <div className={styles.list}>
      <div className={styles.top}>
        <div className={styles.heading}>
          {title && <h3 className={styles.title}>{title}</h3>}
          {description && <div className={styles.description}>{description}</div>}
        </div>
        {!adding && (
          <WayButton way={addWay} look="secondary" icon="plus" disabled={!items} onClick={() => setAdding(true)}>
            {addLabel}
          </WayButton>
        )}
      </div>
      {adding && (
        <form
          className={styles.form}
          onSubmit={(event) => void submit(event)}
          onKeyDown={(event) => {
            if (event.key === "Escape") close();
          }}
        >
          <TextField
            label={fieldLabel}
            name="value"
            type={fieldType}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            error={error}
            tip={fieldTip ? { text: fieldTip, label: say(common.tip, locale) } : undefined}
            autoFocus
          />
          {extraFields}
          <div className={styles.buttons}>
            <Button type="submit">{say(common.add, locale)}</Button>
            <Button look="secondary" onClick={close}>
              {say(common.cancel, locale)}
            </Button>
          </div>
        </form>
      )}
      {!items ? (
        <ul className={styles.items} aria-busy="true">
          {skeletonRow}
        </ul>
      ) : items.length === 0 ? (
        <p className={styles.empty}>{emptyLabel}</p>
      ) : (
        <ul className={styles.items} aria-busy={more?.loading || undefined}>
          {items.map((item) => (
            <li key={item.id} className={styles.item} data-pending={item.pending || undefined}>
              <div className={styles.row}>
                <span className={styles.text}>
                  <span className={styles.name}>{item.name}</span>
                  {item.detail && <span className={styles.detail}>{item.detail}</span>}
                </span>
                {item.pending && <PendingMark label={say(common.working, locale)} />}
                {!item.locked && (
                  <WayButton
                    way={deleteWay}
                    look="plain"
                    icon="trash"
                    disabled={item.pending}
                    aria-label={`${say(common.delete, locale)} ${item.name}`}
                    onClick={() => (confirmDelete ? setConfirming(item) : onDelete(item.id))}
                  >
                    {say(common.delete, locale)}
                  </WayButton>
                )}
              </div>
              {item.children}
            </li>
          ))}
          {more?.loading && skeletonRow}
        </ul>
      )}
      {more?.sentinel}
      {confirmDelete && (
        <Dialog
          open={confirming !== null}
          onClose={() => setConfirming(null)}
          title={confirmDelete.title}
          closeLabel={say(common.close, locale)}
        >
          <p className={styles.detail}>{confirmDelete.text}</p>
          <div className={styles.buttons}>
            <Button
              look="danger"
              icon="trash"
              onClick={() => {
                onDelete(confirming!.id);
                setConfirming(null);
              }}
            >
              {confirmDelete.title}
            </Button>
            <Button look="secondary" onClick={() => setConfirming(null)}>
              {say(common.cancel, locale)}
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
