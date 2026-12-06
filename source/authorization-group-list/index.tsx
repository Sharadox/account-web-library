"use client";
import { Suspense, use } from "react";
import { Card } from "@sharadox/interface-web-library/card";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { INDEX_AUTHORIZATION_GROUP } from "@sharadox/account-web-library/authorization-group";
import { keyWord } from "@sharadox/account-web-library/key-words";
import styles from "./index.module.scss";
import type { AuthorizationGroupListProperties } from "@sharadox/account-web-library/authorization-group-list/type";

/** The list once the groups are there: one card each (never the Index one), or a line saying there are none. */
function LoadedGroups({ locale, groups, words }: AuthorizationGroupListProperties) {
  const shown = use(groups).filter(({ groupKey }) => groupKey !== INDEX_AUTHORIZATION_GROUP);
  if (shown.length === 0)
    return (
      <Card>
        <p className={styles.empty}>{say(ACCOUNT_WORDS.profile.noGroups, locale)}</p>
      </Card>
    );
  return (
    <ul className={styles.list}>
      {shown.map(({ applicationKey, groupKey }) => (
        <li key={`${applicationKey}.${groupKey}`}>
          <Card>
            <div className={styles.group}>
              <strong>{keyWord(words, groupKey, applicationKey)}</strong>
              <span>{keyWord(words, applicationKey)}</span>
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}

/**
 * The Authorization Groups the account is in, one card each with its Application, worded by the Application's own
 * internationalization; never the Index Authorization Group (everyone is in it). A card of skeletons while they are on
 * their way.
 *
 * @example
 * <AuthorizationGroupList locale="en" groups={readGroups()} words={words} />
 */
export function AuthorizationGroupList(properties: AuthorizationGroupListProperties) {
  return (
    <Suspense
      fallback={
        <Card>
          <div className={styles.group}>
            <SkeletonValue width="14ch" label={say(ACCOUNT_WORDS.common.loading, properties.locale)} />
            <SkeletonValue width="10ch" />
          </div>
        </Card>
      }
    >
      <LoadedGroups {...properties} />
    </Suspense>
  );
}
