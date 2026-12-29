"use client";
import { Card } from "@sharadox/interface-web-library/card";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { ApplicationNoticeAction } from "@sharadox/account-web-library/application-notice-action";
import { ApplicationNoticePage } from "@sharadox/account-web-library/application-notice-page";
import type { ApplicationClosedProperties } from "@sharadox/account-web-library/application-closed/type";

/**
 * The whole "Not Open Yet" page of an Application declared closed, for a page the application draws instead of its
 * own (`readApplicationEntry` answers `closed`): Not Open Yet as the page's main heading, why under it, then a card
 * with what the person can do (Account Settings, and Sign Out when the site gives its server action), in a centered
 * column under the site's bar. `ApplicationClosed` is the same notice as a card alone, inside a page of the site's.
 *
 * @example
 * if ((await readApplicationEntry(database, { access, applicationIdentifier })) === "closed")
 *   return <ApplicationClosedPage locale="en" accountSettingsHref="https://account.sharadox.com/en" />;
 */
export function ApplicationClosedPage({ locale, accountSettingsHref, signOut }: ApplicationClosedProperties) {
  const words = ACCOUNT_WORDS.applicationClosed;
  return (
    <ApplicationNoticePage title={say(words.title, locale)} description={say(words.description, locale)}>
      <Card
        title={say(ACCOUNT_WORDS.applicationNotice.actionTitle, locale)}
        description={say(words.actionDescription, locale)}
      >
        <ApplicationNoticeAction
          href={accountSettingsHref}
          label={say(words.accountSettings, locale)}
          signOut={signOut}
          signOutLabel={say(words.signOut, locale)}
        />
      </Card>
    </ApplicationNoticePage>
  );
}
