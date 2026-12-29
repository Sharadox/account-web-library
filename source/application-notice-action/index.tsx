"use client";
import { Button } from "@sharadox/interface-web-library/button";
import { ButtonGroup } from "@sharadox/interface-web-library/button-group";
import { ApplicationSignOutButton } from "@sharadox/account-web-library/application-sign-out-button";
import type { ApplicationNoticeActionProperties } from "@sharadox/account-web-library/application-notice-action/type";

/**
 * The buttons of an application's notices (`ApplicationClosed`, `ApplicationBanned` and their pages): a link to the
 * account site (Account Settings, Punishments) and Sign Out, when the site gives its server action.
 *
 * @example
 * <ApplicationNoticeAction href="https://account.sharadox.com/en" label="Account Settings" signOutLabel="Sign Out" />
 */
export function ApplicationNoticeAction({ href, label, signOut, signOutLabel }: ApplicationNoticeActionProperties) {
  return (
    <ButtonGroup wrap>
      <Button href={href} icon="settings" arrow={false}>
        {label}
      </Button>
      {signOut && (
        <form action={signOut}>
          <ApplicationSignOutButton label={signOutLabel} />
        </form>
      )}
    </ButtonGroup>
  );
}
