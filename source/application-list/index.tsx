"use client";
import { Suspense, use } from "react";
import { formatAccountTime } from "@sharadox/account-web-library/account-time";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { ApplicationDetailPanel } from "@sharadox/account-web-library/application-detail";
import { isDefinedIdentifier } from "@sharadox/account-web-library/defined-identifier-check";
import { IdentifierList } from "@sharadox/account-web-library/identifier-list";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";
import { useListAdd } from "@sharadox/account-web-library/list-add";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import { usePagedList } from "@sharadox/account-web-library/paged-list";
import type { Page } from "@sharadox/account-web-library/page/type";
import type { ApplicationDetail, ApplicationListProperties } from "@sharadox/account-web-library/application-list/type";

type ViewProperties = Omit<ApplicationListProperties, "applications"> & { applications?: Page<ApplicationDetail> };

/** An empty page: a new Application's lists, until the page has them. */
const NONE = { items: [], nextCursor: null };

/** The list, with its Applications or (still on their way) a skeleton and Create Application waiting. */
function ApplicationListView({
  locale,
  applications,
  words,
  createApplication,
  deleteApplication,
  readApplicationPage,
  ...actions
}: ViewProperties) {
  const pages = usePagedList(applications, readApplicationPage, (application) => application.identifier);
  const list = useOptimisticList(pages.items ?? [], (application) => application.identifier);
  const run = useScreenAction(locale);
  const listAdd = useListAdd(locale);
  const text = ACCOUNT_WORDS.applications;
  const common = ACCOUNT_WORDS.common;
  return (
    <IdentifierList
      locale={locale}
      more={pages}
      addWay={{ action: "application", way: "create" }}
      deleteWay={{ action: "application", way: "delete" }}
      description={say(text.applicationsText, locale)}
      addLabel={say(text.createApplication, locale)}
      fieldLabel={say(text.identifier, locale)}
      fieldTip={say(text.identifierTip, locale)}
      validate={(value) =>
        isDefinedIdentifier(value) ? null : explainRefusal({ reason: "defined-identifier-invalid" }, locale)
      }
      emptyLabel={say(text.noApplications, locale)}
      confirmDelete={{ title: say(text.deleteApplication, locale), text: say(text.deleteText, locale) }}
      items={
        applications &&
        list.items.map(({ item, pending }) => {
          const name = identifierWord(words, item.identifier);
          const created = `${say(text.created, locale)} ${formatAccountTime(item.createdAt, locale)}`;
          return {
            id: item.identifier,
            name,
            detail: name === item.identifier ? created : `${item.identifier} · ${created}`,
            pending,
            children: item.id && !pending && (
              <ApplicationDetailPanel locale={locale} application={item} words={words} {...actions} />
            ),
          };
        })
      }
      onAdd={(identifier) =>
        // One already listed still goes to the server, which refuses it (on the field and as a notification).
        listAdd(
          (send) =>
            list.add(
              {
                id: "",
                identifier,
                createdAt: new Date().toISOString(),
                actions: NONE,
                roles: NONE,
                rules: NONE,
                returnAddresses: NONE,
                hasSecret: false,
                languages: ["en"],
                punishments: NONE,
                issuedPunishments: NONE,
              },
              send,
            ),
          () => createApplication(identifier),
          common.created,
        )
      }
      onDelete={(identifier) => {
        const { id } = list.items.find(({ item }) => item.identifier === identifier)!.item;
        void list.remove(identifier, () => run(() => deleteApplication(id), common.deleted));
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
 * card per Application with its identifier and creation date, and everything it defines (Actions, Roles with
 * their Actions and members, Rules and their Punishments, return addresses, Secret). Deleting one asks first. Every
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
