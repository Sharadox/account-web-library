// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";
import { AccountAvatar } from "@sharadox/account-web-library/account-avatar";
import { AvatarCard } from "@sharadox/account-web-library/avatar-card";
import type { AvatarCardProperties } from "@sharadox/account-web-library/avatar-card/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:chosen");
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

const card = (properties: Partial<AvatarCardProperties>) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <AvatarCard
      locale="en"
      account={Promise.resolve({ name: "Ana Silva", avatarUrl: null })}
      changeAvatar={vi.fn(async () => null)}
      removeAvatar={vi.fn(async () => null)}
      {...properties}
    />
  </ToastProvider>
);

/** The picture the Avatar shows or is fading to (an old one may still be fading out under it); null: the initials. */
const shown = (root: ParentNode = document) => {
  const layer = [...root.querySelectorAll("[data-avatar-layer]")].at(-1)!;
  return layer.tagName === "IMG" ? layer.getAttribute("src") : null;
};

const choose = () =>
  act(async () =>
    fireEvent.change(screen.getByLabelText("Upload Avatar", { selector: "input" }), {
      target: { files: [new File(["<svg/>"], "me.svg", { type: "image/svg+xml" })] },
    }),
  );

test("while the Avatar is on its way: a round skeleton and disabled buttons", () => {
  render(card({ account: new Promise(() => {}) }));
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Upload Avatar" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByRole("button", { name: "Remove Avatar" })).toBeNull();
  expect(screen.getByLabelText("Upload Avatar", { selector: "input" }).getAttribute("accept")).toBe(
    "image/png,image/jpeg,image/gif,image/webp,image/avif,image/svg+xml",
  );
});

test("initials without an Avatar; a chosen image shows at once with a loader, then stays", async () => {
  let finish: (answer: ScreenAnswer) => void = () => {};
  const changeAvatar = vi.fn((form: FormData) => {
    expect((form.get("avatar") as File).name).toBe("me.svg");
    expect((form.get("avatar") as File).type).toBe("image/svg+xml");
    return new Promise<ScreenAnswer>((resolve) => (finish = resolve));
  });
  await act(async () => render(card({ changeAvatar })));
  expect(screen.getByText("AS")).toBeTruthy();
  const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
  fireEvent.click(screen.getByRole("button", { name: "Upload Avatar" }));
  expect(click).toHaveBeenCalled();
  await choose();
  expect(shown()).toContain("blob:chosen");
  expect(screen.getByRole("status").textContent).toBe("Uploading…");
  await act(async () => finish(null));
  expect(screen.getByText("Saved.")).toBeTruthy();
  expect(shown()).toContain("blob:chosen");
  // Choosing nothing changes nothing.
  await act(async () =>
    fireEvent.change(screen.getByLabelText("Upload Avatar", { selector: "input" }), { target: { files: [] } }),
  );
  expect(changeAvatar).toHaveBeenCalledOnce();
});

test("a chosen image shows at once wherever the account's Avatar is (the bar, its menu), and goes back there if refused", async () => {
  let finish: (answer: ScreenAnswer) => void = () => {};
  const changeAvatar = vi.fn(() => new Promise<ScreenAnswer>((resolve) => (finish = resolve)));
  await act(async () => render(card({ changeAvatar })));
  const bar = render(<AccountAvatar name="Ana Silva" avatarUrl={null} preview />).container;
  await choose();
  expect(shown(bar)).toContain("blob:chosen");
  await act(async () => finish({ reason: "unsafe" }));
  expect(shown(bar)).toBeNull();
});

test("a refused image goes back to what was there, with the reason", async () => {
  await act(async () => render(card({ changeAvatar: vi.fn(async () => ({ reason: "unsafe" })) })));
  await choose();
  expect(screen.getByText("That SVG has scripts or points outside itself, so it was refused.")).toBeTruthy();
  expect(shown()).toBeNull();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:chosen");
});

test("Remove takes the Avatar away at once, and brings it back if refused", async () => {
  let finish: (answer: ScreenAnswer) => void = () => {};
  const removeAvatar = vi.fn(() => new Promise<ScreenAnswer>((resolve) => (finish = resolve)));
  await act(async () =>
    render(card({ account: Promise.resolve({ name: "Ana", avatarUrl: "/avatar/a.svg" }), removeAvatar })),
  );
  expect(shown()).toContain("/avatar/a.svg");
  fireEvent.click(screen.getByRole("button", { name: "Remove Avatar" }));
  expect(shown()).toBeNull();
  expect(screen.getByRole("status").textContent).toBe("Removing…");
  await act(async () => finish({ reason: "who-knows" }));
  expect(shown()).toContain("/avatar/a.svg");
  removeAvatar.mockResolvedValueOnce(null);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Remove Avatar" })));
  expect(screen.getByText("Removed.")).toBeTruthy();
  expect(shown()).toBeNull();
});

test("what a Role prohibits (uploading, removing) is disabled up front, with why", async () => {
  await act(async () =>
    render(
      withProhibitions(
        card({ account: Promise.resolve({ name: "Ana Silva", avatarUrl: "/avatar/a.webp" }) }),
        ["avatar", "write"],
        ["avatar", "delete"],
      ),
    ),
  );
  expect(isProhibited(screen.getByRole("button", { name: "Upload Avatar" }))).toBe(true);
  expect(isProhibited(screen.getByRole("button", { name: "Remove Avatar" }))).toBe(true);
});
