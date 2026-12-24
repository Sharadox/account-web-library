"use client";
import { Suspense, use } from "react";
import { Card } from "@sharadox/interface-web-library/card";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { TextField } from "@sharadox/interface-web-library/text-field";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { ACCOUNT_NAME_MAXIMUM_LENGTH } from "@sharadox/account-web-library/account-name";
import { EditablePanel } from "@sharadox/account-web-library/editable-field";
import type { NameCardProperties } from "@sharadox/account-web-library/name-card/type";

type Shown = Omit<NameCardProperties, "name"> & { name?: string };

/** The card, with the Name or (still on its way) a skeleton and a disabled Edit. */
function NameView({ locale, name, changeName }: Shown) {
  const label = say(ACCOUNT_WORDS.account.name, locale);
  return (
    <Card description={say(ACCOUNT_WORDS.profile.nameText, locale)}>
      <EditablePanel
        way={{ action: "account-name", way: "write" }}
        locale={locale}
        label={label}
        view={name ?? <SkeletonValue width="12ch" label={say(ACCOUNT_WORDS.common.loading, locale)} />}
        ready={name !== undefined}
        preview={(form) => String(form.get("name"))}
        refusalField={() => "name"}
        fields={(saved, errorOn) => (
          <TextField
            label={label}
            name="name"
            error={errorOn("name")}
            defaultValue={String(saved?.get("name") ?? name)}
            maxLength={ACCOUNT_NAME_MAXIMUM_LENGTH}
            autoComplete="name"
            autoFocus
          />
        )}
        onSave={async (form) => {
          const refusal = await changeName(String(form.get("name")).trim());
          return refusal && explainRefusal(refusal, locale);
        }}
      />
    </Card>
  );
}

/** The card once the Name is there. */
function LoadedName({ name, ...properties }: NameCardProperties) {
  return <NameView {...properties} name={use(name)} />;
}

/**
 * The account's Name, read-only with Edit; Save shows the new one at once (marked as saving) and a communication; a
 * refusal brings the form back with its reason. The card shows at once; the Name streams in.
 *
 * @example
 * <NameCard locale="en" name={readName()} changeName={changeName} />
 */
export function NameCard(properties: NameCardProperties) {
  return (
    <Suspense fallback={<NameView {...properties} name={undefined} />}>
      <LoadedName {...properties} />
    </Suspense>
  );
}
