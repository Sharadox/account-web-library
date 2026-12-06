"use client";
import { useCallback } from "react";
import { useToast } from "@sharadox/interface-web-library/toast";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import type { AccountLocale, Words } from "@sharadox/account-web-library/account-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

/**
 * Runs a screen's server action and shows its result as a toast: `done`'s words (or "Done.") once done, the refusal's reason
 * otherwise, an apology if it failed. True when it was done, so the screen keeps its instant change, or takes it back.
 *
 * @example
 * const run = useScreenAction(locale);
 * if (!(await run(() => removeEmail(contactId), ACCOUNT_WORDS.common.removed))) restore();
 */
export function useScreenAction(locale: AccountLocale) {
  const { notify } = useToast();
  return useCallback(
    async (action: () => Promise<ScreenAnswer>, done: Words = ACCOUNT_WORDS.common.done): Promise<boolean> => {
      let answer: ScreenAnswer;
      try {
        answer = await action();
      } catch {
        notify(say(ACCOUNT_WORDS.error.generic, locale), "error");
        return false;
      }
      if (answer) {
        notify(explainRefusal(answer, locale), "error");
        return false;
      }
      notify(say(done, locale), "success");
      return true;
    },
    [locale, notify],
  );
}
