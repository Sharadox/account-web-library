"use client";
import { useCallback } from "react";
import { explainRefusal } from "@sharadox/account-web-library/account-words";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import type { AccountLocale, Words } from "@sharadox/account-web-library/account-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

/**
 * Adds to a list through its server action (`useScreenAction`: a notification either way) and answers what the
 * list's form shows on its field: null once done (or failed without an answer), else the refusal's words, so
 * `IdentifierList`'s form opens again as typed with them. `add` shows the item at once (`useOptimisticList`'s add)
 * and calls `send`, which runs `action`.
 *
 * @example
 * const listAdd = useListAdd(locale);
 * onAdd={(identifier) => listAdd((send) => list.add(role, send), () => createRole({ applicationId, identifier }), ACCOUNT_WORDS.common.added)}
 */
export function useListAdd(locale: AccountLocale) {
  const run = useScreenAction(locale);
  return useCallback(
    async (
      add: (send: () => Promise<boolean>) => Promise<boolean>,
      action: () => Promise<ScreenAnswer>,
      done: Words,
    ): Promise<string | null> => {
      let answer: ScreenAnswer = null;
      await add(() => run(async () => (answer = await action()), done));
      return answer && explainRefusal(answer, locale);
    },
    [run, locale],
  );
}
