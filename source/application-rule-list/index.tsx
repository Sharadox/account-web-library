"use client";
import type { RulePunishment } from "@sharadox/account-web-library/rule/type";
import { Fragment, useState } from "react";
import { Select } from "@sharadox/interface-web-library/select";
import { TextField } from "@sharadox/interface-web-library/text-field";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { isDefinedIdentifier } from "@sharadox/account-web-library/defined-identifier-check";
import { IdentifierList } from "@sharadox/account-web-library/identifier-list";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";
import { describePunishments, punishmentWord } from "@sharadox/account-web-library/punishment-description";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import type { ApplicationRuleListProperties } from "@sharadox/account-web-library/application-rule-list/type";

type PunishmentChoice = "none" | "duration" | "permanent";

/**
 * An Application's public Rules, each in the Application's words with the Punishments it carries; a new Rule takes an
 * identifier and, for each of the Application's Punishments, whether it carries it (not at all, for some days, or
 * permanently). Add and Delete show at once, with a loader, and go back if refused.
 *
 * @example
 * <ApplicationRuleList locale="en" application={{ id, identifier }} words={words} rules={rules} punishments={punishments} defineRule={…} deleteRule={…} />
 */
export function ApplicationRuleList({
  locale,
  application,
  words,
  rules,
  punishments,
  defineRule,
  deleteRule,
  more,
}: ApplicationRuleListProperties) {
  const list = useOptimisticList(rules, (rule) => rule.identifier);
  const [choices, setChoices] = useState<ReadonlyMap<string, PunishmentChoice>>(new Map());
  const name = (identifier: string) => punishmentWord(words, identifier, locale, application.identifier);
  const run = useScreenAction(locale);
  const text = ACCOUNT_WORDS.applications;
  const common = ACCOUNT_WORDS.common;
  const applicationId = application.id;
  return (
    <IdentifierList
      locale={locale}
      more={more}
      addWay={{ action: "rule", way: "write" }}
      deleteWay={{ action: "rule", way: "delete" }}
      title={say(text.rules, locale)}
      addLabel={say(text.addRule, locale)}
      fieldLabel={say(text.identifier, locale)}
      fieldTip={say(text.identifierTip, locale)}
      validate={(value) =>
        isDefinedIdentifier(value) ? null : explainRefusal({ reason: "defined-identifier-invalid" }, locale)
      }
      extraFields={punishments.map(({ identifier }) => (
        <Fragment key={identifier}>
          <Select
            label={name(identifier)}
            value={choices.get(identifier) ?? "none"}
            onChange={(value) => setChoices((map) => new Map(map).set(identifier, value as PunishmentChoice))}
            options={[
              { value: "none", label: say(text.noPunishment, locale) },
              { value: "duration", label: say(text.lasting, locale) },
              { value: "permanent", label: say(text.permanentPunishment, locale) },
            ]}
          />
          {choices.get(identifier) === "duration" && (
            <TextField
              label={`${name(identifier)} · ${say(text.days, locale)}`}
              name={`days-${identifier}`}
              type="number"
              min={1}
              step={1}
              defaultValue={7}
            />
          )}
        </Fragment>
      ))}
      emptyLabel={say(text.noRules, locale)}
      items={list.items.map(({ item, pending }) => ({
        id: item.identifier,
        name: identifierWord(words, item.identifier, application.identifier),
        detail: `${item.identifier} · ${describePunishments(item.punishments, locale, (identifier) => name(identifier))}`,
        pending,
      }))}
      onAdd={(identifier, form) => {
        const carried: RulePunishment[] = [...choices]
          .filter(([, choice]) => choice !== "none")
          .map(([punishment, choice]) => ({
            identifier: punishment,
            seconds:
              choice === "permanent"
                ? null
                : Math.max(1, Math.floor(Number(form.get(`days-${punishment}`)) || 1)) * 86_400,
          }));
        setChoices(new Map());
        void list.add({ id: identifier, identifier, punishments: carried }, () =>
          run(() => defineRule({ applicationId, identifier, punishments: carried }), common.added),
        );
      }}
      onDelete={(identifier) =>
        void list.remove(identifier, () => run(() => deleteRule({ applicationId, identifier }), common.deleted))
      }
    />
  );
}
