"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { explainRefusal } from "@sharadox/account-web-library/account-words";
import type {
  ActionWay,
  WayRefusal,
  WayRefusalProviderProperties,
} from "@sharadox/account-web-library/way-refusal/type";

/** The refusals by `<action>:<way>`: undefined while loading, null when not known. */
type Refusals = ReadonlyMap<string, string> | null | undefined;

/** No provider: nothing is known, so nothing is disabled. */
const RefusalContext = createContext<Refusals>(null);

/**
 * The reasons that disable a control: a Role prohibits it, nothing permits it, the Application has no such way, or it
 * isn't open yet to the account.
 */
const DISABLING = new Set(["prohibition", "authorization", "action", "closed"]);

/**
 * Gives the controls below it what the account in use may not do, so each disables itself up front with the reason
 * (`useWayRefusal`, `WayButton`, `WayGate`): only a Role's Prohibition, a missing Permission, a missing way or an Application not open yet
 * to the account disable one; a way that asks for a recent Authentication stays enabled (pressing it asks for one). While the answers are on
 * their way, every control with a way is disabled. The server still refuses every operation the account may not do;
 * this is a courtesy.
 *
 * @example
 * <WayRefusalProvider locale="en" answers={wayAnswerData()}>{children}</WayRefusalProvider>
 */
export function WayRefusalProvider({ locale, answers, children }: WayRefusalProviderProperties) {
  const [refusals, setRefusals] = useState<Refusals>(undefined);
  useEffect(() => {
    let current = true;
    void answers.then((list) => {
      if (!current) return;
      setRefusals(
        list &&
          new Map(
            list.flatMap((answer) =>
              !answer.allowed && DISABLING.has(answer.reason)
                ? [[`${answer.actionIdentifier}:${answer.way}`, explainRefusal(answer, locale)] as const]
                : [],
            ),
          ),
      );
    });
    return () => {
      current = false;
    };
  }, [answers, locale]);
  return <RefusalContext value={refusals}>{children}</RefusalContext>;
}

/**
 * Whether a control doing `way` is disabled, and why: disabled with the refusal's words when the account may not do
 * it, disabled without words while that is still on its way, enabled otherwise (no way, no provider, or allowed).
 *
 * @example
 * const { disabled, refusal } = useWayRefusal({ action: "avatar", way: "delete" });
 */
export function useWayRefusal(way?: ActionWay): WayRefusal {
  const refusals = useContext(RefusalContext);
  if (!way || refusals === null) return { disabled: false };
  if (refusals === undefined) return { disabled: true };
  const refusal = refusals.get(`${way.action}:${way.way}`);
  return refusal ? { disabled: true, refusal } : { disabled: false };
}
