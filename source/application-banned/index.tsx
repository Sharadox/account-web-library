"use client";
import { Button } from "@sharadox/interface-web-library/button";
import { ButtonGroup } from "@sharadox/interface-web-library/button-group";
import { Card } from "@sharadox/interface-web-library/card";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { ApplicationSignOutButton } from "@sharadox/account-web-library/application-sign-out-button";
import type { ApplicationBannedProperties } from "@sharadox/account-web-library/application-banned/type";

/**
 * The banned page of an application, for a signed-in account its Ban Role holds (`readApplicationBan`): a card saying
 * the account is banned, so the application is closed to it, and that its Punishments area says why and lets it appeal
 * or download its data, with Punishments (on the account site) and Sign Out (when the site gives its server action).
 * The Application's ways refuse that account anyway (`may`: `prohibition`, 403); this only tells the person why.
 *
 * @example
 * if (await readApplicationBan(database, { access, applicationIdentifier, rolePrefix: "platform" }))
 *   return <ApplicationBanned locale="en" punishmentsHref="https://account.luispiresdecor.com/en/punishments" />;
 */
export function ApplicationBanned({ locale, punishmentsHref, signOut }: ApplicationBannedProperties) {
  const words = ACCOUNT_WORDS.applicationBanned;
  return (
    <Card title={say(words.title, locale)} description={say(words.description, locale)}>
      <ButtonGroup wrap>
        <Button href={punishmentsHref} icon="settings" arrow={false}>
          {say(words.punishments, locale)}
        </Button>
        {signOut && (
          <form action={signOut}>
            <ApplicationSignOutButton label={say(words.signOut, locale)} />
          </form>
        )}
      </ButtonGroup>
    </Card>
  );
}
