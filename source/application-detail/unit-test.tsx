// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { stubScroll } from "@sharadox/account-web-library/test-scroll";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { ApplicationDetailPanel } from "@sharadox/account-web-library/application-detail";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const action = vi.fn(async () => null);
const page = <Item,>(items: Item[], nextCursor: string | null = null) => ({ items, nextCursor });
const reads = {
  readActionPage: vi.fn(),
  readRolePage: vi.fn(),
  readRoleMemberPage: vi.fn(),
  readPunishmentPage: vi.fn(),
  readRulePage: vi.fn(),
  readIssuedPunishmentPage: vi.fn(),
  readReturnAddressPage: vi.fn(),
};

const detail = () => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <ApplicationDetailPanel
      locale="en"
      words={{}}
      application={{
        id: "app",
        identifier: "shop",
        createdAt: "2026-12-06T10:00:00.000Z",
        actions: page([{ id: "1", identifier: "order", ways: [{ way: "read", requiresAuthentication: false }] }]),
        roles: page([{ id: "g", identifier: "index", actions: [], members: page([]) }]),
        rules: page([{ id: "r", identifier: "spam", punishments: [] }]),
        returnAddresses: page(["https://shop.example.com/back"]),
        hasSecret: true,
        languages: ["en"],
        punishments: page([{ id: "p", identifier: "ban", roleIdentifiers: [] }]),
        issuedPunishments: page([]),
      }}
      {...reads}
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
    />
  </ToastProvider>
);

test("everything an Application defines, one part under another", () => {
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <ApplicationDetailPanel
        locale="en"
        words={{}}
        application={{
          id: "app",
          identifier: "shop",
          createdAt: "2026-12-06T10:00:00.000Z",
          actions: page([{ id: "1", identifier: "order", ways: [{ way: "read", requiresAuthentication: false }] }]),
          roles: page([{ id: "g", identifier: "index", actions: [], members: page([]) }]),
          rules: page([{ id: "r", identifier: "spam", punishments: [] }]),
          returnAddresses: page(["https://shop.example.com/back"]),
          hasSecret: true,
          languages: ["en"],
          punishments: page([{ id: "p", identifier: "ban", roleIdentifiers: [] }]),
          issuedPunishments: page([]),
        }}
        {...reads}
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
      />
    </ToastProvider>,
  );
  expect(screen.getAllByRole("heading").map((heading) => heading.textContent)).toEqual([
    "Actions",
    "Roles",
    "Punishments",
    "Rules",
    "Issued Punishments",
    "Languages",
    "Return Addresses",
    "Secret",
  ]);
  expect(screen.getByText("spam · No Punishment")).toBeTruthy();
  expect(screen.getByText("https://shop.example.com/back")).toBeTruthy();
  expect(screen.getByText("A Secret is set.")).toBeTruthy();
});

test("each part loads its next page as its end scrolls near, the parts after it choosing from what is loaded", async () => {
  const scroll = stubScroll();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const next = (items: any[]) => vi.fn(async () => page(items));
  const paged = {
    readActionPage: next([{ id: "2", identifier: "refund", ways: [{ way: "write", requiresAuthentication: true }] }]),
    readRolePage: next([{ id: "g2", identifier: "staff", actions: [], members: page([]) }]),
    readRoleMemberPage: vi.fn(),
    readPunishmentPage: next([{ id: "p2", identifier: "mute", roleIdentifiers: [] }]),
    readRulePage: next([{ id: "r2", identifier: "fraud", punishments: [] }]),
    readIssuedPunishmentPage: next([
      {
        issuedPunishmentId: "i2",
        punishmentIdentifier: "ban",
        ruleIdentifier: "fraud",
        createdAt: "2026-12-06T10:00:00.000Z",
        endsAt: null,
        identifier: "ana",
        addresses: [],
        reviewCount: 0,
      },
    ]),
    readReturnAddressPage: next(["https://shop.example.com/other"]),
  };
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <ApplicationDetailPanel
        locale="en"
        words={{}}
        application={{
          id: "app",
          identifier: "shop",
          createdAt: "2026-12-06T10:00:00.000Z",
          actions: page([], "a"),
          roles: page([], "g"),
          rules: page([], "r"),
          returnAddresses: page([], "u"),
          hasSecret: false,
          languages: ["en"],
          punishments: page([], "p"),
          issuedPunishments: page([], "i"),
        }}
        {...paged}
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
      />
    </ToastProvider>,
  );
  await act(async () => scroll.reveal());
  expect(paged.readActionPage).toHaveBeenCalledWith({ applicationId: "app", cursor: "a" });
  expect(paged.readRolePage).toHaveBeenCalledWith({ applicationId: "app", cursor: "g" });
  expect(paged.readPunishmentPage).toHaveBeenCalledWith({ applicationId: "app", cursor: "p" });
  expect(paged.readRulePage).toHaveBeenCalledWith({ applicationId: "app", cursor: "r" });
  expect(paged.readIssuedPunishmentPage).toHaveBeenCalledWith({ applicationId: "app", cursor: "i" });
  expect(paged.readReturnAddressPage).toHaveBeenCalledWith({ applicationId: "app", cursor: "u" });
  expect(screen.getByText("refund")).toBeTruthy();
  expect(screen.getByText("https://shop.example.com/other")).toBeTruthy();
  expect(screen.getByText("fraud · No Punishment")).toBeTruthy();
  // The new Role chooses from the Actions loaded so far.
  expect(screen.getByRole("combobox", { name: "refund · Write" })).toBeTruthy();
});

test("every change a Role prohibits is disabled up front, with why", async () => {
  await act(async () =>
    render(
      withProhibitions(
        detail(),
        ["action", "write"],
        ["action", "delete"],
        ["role", "create"],
        ["role", "delete"],
        ["role-action", "write"],
        ["role-assignment", "create"],
        ["punishment", "create"],
        ["punishment", "delete"],
        ["rule", "write"],
        ["rule", "delete"],
        ["application-address", "create"],
        ["application-address", "delete"],
        ["application-secret", "create"],
        ["application-secret", "delete"],
        ["application-language", "write"],
        ["issued-punishment", "create"],
      ),
    ),
  );
  const controls = [
    ...screen
      .getAllByRole("button")
      .filter((button) => !button.closest("[role=tooltip]") && !button.hasAttribute("aria-describedby")),
    ...screen.getAllByRole("combobox"),
  ].filter((control) => !control.closest("dialog"));
  expect(controls.length).toBeGreaterThan(10);
  for (const control of controls)
    expect([control.textContent || control.getAttribute("aria-label"), isProhibited(control)]).toEqual([
      control.textContent || control.getAttribute("aria-label"),
      true,
    ]);
});
