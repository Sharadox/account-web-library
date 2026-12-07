"use client";
import { useState, type FormEvent } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { Dialog } from "@sharadox/interface-web-library/dialog";
import { PendingMark } from "@sharadox/interface-web-library/pending-mark";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { TextField } from "@sharadox/interface-web-library/text-field";
import { WayButton } from "@sharadox/account-web-library/way-button";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import styles from "./index.module.scss";
import type { IdentifierListItem, IdentifierListProperties } from "@sharadox/account-web-library/identifier-list/type";

/**
 * A list of things known by a identifier (an Application's Actions, Roles, Rules, return addresses): each in
 * its own card with its Delete button (none when locked) and a loader while its change is on its way, and an Add
 * button before any form; the form checks the value as it's typed and closes once it's sent. With
 * `confirmDelete`, Delete asks first in a dialog (an Application, deleted with all it holds).
 *
 * @example
 * <IdentifierList locale="en" title="Actions" addLabel="Add Action" fieldLabel="Identifier" emptyLabel="None yet." items={items} onAdd={add} onDelete={remove} />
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
  const common = ACCOUNT_WORDS.common;
  const skeletonRow = (
    <li className={styles.item}>
      <span className={styles.text}>
        <SkeletonValue width="16ch" label={say(common.loading, locale)} />
      </span>
    </li>
  );
  const error = value.trim() && validate ? validate(value.trim()) : null;

  const close = () => {
    setAdding(false);
    setValue("");
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = value.trim();
    if (!typed || error) return;
    onAdd(typed, new FormData(event.currentTarget));
    close();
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
          onSubmit={submit}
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
