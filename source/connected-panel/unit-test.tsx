// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ConnectedPanel } from "@sharadox/account-web-library/connected-panel";
import { renderAccountScreen } from "@sharadox/account-web-library/test-screen";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
afterEach(cleanup);

const row = {
  id: "g1",
  client: { name: "AI Agent", trusted: false },
  scope: [{ key: "platform.job.read", text: "See jobs" }],
  createdAt: "2026-12-01T10:00:00Z",
  lastUsedAt: "2026-12-02T10:00:00Z",
  endsWithSignIn: false,
};

test("what may use the account, and taking it back with a loader on it", async () => {
  let finish = () => {};
  const disconnect = vi.fn(
    () => new Promise<{ status: "done" }>((resolve) => (finish = () => resolve({ status: "done" }))),
  );
  renderAccountScreen(
    <ConnectedPanel
      locale="en"
      connected={[
        row,
        { ...row, id: "g2", client: { name: "Platform", trusted: true }, lastUsedAt: null, endsWithSignIn: true },
      ]}
      disconnect={disconnect}
    />,
  );
  expect(screen.getByText("AI Agent")).toBeTruthy();
  expect(screen.getAllByText("See jobs")).toHaveLength(2);
  expect(screen.getByText(/Ends When You Sign Out/)).toBeTruthy();
  fireEvent.click(screen.getAllByRole("button", { name: "Disconnect" })[0]!);
  expect(disconnect).toHaveBeenCalledWith("g1");
  expect(screen.getByRole("button", { name: "Removing…" })).toBeTruthy();
  await act(async () => finish());
  expect(screen.queryByRole("button", { name: "Removing…" })).toBeNull();
});

test("nothing connected, and on its way", () => {
  renderAccountScreen(<ConnectedPanel locale="en" connected={[]} disconnect={vi.fn()} />);
  expect(screen.getByText("No application uses your account.")).toBeTruthy();
  cleanup();
  const { container } = renderAccountScreen(<ConnectedPanel locale="en" disconnect={vi.fn()} />);
  expect(container.querySelector("ul[aria-busy=true]")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});
