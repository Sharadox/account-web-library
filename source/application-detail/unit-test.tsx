// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { ApplicationDetailPanel } from "@sharadox/account-web-library/application-detail";

afterEach(cleanup);

const action = vi.fn(async () => null);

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
          actions: [{ id: "1", identifier: "order-read", requiresAuthentication: false }],
          authorizationGroups: [{ id: "g", identifier: "index", actionIdentifiers: [], members: [] }],
          rules: [{ id: "r", identifier: "spam", punishments: [] }],
          returnAddresses: ["https://shop.example.com/back"],
          hasSecret: true,
          languages: ["en"],
          punishments: [],
        }}
        defineAction={action}
        deleteAction={action}
        createAuthorizationGroup={action}
        deleteAuthorizationGroup={action}
        grantAction={action}
        revokeAction={action}
        addMember={action}
        removeMember={action}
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
    "Authorization Groups",
    "Rules",
    "Punishments",
    "Languages",
    "Return Addresses",
    "Secret",
  ]);
  expect(screen.getByText("spam · No Punishment")).toBeTruthy();
  expect(screen.getByText("https://shop.example.com/back")).toBeTruthy();
  expect(screen.getByText("A Secret is set.")).toBeTruthy();
});
