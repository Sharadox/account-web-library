// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { ApplicationDetailPanel } from "@sharadox/account-web-library/application-detail";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";

afterEach(cleanup);

const action = vi.fn(async () => null);

const detail = () => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <ApplicationDetailPanel
      locale="en"
      words={{}}
      application={{
        id: "app",
        identifier: "shop",
        createdAt: "2026-12-06T10:00:00.000Z",
        actions: [{ id: "1", identifier: "order", ways: [{ way: "read", requiresAuthentication: false }] }],
        roles: [{ id: "g", identifier: "index", actions: [], members: [] }],
        rules: [{ id: "r", identifier: "spam", punishments: [] }],
        returnAddresses: ["https://shop.example.com/back"],
        hasSecret: true,
        languages: ["en"],
        punishments: [{ id: "p", identifier: "ban", roleIdentifiers: [] }],
        issuedPunishments: [],
      }}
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
          actions: [{ id: "1", identifier: "order", ways: [{ way: "read", requiresAuthentication: false }] }],
          roles: [{ id: "g", identifier: "index", actions: [], members: [] }],
          rules: [{ id: "r", identifier: "spam", punishments: [] }],
          returnAddresses: ["https://shop.example.com/back"],
          hasSecret: true,
          languages: ["en"],
          punishments: [{ id: "p", identifier: "ban", roleIdentifiers: [] }],
          issuedPunishments: [],
        }}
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
