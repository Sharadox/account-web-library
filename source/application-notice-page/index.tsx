import { useId } from "react";
import type { ApplicationNoticePageProperties } from "@sharadox/account-web-library/application-notice-page/type";
import styles from "./index.module.scss";

/**
 * The layout of an application's whole-page notice (`ApplicationClosedPage`, `ApplicationBannedPage`), for a page
 * the application draws instead of its own: the page's main heading (`h1`), the sentence under it, then what it holds,
 * in a centered column under the site's fixed bar (`--account-bar-height`), like the sign-in screen.
 *
 * @example
 * <ApplicationNoticePage title="Not Open Yet" description="Only its owner can use it.">{card}</ApplicationNoticePage>
 */
export function ApplicationNoticePage({ title, description, children }: ApplicationNoticePageProperties) {
  const headingId = useId();
  return (
    <section className={styles.page} aria-labelledby={headingId}>
      <div className={styles.column}>
        <header className={styles.header}>
          <h1 id={headingId} className={styles.title}>
            {title}
          </h1>
          <p className={styles.text}>{description}</p>
        </header>
        {children}
      </div>
    </section>
  );
}
