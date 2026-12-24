"use client";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { IdentifierList } from "@sharadox/account-web-library/identifier-list";
import { DEFAULT_LANGUAGE, languageIdentifier } from "@sharadox/account-web-library/language";

/** A typed BCP 47 tag as its base language (`PT-pt` → `pt`), or undefined when it isn't one. */
const baseLanguage = (value: string) => languageIdentifier(value)?.split("-")[0];
import { languageName } from "@sharadox/account-web-library/language-card";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";
import { useListAdd } from "@sharadox/account-web-library/list-add";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import type { ApplicationLanguageListProperties } from "@sharadox/account-web-library/application-language-list/type";

/**
 * The languages an Application speaks, each by its name with its tag; English is always spoken, so it can't be
 * deleted. Add checks the language as it's typed (a BCP 47 tag, taken as its base language); the server refuses one the
 * account system hasn't (`language-invalid`). Changes show at once and go back if refused.
 *
 * @example
 * <ApplicationLanguageList locale="en" application={{ id, identifier }} words={words} languages={["en", "pt"]} setLanguages={…} />
 */
export function ApplicationLanguageList({
  locale,
  application,
  languages,
  setLanguages,
}: ApplicationLanguageListProperties) {
  const list = useOptimisticList(languages, (language) => language);
  const run = useScreenAction(locale);
  const listAdd = useListAdd(locale);
  const text = ACCOUNT_WORDS.applications;
  const common = ACCOUNT_WORDS.common;
  const applicationId = application.id;
  const current = list.items.map(({ item }) => item);
  return (
    <IdentifierList
      locale={locale}
      addWay={{ action: "application-language", way: "write" }}
      deleteWay={{ action: "application-language", way: "write" }}
      title={say(text.languages, locale)}
      description={say(text.languagesText, locale)}
      addLabel={say(text.addLanguage, locale)}
      fieldLabel={say(text.language, locale)}
      fieldTip={say(text.languageTip, locale)}
      validate={(value) =>
        baseLanguage(value) === undefined
          ? explainRefusal({ reason: "language-invalid" }, locale)
          : // One already spoken would change nothing: said as listed instead of a silent "Added".
            list.items.some(({ item }) => item === baseLanguage(value))
            ? explainRefusal({ reason: "listed" }, locale)
            : null
      }
      emptyLabel=""
      items={list.items.map(({ item, pending }) => ({
        id: item,
        name: languageName(item, locale),
        detail: item,
        pending,
        locked: item === DEFAULT_LANGUAGE,
      }))}
      onAdd={(value) => {
        const language = baseLanguage(value)!;
        return listAdd(
          (send) => list.add(language, send),
          () => setLanguages({ applicationId, languages: [...current, language] }),
          common.added,
        );
      }}
      onDelete={(language) =>
        void list.remove(language, () =>
          run(
            () => setLanguages({ applicationId, languages: current.filter((one) => one !== language) }),
            common.deleted,
          ),
        )
      }
    />
  );
}
