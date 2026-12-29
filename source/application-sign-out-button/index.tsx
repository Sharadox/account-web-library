"use client";
import { useFormStatus } from "react-dom";
import { Button } from "@sharadox/interface-web-library/button";

/**
 * Sign Out inside an application's notice cards (`ApplicationClosed`, `ApplicationBanned`): the submit button of the
 * site's sign-out form, with a spinner on it while the form is sent.
 *
 * @example
 * <form action={signOut}><ApplicationSignOutButton label="Sign Out" /></form>
 */
export function ApplicationSignOutButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" look="secondary" icon="sign-out" pending={pending}>
      {label}
    </Button>
  );
}
