// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, test } from "vitest";
import { setAvatarPreview, useAvatarPreview } from "@sharadox/account-web-library/avatar-preview";

afterEach(() => {
  cleanup();
  setAvatarPreview(null);
});

function Shown({ avatarUrl }: { avatarUrl: string | null }) {
  return <p>{useAvatarPreview(avatarUrl) ?? "none"}</p>;
}

test("the page's Avatar, or the preview while the page's is still the one it started over", () => {
  const { rerender } = render(<Shown avatarUrl="/a.webp" />);
  expect(screen.getByText("/a.webp")).toBeTruthy();
  act(() => setAvatarPreview({ url: null, over: "/a.webp" }));
  expect(screen.getByText("none")).toBeTruthy();
  rerender(<Shown avatarUrl={null} />);
  expect(screen.getByText("none")).toBeTruthy();
  act(() => setAvatarPreview({ url: "blob:b", over: null }));
  expect(screen.getByText("blob:b")).toBeTruthy();
  rerender(<Shown avatarUrl="/b.webp" />);
  expect(screen.getByText("/b.webp")).toBeTruthy();
});

test("on the server, never a preview", () => {
  setAvatarPreview({ url: "blob:b", over: "/a.webp" });
  expect(renderToString(<Shown avatarUrl="/a.webp" />)).toContain("/a.webp");
});
