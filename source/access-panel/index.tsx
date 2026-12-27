"use client";
import { Suspense, use, useState, type ReactNode } from "react";
import { Card } from "@sharadox/interface-web-library/card";
import { CopyButton } from "@sharadox/interface-web-library/copy-button";
import { PendingMark } from "@sharadox/interface-web-library/pending-mark";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { formatAccountTime } from "@sharadox/account-web-library/account-time";
import { WayButton } from "@sharadox/account-web-library/way-button";
import { Select } from "@sharadox/interface-web-library/select";
import { ACCESS_TYPES } from "@sharadox/account-web-library/access-type-list";
import type { AccessType } from "@sharadox/account-web-library/access-type/type";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { EditablePanel } from "@sharadox/account-web-library/editable-field";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import styles from "./index.module.scss";
import type { AccessPanelProperties, ListedAccessView } from "@sharadox/account-web-library/access-panel/type";
import { usePagedList } from "@sharadox/account-web-library/paged-list";
import type { Page } from "@sharadox/account-web-library/page/type";

type Shown = Omit<AccessPanelProperties, "accesses"> & { accesses?: Page<ListedAccessView> };

/** The list, with its Accesses or (still on their way) one card of skeletons with its buttons disabled. */
function AccessView({
  locale,
  accesses,
  words,
  deleteAccess,
  deleteAllAccesses,
  setAccessType,
  readAccessPage,
}: Shown) {
  const pages = usePagedList(accesses, readAccessPage, ({ id }) => id);
  const run = useScreenAction(locale);
  const [deleting, setDeleting] = useState<string[]>([]);
  const [deleted, setDeleted] = useState<string[]>([]);
  const [signingOut, setSigningOut] = useState(false);
  const text = ACCOUNT_WORDS.access;
  const common = ACCOUNT_WORDS.common;
  const loading = accesses === undefined;
  const shown = pages.items?.filter(({ id }) => !deleted.includes(id));

  const remove = async (id: string) => {
    setDeleting((ids) => [...ids, id]);
    const done = await run(() => deleteAccess(id), common.deleted);
    setDeleting((ids) => ids.filter((other) => other !== id));
    if (done) setDeleted((ids) => [...ids, id]);
  };

  const signOutAll = async () => {
    setSigningOut(true);
    await run(deleteAllAccesses);
    setSigningOut(false);
  };

  const row = (label: string, value: ReactNode) => (
    <div className={styles.row}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );

  const card = (access: ListedAccessView | undefined, index: number) => {
    const busy = access !== undefined && deleting.includes(access.id);
    const skeleton = <SkeletonValue width="16ch" {...(index <= 0 ? { label: say(common.loading, locale) } : {})} />;
    const typeLabel = say(text.type, locale);
    return (
      <article key={access?.id ?? index} className={styles.item} aria-busy={busy || undefined}>
        <Card>
          {/* Outside the panel, so it stays while the type is being edited (the panel hides its summary then). */}
          {access?.current && (
            <p className={styles.marks}>
              <span className={styles.current}>{say(text.current, locale)}</span>
            </p>
          )}
          <EditablePanel
            way={{ action: "access-type", way: "write" }}
            locale={locale}
            label={typeLabel}
            view={
              access ? (
                <>
                  {say(ACCOUNT_WORDS.accessType[access.type], locale)}
                  {busy && <PendingMark label={say(common.deleting, locale)} />}
                </>
              ) : (
                <SkeletonValue width="12ch" />
              )
            }
            extra={
              <WayButton
                way={{ action: "access", way: "delete" }}
                look="secondary"
                icon="trash"
                disabled={!access || busy}
                onClick={() => void remove(access!.id)}
              >
                {say(common.delete, locale)}
              </WayButton>
            }
            ready={access !== undefined && !busy}
            preview={(form) => say(ACCOUNT_WORDS.accessType[String(form.get("type")) as AccessType], locale)}
            fields={(saved) => (
              <Select
                label={typeLabel}
                name="type"
                defaultValue={String(saved?.get("type") ?? access!.type)}
                options={ACCESS_TYPES.map((value) => ({ value, label: say(ACCOUNT_WORDS.accessType[value], locale) }))}
              />
            )}
            note={
              <dl className={styles.details}>
                {row(
                  say(text.accessId, locale),
                  access ? (
                    <span className={styles.identity}>
                      <span className={styles.value}>
                        <code>{access.id}</code>
                        <CopyButton
                          value={access.id}
                          label={say(common.copy, locale)}
                          copiedLabel={say(common.copied, locale)}
                        />
                      </span>
                      <span className={styles.note}>{say(text.accessIdText, locale)}</span>
                    </span>
                  ) : (
                    <SkeletonValue width="36ch" />
                  ),
                )}
                {row(say(text.createdAt, locale), access ? formatAccountTime(access.createdAt, locale) : skeleton)}
                {row(
                  say(text.expiresAt, locale),
                  access ? (
                    access.expiresAt ? (
                      formatAccountTime(access.expiresAt, locale)
                    ) : (
                      say(text.noExpiration, locale)
                    )
                  ) : (
                    <SkeletonValue width="16ch" />
                  ),
                )}
                {access?.applicationIdentifier &&
                  row(say(text.application, locale), identifierWord(words, access.applicationIdentifier))}
                {row(
                  say(text.actions, locale),
                  access ? (
                    access.actions.length === 0 ? (
                      say(text.everything, locale)
                    ) : (
                      <ul className={styles.actions}>
                        {access.actions.map(({ applicationIdentifier, actionIdentifier, way }) => (
                          <li key={`${applicationIdentifier}.${actionIdentifier}:${way}`}>
                            {`${identifierWord(words, actionIdentifier, applicationIdentifier)} · ${say(ACCOUNT_WORDS.way[way], locale)}`}
                          </li>
                        ))}
                      </ul>
                    )
                  ) : (
                    <SkeletonValue width="24ch" />
                  ),
                )}
              </dl>
            }
            onSave={async (form) => {
              const refusal = await setAccessType(access!.id, String(form.get("type")) as AccessType);
              return refusal && explainRefusal(refusal, locale);
            }}
          />
        </Card>
      </article>
    );
  };

  return (
    <div className={styles.list}>
      {loading ? (
        card(undefined, 0)
      ) : shown!.length === 0 ? (
        <p className={styles.empty}>{say(common.none, locale)}</p>
      ) : (
        shown!.map(card)
      )}
      {pages.loading && card(undefined, -1)}
      {pages.sentinel}
      <div className={styles.footer}>
        <WayButton
          way={{ action: "access", way: "delete" }}
          look="danger"
          icon="sign-out"
          disabled={loading}
          pending={signingOut}
          onClick={() => void signOutAll()}
        >
          {say(text.signOutAll, locale)}
        </WayButton>
      </div>
    </div>
  );
}

/** The list once the Accesses are there. */
function LoadedAccesses({ accesses, ...properties }: AccessPanelProperties) {
  return <AccessView {...properties} accesses={use(accesses)} />;
}

/**
 * The account's Accesses, one card each: its type (Human, Artificial Intelligence, Application), shown with Edit, then a
 * choice of the three with Save and Cancel (the new type shows at once, marked as saving; a refusal brings the form
 * back with why; Edit is disabled up front, with why, when a Role prohibits `access-type:write`), when it was created
 * and when it expires ("No Expiration"), its Access ID with a copy button (what an agent registers its keys with, and a
 * person shares a folder with), the current one marked, the Application it was given to, and its specific Actions (or everything the account's Roles
 * allow), a page at a time (the next as the list's end scrolls near). Delete shows a loader on the card at once and takes it away once done (a refusal brings it back and says
 * why); Sign Out of All deletes every one. The cards show at once; the values stream in.
 *
 * @example
 * <AccessPanel locale="en" accesses={readAccesses()} words={words} deleteAccess={deleteAccess} deleteAllAccesses={deleteAllAccesses} setAccessType={setAccessType} readAccessPage={readAccessPage} />
 */
export function AccessPanel(properties: AccessPanelProperties) {
  return (
    <Suspense fallback={<AccessView {...properties} accesses={undefined} />}>
      <LoadedAccesses {...properties} />
    </Suspense>
  );
}
