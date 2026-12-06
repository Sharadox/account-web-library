"use client";
import { Suspense, use } from "react";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { keyWord } from "@sharadox/account-web-library/key-words";
import { describePenalty } from "@sharadox/account-web-library/penalty-description";
import styles from "./index.module.scss";
import type { RuleListProperties } from "@sharadox/account-web-library/rule-list/type";

/** The Rules once they are there. */
function LoadedRules({ locale, applicationKey, rules, words }: RuleListProperties) {
  const list = use(rules);
  if (list.length === 0) return <p className={styles.empty}>{say(ACCOUNT_WORDS.rules.empty, locale)}</p>;
  return (
    <ul className={styles.list}>
      {list.map((rule) => (
        <li key={rule.id} className={styles.rule}>
          <span className={styles.name}>{keyWord(words, rule.key, applicationKey)}</span>
          <span className={styles.penalty}>{describePenalty(rule.ban, locale)}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * An Application's public Rules page: each Rule in the Application's own words, with its Penalty (no Ban, a Ban of
 * days or hours, or a permanent Ban). The heading shows at once; while the Rules are on their way, each row's values
 * show as skeletons.
 *
 * @example
 * <RuleList locale="en" applicationKey="luis-pires-decor" rules={listRules(…)} words={ruleWords} />
 */
export function RuleList(properties: RuleListProperties) {
  const { locale } = properties;
  return (
    <section className={styles.rules} aria-labelledby="rule-list-title">
      <h2 id="rule-list-title" className={styles.title}>
        {say(ACCOUNT_WORDS.rules.title, locale)}
      </h2>
      <Suspense
        fallback={
          <ul className={styles.list} aria-busy="true">
            {[0, 1, 2].map((row) => (
              <li key={row} className={styles.rule}>
                <SkeletonValue
                  width="18ch"
                  {...(row === 0 ? { label: say(ACCOUNT_WORDS.common.loading, locale) } : {})}
                />
                <SkeletonValue width="12ch" />
              </li>
            ))}
          </ul>
        }
      >
        <LoadedRules {...properties} />
      </Suspense>
    </section>
  );
}
