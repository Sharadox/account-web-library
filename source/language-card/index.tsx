"use client";
import { Suspense, use } from "react";
import { Card } from "@sharadox/interface-web-library/card";
import { Select } from "@sharadox/interface-web-library/select";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import { EditablePanel } from "@sharadox/account-web-library/editable-field";
import type { LanguageCardProperties, LanguageView } from "@sharadox/account-web-library/language-card/type";

/** The language tag of each screen language. */
const READER: Record<AccountLocale, string> = { en: "en", pt: "pt-PT" };

/**
 * A language's name in the reader's language (the database keeps only its BCP 47 identifier), starting with a capital.
 *
 * @example
 * languageName("pt-PT", "en"); // "European Portuguese"
 */
export function languageName(language: string, locale: AccountLocale): string {
  const name = new Intl.DisplayNames([READER[locale]], { type: "language" }).of(language)!;
  return name.charAt(0).toLocaleUpperCase(READER[locale]) + name.slice(1);
}

type Shown = Omit<LanguageCardProperties, "language"> & { language?: LanguageView };

/** The card, with the language or (still on its way) a skeleton and a disabled Edit. */
function LanguageCardView({ locale, language, changeLanguage }: Shown) {
  const label = say(ACCOUNT_WORDS.profile.language, locale);
  return (
    <Card description={say(ACCOUNT_WORDS.profile.languageText, locale)}>
      <EditablePanel
        locale={locale}
        label={label}
        view={
          language ? (
            languageName(language.language, locale)
          ) : (
            <SkeletonValue width="12ch" label={say(ACCOUNT_WORDS.common.loading, locale)} />
          )
        }
        ready={language !== undefined}
        preview={(form) => languageName(String(form.get("language")), locale)}
        fields={(saved) => (
          <Select
            label={label}
            name="language"
            defaultValue={String(saved?.get("language") ?? language!.language)}
            options={language!.languages.map((value) => ({ value, label: languageName(value, locale) }))}
          />
        )}
        onSave={async (form) => {
          const refusal = await changeLanguage(String(form.get("language")));
          return refusal && explainRefusal(refusal, locale);
        }}
      />
    </Card>
  );
}

/** The card once the language is there. */
function LoadedLanguage({ language, ...properties }: LanguageCardProperties) {
  return <LanguageCardView {...properties} language={use(language)} />;
}

/**
 * The account's one language, for every Email and Notification it gets: read-only with Edit, which offers the current
 * Application's languages; Save shows the new one at once (marked as saving) and a notification; a refusal brings the
 * form back with its reason. The card shows at once; the language streams in.
 *
 * @example
 * <LanguageCard locale="en" language={readLanguage()} changeLanguage={changeLanguage} />
 */
export function LanguageCard(properties: LanguageCardProperties) {
  return (
    <Suspense fallback={<LanguageCardView {...properties} language={undefined} />}>
      <LoadedLanguage {...properties} />
    </Suspense>
  );
}
