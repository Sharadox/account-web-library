"use client";
import { useCallback, useMemo } from "react";
import { useScreenAction as useInterfaceScreenAction } from "@sharadox/interface-web-library/screen-action";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import type { AccountLocale, Words } from "@sharadox/account-web-library/account-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

/**
 * Runs a screen's server action and shows its result as a toast: `done`'s words (or "Done.") once done, the refusal's reason
 * otherwise, an apology if it failed. True when it was done, so the screen keeps its instant change, or takes it back.
 * The account system's words over interface-web-library's `useScreenAction`.
 *
 * @example
 * const run = useScreenAction(locale);
 * if (!(await run(() => removeEmail(contactId), ACCOUNT_WORDS.common.removed))) restore();
 */
export function useScreenAction(locale: AccountLocale) {
  const run = useInterfaceScreenAction(
    useMemo(
      () => ({
        done: say(ACCOUNT_WORDS.common.done, locale),
        failed: say(ACCOUNT_WORDS.error.generic, locale),
        explain: (refusal: { reason: string; retryAfterSeconds?: number }) => explainRefusal(refusal, locale),
      }),
      [locale],
    ),
  );
  return useCallback(
    (action: () => Promise<ScreenAnswer>, done: Words = ACCOUNT_WORDS.common.done): Promise<boolean> =>
      run(action, say(done, locale)),
    [run, locale],
  );
}
