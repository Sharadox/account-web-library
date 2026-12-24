"use client";
import { Suspense, use, useEffect, useState } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { CopyButton } from "@sharadox/interface-web-library/copy-button";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { TextField } from "@sharadox/interface-web-library/text-field";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { EditablePanel } from "@sharadox/account-web-library/editable-field";
import { IDENTIFIER_MAXIMUM_LENGTH } from "@sharadox/account-web-library/identifier";
import type { IdentifierCardProperties } from "@sharadox/account-web-library/identifier-card/type";

/** How long typing must pause before the Identifier is checked. */
const CHECK_DELAY_MILLISECONDS = 300;

type Shown = Omit<IdentifierCardProperties, "identifier"> & { identifier?: string };

/** The field while editing, checking what is typed once typing pauses (not the account's own, nor nothing). */
function IdentifierField({
  locale,
  current,
  start,
  identifierAvailability,
  refusal,
}: Pick<IdentifierCardProperties, "locale" | "identifierAvailability"> & {
  current: string;
  start: string;
  /** The server's refusal of the last Save, shown on the field until the Identifier is changed. */
  refusal: string | null;
}) {
  const [value, setValue] = useState(start);
  const [check, setCheck] = useState<{ value: string; answer: string; available: boolean } | null>(null);
  // The refusal last given, and whether the Identifier was changed since: it was about what was saved, not what is typed.
  const [refused, setRefused] = useState(refusal);
  const [changed, setChanged] = useState(false);
  if (refused !== refusal) {
    setRefused(refusal);
    setChanged(false);
  }
  const typed = value.trim();
  useEffect(() => {
    if (!typed || typed === current) return;
    let live = true;
    const timer = setTimeout(async () => {
      const answer = await identifierAvailability(typed);
      if (!live) return;
      setCheck({
        value: typed,
        available: answer.available,
        answer: answer.available
          ? say(ACCOUNT_WORDS.profile.available, locale)
          : explainRefusal({ reason: answer.reason }, locale),
      });
    }, CHECK_DELAY_MILLISECONDS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [typed, current, identifierAvailability, locale]);
  const shown = check && check.value === typed ? check : null;
  // The server's refusal of the last Save first (until the Identifier is changed), else what the live check found.
  const error = (!changed && refusal) || (shown && !shown.available ? shown.answer : undefined);
  return (
    <TextField
      label={say(ACCOUNT_WORDS.account.identifier, locale)}
      name="identifier"
      prefix="@"
      value={value}
      onChange={(event) => {
        setValue(event.currentTarget.value);
        setChanged(true);
      }}
      maxLength={IDENTIFIER_MAXIMUM_LENGTH}
      autoComplete="username"
      spellCheck={false}
      autoFocus
      hint={!error && shown?.available ? shown.answer : undefined}
      error={error}
    />
  );
}

/** The card, with the Identifier or (still on its way) a skeleton, Edit and Copy disabled. */
function IdentifierView({ locale, identifier, identifierAvailability, setAccountIdentifier }: Shown) {
  const copy = say(ACCOUNT_WORDS.profile.copyIdentifier, locale);
  return (
    <Card description={say(ACCOUNT_WORDS.profile.identifierText, locale)}>
      <EditablePanel
        way={{ action: "identifier", way: "write" }}
        locale={locale}
        label={say(ACCOUNT_WORDS.account.identifier, locale)}
        view={
          identifier === undefined ? (
            <SkeletonValue width="10ch" label={say(ACCOUNT_WORDS.common.loading, locale)} />
          ) : (
            `@${identifier}`
          )
        }
        ready={identifier !== undefined}
        extra={
          identifier === undefined ? (
            <Button look="secondary" icon="copy" disabled>
              {copy}
            </Button>
          ) : (
            <CopyButton value={identifier} label={copy} copiedLabel={say(ACCOUNT_WORDS.common.copied, locale)} />
          )
        }
        preview={(form) => `@${String(form.get("identifier")).trim()}`}
        refusalField={() => "identifier"}
        fields={(saved, errorOn) => (
          <IdentifierField
            locale={locale}
            current={identifier!}
            start={String(saved?.get("identifier") ?? identifier)}
            identifierAvailability={identifierAvailability}
            refusal={errorOn("identifier")}
          />
        )}
        onSave={async (form) => {
          const refusal = await setAccountIdentifier(String(form.get("identifier")).trim());
          return refusal && explainRefusal(refusal, locale);
        }}
      />
    </Card>
  );
}

/** The card once the Identifier is there. */
function LoadedIdentifier({ identifier, ...properties }: IdentifierCardProperties) {
  return <IdentifierView {...properties} identifier={use(identifier)} />;
}

/**
 * The account's Identifier, read-only with a copy button and Edit; while editing, what is typed is checked live
 * (available, taken, held by a Punishment); Save shows the new one at once, and a refusal (a Ban, say) brings the form
 * back with its reason on the field, until the Identifier is changed. The card shows at once; the Identifier streams in.
 *
 * @example
 * <IdentifierCard locale="en" identifier={readIdentifier()} identifierAvailability={check} setAccountIdentifier={change} />
 */
export function IdentifierCard(properties: IdentifierCardProperties) {
  return (
    <Suspense fallback={<IdentifierView {...properties} identifier={undefined} />}>
      <LoadedIdentifier {...properties} />
    </Suspense>
  );
}
