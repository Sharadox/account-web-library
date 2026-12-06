import Image from "next/image";
import type { CSSProperties } from "react";
import { classNames } from "@sharadox/web-library/class-name";
import styles from "./index.module.scss";
import type { AccountAvatarProperties } from "@sharadox/account-web-library/account-avatar/type";

/**
 * A name's initials: the first letter of its first and last words (`Luis Pires` → `LP`), whole characters, so an
 * emoji counts as one.
 *
 * @example
 * initials("Ana Maria Silva"); // "AS"
 */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = (word: string) => [...word][0]!.toUpperCase();
  return words.length === 1 ? first(words[0]!) : `${first(words[0]!)}${first(words.at(-1)!)}`;
}

/**
 * An account's picture in a circle, or its initials in a ring of the accent when it has none. Decorative: the name is
 * always written or said next to it.
 *
 * @example
 * <AccountAvatar name={account.name} avatarUrl={account.avatarUrl} />
 */
export function AccountAvatar({ name, avatarUrl, size = 36, className }: AccountAvatarProperties) {
  const style = { "--size": `${size}px` } as CSSProperties;
  if (avatarUrl)
    return (
      // Shown exactly as uploaded (SVG included), so it is never optimized.
      <Image
        src={avatarUrl}
        alt=""
        width={size}
        height={size}
        className={classNames(styles.avatar, className)}
        style={style}
        unoptimized
      />
    );
  return (
    <span className={classNames(styles.avatar, styles.initials, className)} style={style} aria-hidden>
      {initials(name)}
    </span>
  );
}
