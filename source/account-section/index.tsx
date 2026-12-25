import { WayGate } from "@sharadox/account-web-library/way-gate";
import styles from "./index.module.scss";
import type { AccountSectionProperties } from "@sharadox/account-web-library/account-section/type";

/**
 * One section of an area's page, the place its side menu jumps to: a heading, the line under it saying what the
 * section is (required), and its content. It stops below the site's fixed bar when jumped to. With `read`, an account that may not read its content
 * sees a short notice in its place.
 *
 * @example
 * <AccountSection id="devices" title="Devices" description="Every device signed in to your Account."><DevicePanel … /></AccountSection>
 */
export function AccountSection({ id, title, description, hideTitle, read, children }: AccountSectionProperties) {
  const titleId = `${id}-title`;
  return (
    <section
      id={id}
      className={styles.section}
      {...(hideTitle ? { "aria-label": title } : { "aria-labelledby": titleId })}
    >
      {!hideTitle && (
        <header className={styles.header}>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          {description && <div className={styles.description}>{description}</div>}
        </header>
      )}
      <WayGate way={read}>{children}</WayGate>
    </section>
  );
}
