"use client";
import { Suspense, use } from "react";
import { Card } from "@sharadox/interface-web-library/card";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { INDEX_ROLE } from "@sharadox/account-web-library/role-identifier";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import styles from "./index.module.scss";
import type { RoleListProperties } from "@sharadox/account-web-library/role-list/type";
import { usePagedList } from "@sharadox/account-web-library/paged-list";

/** A card of skeletons, said once to be loading. */
const skeleton = (locale: RoleListProperties["locale"]) => (
  <Card>
    <div className={styles.role}>
      <SkeletonValue width="14ch" label={say(ACCOUNT_WORDS.common.loading, locale)} />
      <SkeletonValue width="10ch" />
    </div>
  </Card>
);

/** The list once the Roles are there: one card each (never the Index one), or a line saying there are none. */
function LoadedRoles({ locale, roles, words, readAccountRolePage }: RoleListProperties) {
  const pages = usePagedList(
    use(roles),
    readAccountRolePage,
    ({ applicationIdentifier, roleIdentifier }) => `${applicationIdentifier}.${roleIdentifier}`,
  );
  const shown = pages.items!.filter(({ roleIdentifier }) => roleIdentifier !== INDEX_ROLE);
  if (shown.length === 0 && !pages.sentinel && !pages.loading)
    return (
      <Card>
        <p className={styles.empty}>{say(ACCOUNT_WORDS.profile.noRoles, locale)}</p>
      </Card>
    );
  return (
    <ul className={styles.list}>
      {shown.map(({ applicationIdentifier, roleIdentifier }) => (
        <li key={`${applicationIdentifier}.${roleIdentifier}`}>
          <Card>
            <div className={styles.role}>
              <strong>{identifierWord(words, roleIdentifier, applicationIdentifier)}</strong>
              <span>{identifierWord(words, applicationIdentifier)}</span>
            </div>
          </Card>
        </li>
      ))}
      {pages.loading && <li>{skeleton(locale)}</li>}
      {pages.sentinel}
    </ul>
  );
}

/**
 * The Roles given to the account by hand, one card each with its Application, worded by the Application's own
 * internationalization; never the Index Role (every account has it). A card of skeletons while they are on
 * their way, and at the list's end while the next page is.
 *
 * @example
 * <RoleList locale="en" roles={readRoles()} words={words} />
 */
export function RoleList(properties: RoleListProperties) {
  return (
    <Suspense fallback={skeleton(properties.locale)}>
      <LoadedRoles {...properties} />
    </Suspense>
  );
}
