// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ApiKeyPanel } from "@sharadox/account-web-library/api-key-panel";
import type { ApiKeyPanelProperties } from "@sharadox/account-web-library/api-key-panel/type";
import { endDialogAnimations, openDialogs, renderAccountScreen } from "@sharadox/account-web-library/test-screen";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
openDialogs();
afterEach(cleanup);

const setUp = (change: Partial<ApiKeyPanelProperties> = {}) => {
  const properties: ApiKeyPanelProperties = {
    locale: "en",
    keys: [
      {
        id: "k1",
        name: "Reports",
        scope: [{ key: "platform.job.read", text: "See jobs" }],
        createdAt: "2026-12-01T10:00:00Z",
        expiresAt: "2027-01-01T10:00:00Z",
        lastUsedAt: null,
      },
    ],
    available: [
      { key: "platform.job.read", text: "See jobs" },
      { key: "platform.job.create", text: null },
    ],
    create: vi.fn(async () => ({ status: "done" as const, key: "lpd_key_secret" })),
    revoke: vi.fn(async () => ({ status: "done" as const })),
    ...change,
  };
  const view = renderAccountScreen(<ApiKeyPanel {...properties} />);
  return { ...properties, ...view };
};
const press = (name: string) => act(async () => fireEvent.click(screen.getByRole("button", { name })));

test("an Add button before any form; the key made is shown once, to copy", async () => {
  const { create } = setUp();
  expect(screen.queryByLabelText("Name")).toBeNull();
  await press("Add");
  fireEvent.change(screen.getByLabelText(/Name/), { target: { value: " Robot " } });
  fireEvent.click(screen.getByRole("checkbox", { name: "See jobs" }));
  await press("Create Key");
  expect(create).toHaveBeenCalledWith({ name: "Robot", scope: ["platform.job.read"], days: 30 });
  const dialog = screen.getByRole("dialog", { name: "Your New Key" });
  expect(within(dialog).getByText("lpd_key_secret")).toBeTruthy();
  await act(async () => fireEvent.click(within(dialog).getAllByRole("button", { name: "Close" }).at(-1)!));
  endDialogAnimations();
  expect(screen.queryByText("lpd_key_secret")).toBeNull();
  expect(screen.queryByLabelText(/Name/)).toBeNull();
});

test("a name and something to do are needed, and a choice can be undone", async () => {
  const { create } = setUp();
  await press("Add");
  await press("Create Key");
  expect(screen.getByRole("alert").textContent).toContain("name");
  fireEvent.change(screen.getByLabelText(/Name/), { target: { value: "Robot" } });
  const box = screen.getByRole("checkbox", { name: "platform.job.create" });
  fireEvent.click(box);
  fireEvent.click(box);
  await press("Create Key");
  expect(screen.getByRole("alert").textContent).toContain("Choose");
  expect(create).not.toHaveBeenCalled();
  await press("Cancel");
  expect(screen.queryByLabelText(/Name/)).toBeNull();
});

test("a refusal is explained and the form stays", async () => {
  setUp({ create: async () => ({ status: "refused", reason: "too-many" }) });
  await press("Add");
  fireEvent.change(screen.getByLabelText(/Name/), { target: { value: "Robot" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "See jobs" }));
  await press("Create Key");
  expect(screen.getByRole("alert").textContent).toContain("as many as");
  expect(screen.getByLabelText(/Name/)).toBeTruthy();
});

test("a key is revoked, with a loader on it", async () => {
  let finish = () => {};
  const { revoke } = setUp({
    revoke: vi.fn(() => new Promise<{ status: "done" }>((resolve) => (finish = () => resolve({ status: "done" })))),
  });
  fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
  expect(revoke).toHaveBeenCalledWith("k1");
  expect(screen.getByRole("button", { name: "Removing…" })).toBeTruthy();
  await act(async () => finish());
  expect(screen.queryByRole("button", { name: "Removing…" })).toBeNull();
});

test("a used key says when, no keys says so, nothing to allow says so, and on its way shows skeletons", async () => {
  const { keys } = setUp();
  cleanup();
  setUp({ keys: [{ ...keys![0]!, lastUsedAt: "2026-12-02T10:00:00Z" }] });
  expect(screen.getByText(/Last Used/)).toBeTruthy();
  cleanup();
  setUp({ keys: [], available: [] });
  expect(screen.getByText("None yet.")).toBeTruthy();
  await press("Add");
  expect(screen.getByText(/nothing a key could do/)).toBeTruthy();
  cleanup();
  const { container } = setUp({ keys: undefined });
  expect(container.querySelector("ul[aria-busy=true]")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add" }).hasAttribute("disabled")).toBe(true);
});

test("the dialog's own close button forgets the key too", async () => {
  setUp();
  await press("Add");
  fireEvent.change(screen.getByLabelText(/Name/), { target: { value: "Robot" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "See jobs" }));
  await press("Create Key");
  const dialog = screen.getByRole("dialog", { name: "Your New Key" });
  for (const button of within(dialog).getAllByRole("button", { name: "Close" }))
    await act(async () => fireEvent.click(button));
  endDialogAnimations();
  expect(screen.queryByText("lpd_key_secret")).toBeNull();
});
