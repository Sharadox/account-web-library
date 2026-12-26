// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { AccountAvatar, CROSSFADE_MILLISECONDS, initials } from "@sharadox/account-web-library/account-avatar";
import { setAvatarPreview } from "@sharadox/account-web-library/avatar-preview";

afterEach(cleanup);

test("initials: first and last words, whole characters", () => {
  expect(initials("Ana Maria Silva")).toBe("AS");
  expect(initials("luis")).toBe("L");
  expect(initials("🦊 Fox")).toBe("🦊F");
  expect(initials("   ")).toBe("?");
});

test("the picture when there is one, its initials otherwise", () => {
  const { container, rerender } = render(<AccountAvatar name="Ana Silva" avatarUrl="/picture/a.webp" size={44} />);
  const image = container.querySelector("img")!;
  expect(image.getAttribute("alt")).toBe("");
  expect(image.getAttribute("width")).toBe("44");
  rerender(<AccountAvatar name="Ana Silva" avatarUrl={null} className="mine" />);
  const span = container.querySelector("span")!;
  expect(span.textContent).toBe("AS");
  expect(span.className).toContain("mine");
  expect(span.style.getPropertyValue("--size")).toBe("36px");
});

test("a new picture crossfades in over the old one once it has loaded, the old one gone after", async () => {
  vi.useFakeTimers();
  const { container, rerender } = render(<AccountAvatar name="Ana Silva" avatarUrl={null} />);
  // The first one shows as it is, without fading.
  expect(container.querySelector("[data-avatar-layer]")!.getAttribute("data-avatar-layer")).toBe("shown");
  rerender(<AccountAvatar name="Ana Silva" avatarUrl="/picture/b.webp" />);
  const layers = () =>
    [...container.querySelectorAll("[data-avatar-layer]")].map((layer) => layer.getAttribute("data-avatar-layer"));
  // The new one waits, unseen, for its picture; the old one stays.
  expect(layers()).toEqual(["shown", "waiting"]);
  await act(async () => void fireEvent.load(container.querySelector("img")!));
  expect(layers()).toEqual(["leaving", "shown"]);
  act(() => void vi.advanceTimersByTime(CROSSFADE_MILLISECONDS));
  expect(layers()).toEqual(["shown"]);
  expect(container.querySelector("img")!.getAttribute("src")).toContain("b.webp");
  // Back to initials: nothing to load, the crossfade starts at once.
  rerender(<AccountAvatar name="Ana Silva" avatarUrl={null} />);
  expect(layers()).toEqual(["leaving", "shown"]);
  act(() => void vi.advanceTimersByTime(CROSSFADE_MILLISECONDS));
  expect(layers()).toEqual(["shown"]);
  expect(container.textContent).toBe("AS");
  vi.useRealTimers();
});

test("a picture's preview (one just chosen) shows wherever the account's own Avatar is, until the account's changes", () => {
  const { container, rerender } = render(<AccountAvatar name="Ana Silva" avatarUrl="/picture/a.webp" preview />);
  act(() => setAvatarPreview({ url: "blob:chosen", over: "/picture/a.webp" }));
  expect([...container.querySelectorAll("img")].at(-1)!.getAttribute("src")).toBe("blob:chosen");
  // Once the server's new picture is there, the preview is over.
  rerender(<AccountAvatar name="Ana Silva" avatarUrl="/picture/b.webp" preview />);
  expect([...container.querySelectorAll("img")].at(-1)!.getAttribute("src")).toContain("b.webp");
  // An Avatar that isn't the account in use never shows it.
  cleanup();
  const other = render(<AccountAvatar name="Bea" avatarUrl="/picture/b.webp" />);
  act(() => setAvatarPreview({ url: "blob:chosen", over: "/picture/b.webp" }));
  expect(other.container.querySelector("img")!.getAttribute("src")).toContain("b.webp");
  act(() => setAvatarPreview(null));
});

test("a picture that fails to load still takes its turn (the old one doesn't wait forever)", async () => {
  const { container, rerender } = render(<AccountAvatar name="Ana Silva" avatarUrl={null} />);
  rerender(<AccountAvatar name="Ana Silva" avatarUrl="/picture/broken.webp" />);
  await act(async () => void fireEvent.error(container.querySelector("img")!));
  expect(container.querySelector("img")!.getAttribute("data-avatar-layer")).toBe("shown");
});

test("without a picture it shows what `empty` gives in place of the initials", () => {
  render(<AccountAvatar name="Ana Silva" avatarUrl={null} empty={<svg data-testid="account-icon" />} />);
  expect(screen.getByTestId("account-icon")).toBeTruthy();
  expect(screen.queryByText("AS")).toBeNull();
});
