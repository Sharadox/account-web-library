"use client";
import { useState } from "react";
import { Select } from "@sharadox/interface-web-library/select";
import { TextField } from "@sharadox/interface-web-library/text-field";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { isKey } from "@sharadox/account-web-library/key-check";
import { KeyList } from "@sharadox/account-web-library/key-list";
import { keyWord } from "@sharadox/account-web-library/key-words";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";
import { describePenalty } from "@sharadox/account-web-library/penalty-description";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import type { ApplicationRuleListProperties } from "@sharadox/account-web-library/application-rule-list/type";

type PenaltyChoice = "none" | "duration" | "permanent";

/**
 * An Application's public Rules, each in the Application's words with its Penalty; a new Rule takes a key and its
 * Penalty (no Ban, a Ban for some days, or a permanent Ban). Add and Delete show at once, with a loader, and go back
 * if refused.
 *
 * @example
 * <ApplicationRuleList locale="en" application={{ id, key }} words={words} rules={rules} defineRule={…} deleteRule={…} />
 */
export function ApplicationRuleList({
  locale,
  application,
  words,
  rules,
  defineRule,
  deleteRule,
}: ApplicationRuleListProperties) {
  const list = useOptimisticList(rules, (rule) => rule.key);
  const [penalty, setPenalty] = useState<PenaltyChoice>("none");
  const run = useScreenAction(locale);
  const text = ACCOUNT_WORDS.applications;
  const common = ACCOUNT_WORDS.common;
  const applicationId = application.id;
  return (
    <KeyList
      locale={locale}
      title={say(text.rules, locale)}
      addLabel={say(text.addRule, locale)}
      fieldLabel={say(text.key, locale)}
      fieldTip={say(text.keyTip, locale)}
      validate={(value) => (isKey(value) ? null : explainRefusal({ reason: "key-invalid" }, locale))}
      extraFields={
        <>
          <Select
            label={say(text.penalty, locale)}
            value={penalty}
            onChange={(value) => setPenalty(value as PenaltyChoice)}
            options={[
              { value: "none", label: say(text.noBan, locale) },
              { value: "duration", label: say(text.banFor, locale) },
              { value: "permanent", label: say(text.permanentBan, locale) },
            ]}
          />
          {penalty === "duration" && (
            <TextField label={say(text.days, locale)} name="days" type="number" min={1} step={1} defaultValue={7} />
          )}
        </>
      }
      emptyLabel={say(text.noRules, locale)}
      items={list.items.map(({ item, pending }) => ({
        id: item.key,
        name: keyWord(words, item.key, application.key),
        detail: `${item.key} · ${describePenalty(item.ban, locale)}`,
        pending,
      }))}
      onAdd={(key, form) => {
        const days = Math.max(1, Math.floor(Number(form.get("days")) || 1));
        const banSeconds = penalty === "none" ? undefined : penalty === "permanent" ? null : days * 86_400;
        setPenalty("none");
        void list.add({ id: key, key, ban: banSeconds === undefined ? null : { seconds: banSeconds } }, () =>
          run(
            () => defineRule(banSeconds === undefined ? { applicationId, key } : { applicationId, key, banSeconds }),
            common.added,
          ),
        );
      }}
      onDelete={(key) => void list.remove(key, () => run(() => deleteRule({ applicationId, key }), common.deleted))}
    />
  );
}
