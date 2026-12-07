"use client";
import { Suspense, use, useState } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { Dialog } from "@sharadox/interface-web-library/dialog";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { formatAccountTime } from "@sharadox/account-web-library/account-time";
import { WayButton } from "@sharadox/account-web-library/way-button";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import styles from "./index.module.scss";
import type {
  ApplicationAccountListProperties,
  ListedApplicationAccount,
} from "@sharadox/account-web-library/application-account-list/type";
import { usePagedList } from "@sharadox/account-web-library/paged-list";

type Locale = ApplicationAccountListProperties["locale"];

/** One Application Account's card: the Application, since when, and Delete (none for the hosting Application). */
function ApplicationAccountCard({
  locale,
  applicationAccount,
  onDelete,
}: {
  locale: Locale;
  applicationAccount?: ListedApplicationAccount;
  onDelete?: () => void;
}) {
  const words = ACCOUNT_WORDS.applicationAccounts;
  return (
    <Card
      action={
        applicationAccount && !applicationAccount.hosting ? (
          <WayButton
            way={{ action: "application-account", way: "delete" }}
            look="secondary"
            icon="trash"
            onClick={onDelete}
          >
            {say(ACCOUNT_WORDS.common.delete, locale)}
          </WayButton>
        ) : undefined
      }
    >
      <div className={styles.application}>
        {applicationAccount ? (
          <>
            <strong>{applicationAccount.identifier}</strong>
            <span>
              {say(ACCOUNT_WORDS.common.createdOn, locale)} {formatAccountTime(applicationAccount.createdAt, locale)}
            </span>
            {applicationAccount.owned && <span>{say(words.owned, locale)}</span>}
            {applicationAccount.hosting && <span>{say(words.hosting, locale)}</span>}
          </>
        ) : (
          <SkeletonValue width="16ch" label={say(ACCOUNT_WORDS.common.loading, locale)} />
        )}
      </div>
    </Card>
  );
}

/** The list once the Application Accounts are there: deleting one asks first, then takes it away at once. */
function LoadedApplicationAccounts({
  locale,
  applicationAccounts,
  deleteApplicationAccount,
  readApplicationAccountPage,
}: ApplicationAccountListProperties) {
  const pages = usePagedList(
    use(applicationAccounts),
    readApplicationAccountPage,
    ({ applicationId }) => applicationId,
  );
  const listed = pages.items!;
  const run = useScreenAction(locale);
  const [asking, setAsking] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string[]>([]);
  const words = ACCOUNT_WORDS.applicationAccounts;

  const confirm = async () => {
    const applicationId = asking!;
    setAsking(null);
    setDeleting((before) => [...before, applicationId]);
    if (!(await run(() => deleteApplicationAccount(applicationId), ACCOUNT_WORDS.common.deleted)))
      setDeleting((before) => before.filter((deleted) => deleted !== applicationId));
  };
  const shown = listed.filter(({ applicationId }) => !deleting.includes(applicationId));
  return (
    <>
      {shown.length === 0 ? (
        <Card>
          <p className={styles.empty}>{say(words.empty, locale)}</p>
        </Card>
      ) : (
        <ul className={styles.list}>
          {shown.map((applicationAccount) => (
            <li key={applicationAccount.applicationId}>
              <ApplicationAccountCard
                locale={locale}
                applicationAccount={applicationAccount}
                onDelete={() => setAsking(applicationAccount.applicationId)}
              />
            </li>
          ))}
          {pages.loading && (
            <li>
              <ApplicationAccountCard locale={locale} />
            </li>
          )}
        </ul>
      )}
      {pages.sentinel}
      <Dialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={say(words.confirmTitle, locale)}
        closeLabel={say(ACCOUNT_WORDS.common.close, locale)}
      >
        <div className={styles.question}>
          <p>{say(words.confirmText, locale)}</p>
          <div className={styles.buttons}>
            <Button look="secondary" onClick={() => setAsking(null)}>
              {say(ACCOUNT_WORDS.common.cancel, locale)}
            </Button>
            <Button icon="trash" onClick={() => void confirm()}>
              {say(ACCOUNT_WORDS.common.delete, locale)}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}

/**
 * The account's Application Accounts (the Applications it uses), one card each: since when, marked when the account
 * owns the Application, and Delete, which asks first and then takes it away at once (back if refused). The hosting
 * Application's has no Delete: it goes only with the whole account. A page at a time: the next as the list's end
 * scrolls near.
 *
 * @example
 * <ApplicationAccountList locale="en" applicationAccounts={read()} deleteApplicationAccount={deleteOne} />
 */
export function ApplicationAccountList(properties: ApplicationAccountListProperties) {
  return (
    <Suspense
      fallback={
        <ul className={styles.list}>
          <li>
            <ApplicationAccountCard locale={properties.locale} />
          </li>
        </ul>
      }
    >
      <LoadedApplicationAccounts {...properties} />
    </Suspense>
  );
}
