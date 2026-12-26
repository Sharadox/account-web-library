// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { stubScroll } from "@sharadox/account-web-library/test-scroll";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { ApplicationList } from "@sharadox/account-web-library/application-list";
import type { ApplicationDetail, ApplicationListProperties } from "@sharadox/account-web-library/application-list/type";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

const action = vi.fn(async () => null);
const shop: ApplicationDetail = {
  id: "app",
  identifier: "shop",
  createdAt: "2026-07-01T12:05:00.000Z",
  actions: { items: [], nextCursor: null },
  roles: { items: [], nextCursor: null },
  rules: { items: [], nextCursor: null },
  returnAddresses: { items: [], nextCursor: null },
  hasSecret: false,
  languages: ["en"],
  punishments: { items: [], nextCursor: null },
  issuedPunishments: { items: [], nextCursor: null },
};

const list = (properties: Partial<ApplicationListProperties>) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <ApplicationList
      locale="en"
      applications={Promise.resolve({ items: [shop], nextCursor: null })}
      readApplicationPage={vi.fn()}
      readActionPage={vi.fn()}
      readRolePage={vi.fn()}
      readRoleMemberPage={vi.fn()}
      readPunishmentPage={vi.fn()}
      readRulePage={vi.fn()}
      readIssuedPunishmentPage={vi.fn()}
      readReturnAddressPage={vi.fn()}
      words={{ shop: "Shop" }}
      createApplication={action}
      deleteApplication={action}
      defineAction={action}
      deleteAction={action}
      createRole={action}
      deleteRole={action}
      setRoleAction={action}
      deleteRoleAction={action}
      addAccountRole={action}
      removeAccountRole={action}
      createPunishment={action}
      deletePunishment={action}
      addPunishmentRole={action}
      removePunishmentRole={action}
      defineRule={action}
      deleteRule={action}
      addReturnAddress={action}
      removeReturnAddress={action}
      setLanguages={action}
      issuePunishment={action}
      liftPunishment={action}
      createSecret={vi.fn(async () => ({ status: "created" as const, secret: "s" }))}
      removeSecret={action}
      {...properties}
    />
  </ToastProvider>
);

test("while the Applications are on their way: the description and a disabled Create Application, a skeleton", () => {
  render(list({ applications: new Promise(() => {}) }));
  expect(screen.getByText(/Applications use this Account system/)).toBeTruthy();
  expect((screen.getByRole("button", { name: "Create Application" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
});

test("each Application in its own card with its identifier, creation date and everything it defines", async () => {
  await act(async () => render(list({})));
  expect(screen.getByText("Shop")).toBeTruthy();
  expect(screen.getByText("shop · Created Jul 1, 2026, 1:05 PM")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Secret" })).toBeTruthy();
});

test("a new Application shows at once (what it defines once the page has it); deleting one is confirmed first", async () => {
  const createApplication = vi.fn(async () => null);
  const deleteApplication = vi.fn(async () => null);
  await act(async () =>
    render(
      list({ createApplication, deleteApplication, applications: Promise.resolve({ items: [], nextCursor: null }) }),
    ),
  );
  expect(screen.getByText("No Applications yet.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Create Application" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "x".repeat(101) } });
  expect(screen.getByRole("alert")).toBeTruthy();
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "blog" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(createApplication).toHaveBeenCalledWith("blog");
  expect(screen.getByText("Created.")).toBeTruthy();
  expect(screen.getByText("blog")).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Secret" })).toBeNull();
  cleanup();
  await act(async () => render(list({ deleteApplication })));
  fireEvent.click(screen.getByRole("button", { name: "Delete Shop" }));
  expect(screen.getByText("Deletes the Application with its Actions, Roles, Rules and Punishments.")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete Application" })));
  expect(deleteApplication).toHaveBeenCalledWith("app");
  expect(screen.queryByText("Shop")).toBeNull();
});

test("Applications come a page at a time as the list's end scrolls near", async () => {
  const scroll = stubScroll();
  const readApplicationPage = vi.fn(async () => ({
    items: [{ ...shop, id: "app2", identifier: "blog" }],
    nextCursor: null,
  }));
  await act(async () =>
    render(list({ readApplicationPage, applications: Promise.resolve({ items: [shop], nextCursor: "2" }) })),
  );
  await act(async () => scroll.reveal());
  expect(readApplicationPage).toHaveBeenCalledWith("2");
  expect(screen.getByText("blog")).toBeTruthy();
});

/** The refusal shown on the field, once, and as a notification. */
const expectRefusedOn = (field: HTMLElement, words: string) => {
  expect(field.getAttribute("aria-invalid")).toBe("true");
  expect(within(field.closest("form")!).getAllByText(words)).toHaveLength(1);
  const notifications = within(screen.getByRole("region", { name: "Communications" }));
  expect(notifications.getAllByRole("alert").map((alert) => alert.textContent)).toContain(words);
};

test("an Application identifier already listed still asks the server: its refusal shows on the field and as a notification", async () => {
  const createApplication = vi.fn(async () => ({ reason: "defined-identifier-taken" }));
  await act(async () => render(list({ createApplication })));
  fireEvent.click(screen.getByRole("button", { name: "Create Application" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "shop" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(createApplication).toHaveBeenCalledWith("shop");
  expectRefusedOn(
    screen.getByRole("textbox", { name: "Identifier" }),
    "That identifier is taken (capitals don't count). Try another.",
  );
});
