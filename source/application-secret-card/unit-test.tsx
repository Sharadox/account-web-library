// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { ApplicationSecretCard } from "@sharadox/account-web-library/application-secret-card";
import type { ApplicationSecretCardProperties } from "@sharadox/account-web-library/application-secret-card/type";

afterEach(cleanup);

const card = (properties: Partial<ApplicationSecretCardProperties>) =>
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <ApplicationSecretCard
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{}}
        hasSecret={false}
        createSecret={vi.fn(async () => ({ status: "created" as const, secret: "s3cr3t" }))}
        removeSecret={vi.fn(async () => null)}
        {...properties}
      />
    </ToastProvider>,
  );

test("no Secret: only PKCE; a new Secret is shown once, with a copy button", async () => {
  const createSecret = vi.fn(async () => ({ status: "created" as const, secret: "s3cr3t" }));
  card({ createSecret });
  expect(screen.getByText("No Secret: only PKCE.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Remove Secret" })).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Create Secret" })));
  expect(createSecret).toHaveBeenCalledWith("app");
  expect(screen.getByText("s3cr3t")).toBeTruthy();
  expect(screen.getByText("Copy it now: it is shown only once.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Copy" })).toBeTruthy();
  expect(screen.getByText("A Secret is set.")).toBeTruthy();
  expect(screen.getByText("Secret created.")).toBeTruthy();
});

test("a refused Secret says why; removing one shows at once and comes back if refused", async () => {
  const removeSecret = vi.fn(async () => ({ reason: "owner" }));
  card({ hasSecret: true, removeSecret, createSecret: vi.fn(async () => ({ reason: "owner" })) });
  expect(screen.getByText("A Secret is set.")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Create Secret" })));
  expect(screen.queryByText("s3cr3t")).toBeNull();
  expect(screen.getByText("Only the Application's owner can do that.")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Remove Secret" })));
  expect(removeSecret).toHaveBeenCalledWith("app");
  expect(screen.getByText("A Secret is set.")).toBeTruthy();
  removeSecret.mockResolvedValueOnce(null as never);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Remove Secret" })));
  expect(screen.getByText("No Secret: only PKCE.")).toBeTruthy();
});
