"use client";
import type { RulePunishment } from "@sharadox/account-web-library/rule/type";
import { useState } from "react";
import { Select } from "@sharadox/interface-web-library/select";
import { TextField } from "@sharadox/interface-web-library/text-field";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { isDefinedIdentifier } from "@sharadox/account-web-library/defined-identifier-check";
import { IdentifierList } from "@sharadox/account-web-library/identifier-list";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";
import { describePunishments } from "@sharadox/account-web-library/punishment-description";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import type { ApplicationRuleListProperties } from "@sharadox/account-web-library/application-rule-list/type";

type PunishmentChoice = "none" | "duration" | "permanent";

/**
 * An Application's public Rules, each in the Application's words with its Punishment; a new Rule takes a identifier and its
 * Punishment (no Ban, a Ban for some days, or a permanent Ban). Add and Delete show at once, with a loader, and go back
 * if refused.
 *
 * @example
 * <ApplicationRuleList locale="en" application={{ id, identifier }} words={words} rules={rules} defineRule={…} deleteRule={…} />
 */
export function ApplicationRuleList({
  locale,
  application,
  words,
  rules,
  defineRule,
  deleteRule,
}: ApplicationRuleListProperties) {
  const list = useOptimisticList(rules, (rule) => rule.identifier);
  const [punishment, setPunishment] = useState<PunishmentChoice>("none");
  const run = useScreenAction(locale);
  const text = ACCOUNT_WORDS.applications;
  const common = ACCOUNT_WORDS.common;
  const applicationId = application.id;
  return (
    <IdentifierList
      locale={locale}
      title={say(text.rules, locale)}
      addLabel={say(text.addRule, locale)}
      fieldLabel={say(text.identifier, locale)}
      fieldTip={say(text.identifierTip, locale)}
      validate={(value) =>
        isDefinedIdentifier(value) ? null : explainRefusal({ reason: "defined-identifier-invalid" }, locale)
      }
      extraFields={
        <>
          <Select
            label={say(text.punishment, locale)}
            value={punishment}
            onChange={(value) => setPunishment(value as PunishmentChoice)}
            options={[
              { value: "none", label: say(text.noPunishment, locale) },
              { value: "duration", label: say(text.banFor, locale) },
              { value: "permanent", label: say(text.permanentBan, locale) },
            ]}
          />
          {punishment === "duration" && (
            <TextField label={say(text.days, locale)} name="days" type="number" min={1} step={1} defaultValue={7} />
          )}
        </>
      }
      emptyLabel={say(text.noRules, locale)}
      items={list.items.map(({ item, pending }) => ({
        id: item.identifier,
        name: identifierWord(words, item.identifier, application.identifier),
        detail: `${item.identifier} · ${describePunishments(item.punishments, locale)}`,
        pending,
      }))}
      onAdd={(identifier, form) => {
        const days = Math.max(1, Math.floor(Number(form.get("days")) || 1));
        const punishments: RulePunishment[] =
          punishment === "none" ? [] : [{ type: "ban", seconds: punishment === "permanent" ? null : days * 86_400 }];
        setPunishment("none");
        void list.add({ id: identifier, identifier, punishments }, () =>
          run(() => defineRule({ applicationId, identifier, punishments }), common.added),
        );
      }}
      onDelete={(identifier) =>
        void list.remove(identifier, () => run(() => deleteRule({ applicationId, identifier }), common.deleted))
      }
    />
  );
}
