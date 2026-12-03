import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import type { Words } from "@sharadox/account-web-library/account-words/type";
import type { ScopeListProperties } from "@sharadox/account-web-library/scope-list/type";
import styles from "./index.module.scss";

const words = ACCOUNT_WORDS.authorization;
const STANDARD: Record<string, Words> = {
  openid: words.openid,
  profile: words.profile,
  email: words.email,
  offline_access: words.offline,
};

/**
 * What a program may do with an account, in words: when it is asked for, and afterwards.
 *
 * @example
 * <ScopeList locale="en" scope={[{ key: "platform.job.read", text: "See jobs" }]} />
 */
export function ScopeList({ locale, scope }: ScopeListProperties) {
  const shown = scope.length > 1 ? scope.filter(({ key }) => key !== "openid") : scope;
  return (
    <ul className={styles.scope}>
      {shown.map(({ key, text }) => (
        <li key={key}>{STANDARD[key] ? say(STANDARD[key], locale) : (text ?? key)}</li>
      ))}
    </ul>
  );
}
