"use client";
import { useFormStatus } from "react-dom";
import { Button } from "@sharadox/interface-web-library/button";
import { ButtonGroup } from "@sharadox/interface-web-library/button-group";
import { Card } from "@sharadox/interface-web-library/card";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { ApplicationClosedProperties } from "@sharadox/account-web-library/application-closed/type";

/** Sign Out, with a spinner on it while its form is sent. */
function SignOutButton({ locale }: { locale: AccountLocale }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" look="secondary" icon="sign-out" pending={pending}>
      {say(ACCOUNT_WORDS.applicationClosed.signOut, locale)}
    </Button>
  );
}

/**
 * The "Not Open Yet" page of an Application declared closed (`SubApplicationSetUp.closed`), for a signed-in account it
 * doesn't let in (`readApplicationEntry` answers `closed`): a card saying the application isn't open to everyone yet
 * and that only its owner and those the owner lets in can use it, with Account Settings (on the account site) and Sign
 * Out (when the site gives its server action). Every API of the Application refuses that account anyway (`may`:
 * `closed`, 403); this only tells the person why.
 *
 * @example
 * if ((await readApplicationEntry(database, { access, applicationIdentifier })) === "closed")
 *   return <ApplicationClosed locale="en" accountSettingsHref="https://account.sharadox.com/en" signOut={signOut} />;
 */
export function ApplicationClosed({ locale, accountSettingsHref, signOut }: ApplicationClosedProperties) {
  const words = ACCOUNT_WORDS.applicationClosed;
  return (
    <Card title={say(words.title, locale)} description={say(words.description, locale)}>
      <ButtonGroup wrap>
        <Button href={accountSettingsHref} icon="settings" arrow={false}>
          {say(words.accountSettings, locale)}
        </Button>
        {signOut && (
          <form action={signOut}>
            <SignOutButton locale={locale} />
          </form>
        )}
      </ButtonGroup>
    </Card>
  );
}
