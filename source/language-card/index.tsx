"use client";
import { Suspense, use } from "react";
import { Card } from "@sharadox/interface-web-library/card";
import { Select } from "@sharadox/interface-web-library/select";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { formattingLocale } from "@sharadox/account-web-library/language";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import { EditablePanel } from "@sharadox/account-web-library/editable-field";
import type { LanguageCardProperties, LanguageView } from "@sharadox/account-web-library/language-card/type";

/**
 * A language's name in the reader's language (the database keeps only its BCP 47 identifier), starting with a capital.
 *
 * @example
 * languageName("pt", "en"); // "Portuguese"
 */
export function languageName(language: string, locale: AccountLocale): string {
  const name = new Intl.DisplayNames([formattingLocale(locale)], { type: "language" }).of(language)!;
  return name.charAt(0).toLocaleUpperCase(formattingLocale(locale)) + name.slice(1);
}

type Shown = Omit<LanguageCardProperties, "language"> & { language?: LanguageView };

/** The card, with the language or (still on its way) a skeleton and a disabled Edit. */
function LanguageCardView({ locale, language, changeLanguage }: Shown) {
  const label = say(ACCOUNT_WORDS.profile.language, locale);
  return (
    <Card description={say(ACCOUNT_WORDS.profile.languageText, locale)}>
      <EditablePanel
        way={{ action: "account-language", way: "write" }}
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
 * The account's one language, for every Email and Communication it gets: read-only with Edit, which offers the current
 * Application's languages; Save shows the new one at once (marked as saving) and a communication; a refusal brings the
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
