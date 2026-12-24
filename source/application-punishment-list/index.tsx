"use client";
import { isIndexRole } from "@sharadox/account-web-library/role-index-check";
import { useState } from "react";
import { Checkbox } from "@sharadox/interface-web-library/checkbox";
import { PendingMark } from "@sharadox/interface-web-library/pending-mark";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { isDefinedIdentifier } from "@sharadox/account-web-library/defined-identifier-check";
import { IdentifierList } from "@sharadox/account-web-library/identifier-list";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";
import { punishmentWord } from "@sharadox/account-web-library/punishment-description";
import { useListAdd } from "@sharadox/account-web-library/list-add";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import styles from "./index.module.scss";
import type { ApplicationPunishmentListProperties } from "@sharadox/account-web-library/application-punishment-list/type";

/** The Roles a Punishment gives: a checkbox per Role of the Application (never the Index Role, every account's). */
function PunishmentRoles({
  locale,
  application,
  words,
  punishmentIdentifier,
  roles,
  given,
  addPunishmentRole,
  removePunishmentRole,
}: Omit<ApplicationPunishmentListProperties, "punishments" | "createPunishment" | "deletePunishment"> & {
  punishmentIdentifier: string;
  given: string[];
}) {
  const [changes, setChanges] = useState<ReadonlyMap<string, { given: boolean; pending: boolean }>>(new Map());
  const run = useScreenAction(locale);
  const text = ACCOUNT_WORDS.applications;
  const shown = roles.filter((role) => !isIndexRole(role));
  const toggle = async (roleIdentifier: string, giving: boolean) => {
    setChanges((map) => new Map(map).set(roleIdentifier, { given: giving, pending: true }));
    const input = { applicationId: application.id, punishmentIdentifier, roleIdentifier };
    const done = await run(
      () => (giving ? addPunishmentRole(input) : removePunishmentRole(input)),
      ACCOUNT_WORDS.common.saved,
    );
    setChanges((map) => {
      const next = new Map(map);
      if (done) next.set(roleIdentifier, { given: giving, pending: false });
      else next.delete(roleIdentifier);
      return next;
    });
  };
  return (
    <fieldset className={styles.roles}>
      <legend className={styles.legend}>{say(text.rolesGiven, locale)}</legend>
      {shown.length === 0 ? (
        <p className={styles.empty}>{say(text.noRoles, locale)}</p>
      ) : (
        <div className={styles.choices}>
          {shown.map(({ identifier }) => {
            const change = changes.get(identifier);
            return (
              <span key={identifier} className={styles.choice}>
                <Checkbox
                  label={identifierWord(words, identifier, application.identifier)}
                  checked={change?.given ?? given.includes(identifier)}
                  disabled={change?.pending}
                  onChange={(event) => void toggle(identifier, event.target.checked)}
                />
                {change?.pending && <PendingMark label={say(ACCOUNT_WORDS.common.saving, locale)} />}
              </span>
            );
          })}
        </div>
      )}
    </fieldset>
  );
}

/**
 * The Punishments an Application defines, each in its own card in the Application's words, with the Roles it gives
 * while issued (checkboxes): what a Punishment does is those Roles' Prohibitions. Adding and deleting a Punishment
 * show at once, with a loader, and go back if refused; deleting one deletes the Punishments issued of it.
 *
 * @example
 * <ApplicationPunishmentList locale="en" application={{ id, identifier }} words={words} punishments={punishments} roles={roles} {...punishmentActions} />
 */
export function ApplicationPunishmentList({
  punishments,
  createPunishment,
  deletePunishment,
  more,
  ...part
}: ApplicationPunishmentListProperties) {
  const { locale, application, words } = part;
  const list = useOptimisticList(punishments, (punishment) => punishment.identifier);
  const run = useScreenAction(locale);
  const listAdd = useListAdd(locale);
  const text = ACCOUNT_WORDS.applications;
  const common = ACCOUNT_WORDS.common;
  const applicationId = application.id;
  return (
    <IdentifierList
      locale={locale}
      more={more}
      addWay={{ action: "punishment", way: "create" }}
      deleteWay={{ action: "punishment", way: "delete" }}
      title={say(text.punishments, locale)}
      description={say(text.punishmentsText, locale)}
      addLabel={say(text.addPunishment, locale)}
      fieldLabel={say(text.identifier, locale)}
      fieldTip={say(text.identifierTip, locale)}
      validate={(value) =>
        isDefinedIdentifier(value) ? null : explainRefusal({ reason: "defined-identifier-invalid" }, locale)
      }
      emptyLabel={say(text.noPunishmentDefinitions, locale)}
      items={list.items.map(({ item, pending }) => {
        const name = punishmentWord(words, item.identifier, locale, application.identifier);
        return {
          id: item.identifier,
          name,
          detail: name === item.identifier ? undefined : item.identifier,
          pending,
          children: !pending && (
            <PunishmentRoles {...part} punishmentIdentifier={item.identifier} given={item.roleIdentifiers} />
          ),
        };
      })}
      onAdd={(identifier) =>
        // One already listed still goes to the server, which refuses it (on the field and as a notification).
        listAdd(
          (send) => list.add({ id: identifier, identifier, roleIdentifiers: [] }, send),
          () => createPunishment({ applicationId, identifier }),
          common.added,
        )
      }
      onDelete={(identifier) =>
        void list.remove(identifier, () => run(() => deletePunishment({ applicationId, identifier }), common.deleted))
      }
    />
  );
}
