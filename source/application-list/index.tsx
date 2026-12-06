"use client";
import { Suspense, use } from "react";
import { formatAccountTime } from "@sharadox/account-web-library/account-time";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { ApplicationDetailPanel } from "@sharadox/account-web-library/application-detail";
import { isKey } from "@sharadox/account-web-library/key-check";
import { KeyList } from "@sharadox/account-web-library/key-list";
import { keyWord } from "@sharadox/account-web-library/key-words";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import type { ApplicationDetail, ApplicationListProperties } from "@sharadox/account-web-library/application-list/type";

type ViewProperties = Omit<ApplicationListProperties, "applications"> & { applications?: ApplicationDetail[] };

/** The list, with its Applications or (still on their way) a skeleton and Create Application waiting. */
function ApplicationListView({
  locale,
  applications,
  words,
  createApplication,
  deleteApplication,
  ...actions
}: ViewProperties) {
  const list = useOptimisticList(applications ?? [], (application) => application.key);
  const run = useScreenAction(locale);
  const text = ACCOUNT_WORDS.applications;
  const common = ACCOUNT_WORDS.common;
  return (
    <KeyList
      locale={locale}
      description={say(text.applicationsText, locale)}
      addLabel={say(text.createApplication, locale)}
      fieldLabel={say(text.key, locale)}
      fieldTip={say(text.keyTip, locale)}
      validate={(value) => (isKey(value) ? null : explainRefusal({ reason: "key-invalid" }, locale))}
      emptyLabel={say(text.noApplications, locale)}
      confirmDeletion={{ title: say(text.deleteApplication, locale), text: say(text.deleteText, locale) }}
      items={
        applications &&
        list.items.map(({ item, pending }) => {
          const name = keyWord(words, item.key);
          const created = `${say(text.created, locale)} ${formatAccountTime(item.createdAt, locale)}`;
          return {
            id: item.key,
            name,
            detail: name === item.key ? created : `${item.key} · ${created}`,
            pending,
            children: item.id && !pending && (
              <ApplicationDetailPanel locale={locale} application={item} words={words} {...actions} />
            ),
          };
        })
      }
      onAdd={(key) =>
        void list.add(
          {
            id: "",
            key,
            createdAt: new Date().toISOString(),
            actions: [],
            authorizationGroups: [],
            rules: [],
            returnAddresses: [],
            hasSecret: false,
          },
          () => run(() => createApplication(key), common.created),
        )
      }
      onDelete={(key) => {
        const { id } = list.items.find(({ item }) => item.key === key)!.item;
        void list.remove(key, () => run(() => deleteApplication(id), common.deleted));
      }}
    />
  );
}

/** The list once the Applications are there. */
function LoadedApplications({ applications, ...properties }: ApplicationListProperties) {
  return <ApplicationListView {...properties} applications={use(applications)} />;
}

/**
 * The Applications an account owns, to use this Account system (Sign In with…): Create Application first, then one
 * card per Application with its key and creation date, and everything it defines (Actions, Authorization Groups with
 * their Actions and members, Rules and their Penalties, return addresses, Secret). Deleting one asks first. Every
 * change shows at once with a loader and goes back if refused; the list shows at once, the Applications stream in.
 *
 * @example
 * <ApplicationList locale="en" applications={readApplications()} words={words} createApplication={…} deleteApplication={…} {...applicationActions} />
 */
export function ApplicationList(properties: ApplicationListProperties) {
  return (
    <Suspense fallback={<ApplicationListView {...properties} applications={undefined} />}>
      <LoadedApplications {...properties} />
    </Suspense>
  );
}
