"use client";
import { useSyncExternalStore } from "react";
import type { AvatarPreview } from "@sharadox/account-web-library/avatar-preview/type";

let preview: AvatarPreview | null = null;
const listeners = new Set<() => void>();

/**
 * Shows a picture in place of the account in use's Avatar everywhere on screen at once (the bar, its menu, the
 * Avatar card), before the page has it: `AvatarCard` sets it when a picture is chosen or removed, and sets null when
 * the server refuses. Null: no preview.
 *
 * @example
 * setAvatarPreview({ url: URL.createObjectURL(file), over: account.avatarUrl });
 */
export function setAvatarPreview(next: AvatarPreview | null): void {
  preview = next;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const read = () => preview;

/**
 * The account in use's Avatar to show: the preview while the page's Avatar is still the one it started over,
 * otherwise the page's.
 *
 * @example
 * const url = useAvatarPreview(account.avatarUrl);
 */
export function useAvatarPreview(avatarUrl: string | null): string | null {
  const current = useSyncExternalStore(subscribe, read, () => null);
  return current && current.over === avatarUrl ? current.url : avatarUrl;
}
