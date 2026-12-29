"use client";
import { Card } from "@sharadox/interface-web-library/card";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { ApplicationNoticeAction } from "@sharadox/account-web-library/application-notice-action";
import { ApplicationNoticePage } from "@sharadox/account-web-library/application-notice-page";
import type { ApplicationBannedProperties } from "@sharadox/account-web-library/application-banned/type";

/**
 * The whole banned page of an application, for a page the application draws instead of its own
 * (`readApplicationBan`): Your Account Is Banned as the page's main heading, why under it, then a card with what the
 * person can do (Punishments, and Sign Out when the site gives its server action), in a centered column under the
 * site's bar. `ApplicationBanned` is the same notice as a card alone, inside a page of the site's.
 *
 * @example
 * if (await readApplicationBan(database, { access, applicationIdentifier, rolePrefix: "platform" }))
 *   return <ApplicationBannedPage locale="en" punishmentsHref="https://account.luispiresdecor.com/en/punishments" />;
 */
export function ApplicationBannedPage({ locale, punishmentsHref, signOut }: ApplicationBannedProperties) {
  const words = ACCOUNT_WORDS.applicationBanned;
  return (
    <ApplicationNoticePage title={say(words.title, locale)} description={say(words.description, locale)}>
      <Card
        title={say(ACCOUNT_WORDS.applicationNotice.actionTitle, locale)}
        description={say(words.actionDescription, locale)}
      >
        <ApplicationNoticeAction
          href={punishmentsHref}
          label={say(words.punishments, locale)}
          signOut={signOut}
          signOutLabel={say(words.signOut, locale)}
        />
      </Card>
    </ApplicationNoticePage>
  );
}
