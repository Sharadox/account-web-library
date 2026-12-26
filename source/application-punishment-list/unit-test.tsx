// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { ApplicationPunishmentList } from "@sharadox/account-web-library/application-punishment-list";
import type { ApplicationPunishmentListProperties } from "@sharadox/account-web-library/application-punishment-list/type";

afterEach(cleanup);

const role = (identifier: string) => ({
  id: identifier,
  identifier,
  actions: [],
  members: { items: [], nextCursor: null },
});

const list = (properties: Partial<ApplicationPunishmentListProperties> = {}) =>
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <ApplicationPunishmentList
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{ "shop.muted": "Muted" }}
        punishments={[
          { id: "p1", identifier: "ban", roleIdentifiers: ["ban"] },
          { id: "p2", identifier: "mute", roleIdentifiers: [] },
        ]}
        roles={[role("index"), role("ban"), role("muted")]}
        createPunishment={vi.fn(async () => null)}
        deletePunishment={vi.fn(async () => null)}
        addPunishmentRole={vi.fn(async () => null)}
        removePunishmentRole={vi.fn(async () => null)}
        {...properties}
      />
    </ToastProvider>,
  );

test("each Punishment with the Roles it gives (never Index); giving one shows at once, and goes back if refused", async () => {
  let finish: (value: null | { reason: string }) => void = () => {};
  const addPunishmentRole = vi.fn(() => new Promise<null | { reason: string }>((resolve) => (finish = resolve)));
  const removePunishmentRole = vi.fn(async () => null);
  list({ addPunishmentRole, removePunishmentRole });
  expect(screen.getByRole("heading", { name: "Punishments" })).toBeTruthy();
  const [ban, mute] = screen.getAllByRole("group", { name: "Roles It Gives" });
  expect(screen.getByText("Ban")).toBeTruthy();
  expect((within(ban!).getByRole("checkbox", { name: "ban" }) as HTMLInputElement).checked).toBe(true);
  expect(within(ban!).queryByRole("checkbox", { name: "index" })).toBeNull();
  const muted = within(mute!).getByRole("checkbox", { name: "Muted" }) as HTMLInputElement;
  expect(muted.checked).toBe(false);
  fireEvent.click(muted);
  expect(muted.checked).toBe(true);
  expect(muted.disabled).toBe(true);
  expect(screen.getByRole("status").textContent).toBe("Saving…");
  expect(addPunishmentRole).toHaveBeenCalledWith({
    applicationId: "app",
    punishmentIdentifier: "mute",
    roleIdentifier: "muted",
  });
  await act(async () => finish({ reason: "owner" }));
  expect(muted.checked).toBe(false);
  await act(async () => fireEvent.click(within(ban!).getByRole("checkbox", { name: "ban" })));
  expect(removePunishmentRole).toHaveBeenCalledWith({
    applicationId: "app",
    punishmentIdentifier: "ban",
    roleIdentifier: "ban",
  });
  expect(screen.getByText("Saved.")).toBeTruthy();
});

test("a new Punishment shows at once (its Roles once created); a taken or invalid identifier is refused; deleting one", async () => {
  let finish: (value: null) => void = () => {};
  const createPunishment = vi.fn(() => new Promise<null>((resolve) => (finish = resolve)));
  const deletePunishment = vi.fn(async () => null);
  list({ createPunishment, deletePunishment });
  fireEvent.click(screen.getByRole("button", { name: "Add Punishment" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "MUTE" } });
  // One already listed: the server decides, once sent.
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "x".repeat(101) } });
  expect(screen.getByRole("alert").textContent).toBe(
    "An identifier is 1 to 100 characters, without spaces at either end.",
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "jail" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(createPunishment).toHaveBeenCalledWith({ applicationId: "app", identifier: "jail" });
  expect(within(screen.getByText("jail").closest("li")!).queryByRole("group")).toBeNull();
  await act(async () => finish(null));
  expect(within(screen.getByText("jail").closest("li")!).getByRole("group")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete mute" })));
  expect(deletePunishment).toHaveBeenCalledWith({ applicationId: "app", identifier: "mute" });
  expect(screen.queryByText("mute")).toBeNull();
});

test("no Punishments yet, and no Roles to give", () => {
  list({ punishments: [] });
  expect(screen.getByText("No Punishments yet.")).toBeTruthy();
  cleanup();
  list({ roles: [role("index")] });
  expect(screen.getAllByText("No Roles yet.")).toHaveLength(2);
});

/** The refusal shown on the field, once, and as a notification. */
const expectRefusedOn = (field: HTMLElement, words: string) => {
  expect(field.getAttribute("aria-invalid")).toBe("true");
  expect(within(field.closest("form")!).getAllByText(words)).toHaveLength(1);
  const notifications = within(screen.getByRole("region", { name: "Communications" }));
  expect(notifications.getAllByRole("alert").map((alert) => alert.textContent)).toContain(words);
};

test("a Punishment identifier already listed still asks the server: its refusal shows on the field and as a notification", async () => {
  const createPunishment = vi.fn(async () => ({ reason: "defined-identifier-taken" }));
  list({ createPunishment });
  fireEvent.click(screen.getByRole("button", { name: "Add Punishment" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "MUTE" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(createPunishment).toHaveBeenCalledWith({ applicationId: "app", identifier: "MUTE" });
  expectRefusedOn(
    screen.getByRole("textbox", { name: "Identifier" }),
    "That identifier is taken (capitals don't count). Try another.",
  );
});
