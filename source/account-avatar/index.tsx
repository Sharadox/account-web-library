"use client";
import Image from "next/image";
import { useEffect, useState, type CSSProperties } from "react";
import { classNames } from "@sharadox/web-library/class-name";
import { useAvatarPreview } from "@sharadox/account-web-library/avatar-preview";
import styles from "./index.module.scss";
import type { AccountAvatarProperties } from "@sharadox/account-web-library/account-avatar/type";

/** How long a new picture takes to fade in over the old one (the stylesheet's `$crossfade` is the same). */
export const CROSSFADE_MILLISECONDS = 250;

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

/** One picture (or the initials) drawn in the circle; a new one is drawn over the old while they crossfade. */
interface Layer {
  key: number;
  url: string | null;
  /** Its picture has loaded (the initials are ready at once). */
  ready: boolean;
}

/**
 * An account's picture in a circle, or its initials in a ring of the accent when it has none (or `empty`, what is
 * given in their place: the bar's Avatar button shows the account icon). Decorative: the name is
 * always written or said next to it. A new picture crossfades in over the old one (250 ms, once it has loaded; at
 * once with reduced motion), so every place showing it changes smoothly and together. With `preview` (the account in
 * use's own Avatar), a picture just chosen (`setAvatarPreview`) shows here at once, before the page has it.
 *
 * @example
 * <AccountAvatar name={account.name} avatarUrl={account.avatarUrl} />
 */
export function AccountAvatar({
  name,
  avatarUrl,
  size = 36,
  className,
  preview = false,
  empty,
}: AccountAvatarProperties) {
  const previewed = useAvatarPreview(avatarUrl);
  const url = preview ? previewed : avatarUrl;
  const [layers, setLayers] = useState<Layer[]>([{ key: 0, url, ready: true }]);
  const newest = layers.at(-1)!;
  // A new address: a new layer over those shown (one never shown, still loading, is dropped), set while rendering
  // (React's way of following a prop).
  if (newest.url !== url)
    setLayers([...layers.filter((layer) => layer.ready), { key: newest.key + 1, url, ready: url === null }]);

  const fading = layers.length > 1 && newest.ready;
  useEffect(() => {
    if (!fading) return;
    const done = setTimeout(() => setLayers((now) => now.slice(-1)), CROSSFADE_MILLISECONDS);
    return () => clearTimeout(done);
  }, [fading, newest.key]);

  const loaded = (key: number) =>
    setLayers((now) => now.map((layer) => (layer.key === key ? { ...layer, ready: true } : layer)));
  const state = (layer: Layer) =>
    layer === newest ? (layer.ready ? "shown" : "waiting") : fading ? "leaving" : "shown";
  return (
    <span
      className={classNames(styles.avatar, className)}
      style={{ "--size": `${size}px` } as CSSProperties}
      aria-hidden
    >
      {layers.map((layer) =>
        layer.url ? (
          // Shown exactly as uploaded (SVG included), so it is never optimized.
          <Image
            key={layer.key}
            src={layer.url}
            alt=""
            width={size}
            height={size}
            className={styles.layer}
            data-avatar-layer={state(layer)}
            onLoad={() => loaded(layer.key)}
            onError={() => loaded(layer.key)}
            unoptimized
          />
        ) : empty === undefined ? (
          <span key={layer.key} className={classNames(styles.layer, styles.initials)} data-avatar-layer={state(layer)}>
            {initials(name)}
          </span>
        ) : (
          <span key={layer.key} className={classNames(styles.layer, styles.empty)} data-avatar-layer={state(layer)}>
            {empty}
          </span>
        ),
      )}
    </span>
  );
}
