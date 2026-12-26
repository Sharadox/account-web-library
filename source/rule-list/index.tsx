"use client";
import { Suspense, use } from "react";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { describePunishments, punishmentWord } from "@sharadox/account-web-library/punishment-description";
import styles from "./index.module.scss";
import type { RuleListProperties } from "@sharadox/account-web-library/rule-list/type";
import { usePagedList } from "@sharadox/account-web-library/paged-list";

/** A row of skeletons (the first said to be loading). */
const skeletonRow = (locale: RuleListProperties["locale"], row: number) => (
  <li key={`skeleton-${row}`} className={styles.rule}>
    <SkeletonValue width="18ch" {...(row === 0 ? { label: say(ACCOUNT_WORDS.common.loading, locale) } : {})} />
    <SkeletonValue width="12ch" />
  </li>
);

/** The Rules once they are there, a page at a time. */
function LoadedRules({ locale, applicationIdentifier, rules, words, readRulePage }: RuleListProperties) {
  const pages = usePagedList(use(rules), readRulePage, ({ id }) => id);
  const list = pages.items!;
  if (list.length === 0) return <p className={styles.empty}>{say(ACCOUNT_WORDS.rules.empty, locale)}</p>;
  return (
    <ul className={styles.list}>
      {list.map((rule) => (
        <li key={rule.id} className={styles.rule}>
          <span className={styles.name}>{identifierWord(words, rule.identifier, applicationIdentifier)}</span>
          <span className={styles.punishment}>
            {describePunishments(rule.punishments, locale, (identifier) =>
              punishmentWord(words, identifier, locale, applicationIdentifier),
            )}
          </span>
        </li>
      ))}
      {pages.loading && skeletonRow(locale, 0)}
      {pages.sentinel}
    </ul>
  );
}

/**
 * An Application's public Rules page: each Rule in the Application's own words, with the Punishments it carries (each
 * for some days or hours, or permanent), in the Application's words. The heading shows at once; while the Rules are on their way, each row's values
 * show as skeletons.
 *
 * @example
 * <RuleList locale="en" applicationIdentifier="luis-pires-decor" rules={listRules(…)} words={ruleWords} />
 */
export function RuleList(properties: RuleListProperties) {
  const { locale } = properties;
  return (
    <section className={styles.rules} aria-labelledby="rule-list-title">
      <h2 id="rule-list-title" className={styles.title}>
        {say(ACCOUNT_WORDS.rules.title, locale)}
      </h2>
      <p className={styles.text}>{say(ACCOUNT_WORDS.rules.text, locale)}</p>
      <Suspense
        fallback={
          <ul className={styles.list} aria-busy="true">
            {[0, 1, 2].map((row) => skeletonRow(locale, row))}
          </ul>
        }
      >
        <LoadedRules {...properties} />
      </Suspense>
    </section>
  );
}
