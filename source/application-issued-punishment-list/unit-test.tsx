// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { ApplicationIssuedPunishmentList } from "@sharadox/account-web-library/application-issued-punishment-list";

afterEach(cleanup);

const punishments = [
  {
    issuedPunishmentId: "p1",
    ruleIdentifier: "spam",
    punishmentIdentifier: "ban",
    createdAt: "2026-07-01T12:05:00.000Z",
    endsAt: null,
    identifier: "ana",
    addresses: [],
    reviewCount: 0,
  },
  {
    issuedPunishmentId: "p2",
    ruleIdentifier: "spam",
    punishmentIdentifier: "warning",
    createdAt: "2026-07-01T12:05:00.000Z",
    endsAt: "2026-07-08T12:05:00.000Z",
    identifier: null,
    addresses: ["bea@example.com"],
    reviewCount: 1,
  },
];

test("the Punishments it issued, whom and until when; issuing by Identifier and Rule; lifting asks first", async () => {
  const issuePunishment = vi.fn(async () => null);
  const liftPunishment = vi.fn(async () => null);
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <ApplicationIssuedPunishmentList
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{ "shop.spam": "No Spam" }}
        punishments={punishments}
        rules={[{ id: "r1", identifier: "spam", punishments: [{ identifier: "ban", seconds: null }] }]}
        issuePunishment={issuePunishment}
        liftPunishment={liftPunishment}
      />
    </ToastProvider>,
  );
  expect(screen.getByRole("heading", { name: "Issued Punishments" })).toBeTruthy();
  expect(screen.getByText("@ana · No Spam")).toBeTruthy();
  expect(screen.getByText("bea@example.com · No Spam")).toBeTruthy();
  expect(screen.getByText("Ban · permanent")).toBeTruthy();
  expect(screen.getByText("warning · until Jul 8, 2026, 1:05 PM")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Issue Punishment" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier of the Account" }), { target: { value: "carla" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(issuePunishment).toHaveBeenCalledWith({ applicationId: "app", ruleIdentifier: "spam", identifier: "carla" });
  // Shown at once with the Rule's Punishment.
  expect(screen.getByText("@carla · No Spam")).toBeTruthy();
  expect(screen.getAllByText("Ban · permanent")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Delete @ana · No Spam" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Lift This Punishment?" })));
  expect(liftPunishment).toHaveBeenCalledWith({ applicationId: "app", issuedPunishmentId: "p1" });
});

test("without Rules nothing is chosen, and none issued says so", async () => {
  const issuePunishment = vi.fn(async () => ({ reason: "none" }));
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <ApplicationIssuedPunishmentList
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{}}
        punishments={[]}
        rules={[]}
        issuePunishment={issuePunishment}
        liftPunishment={vi.fn()}
      />
    </ToastProvider>,
  );
  expect(screen.getByText("No Punishments.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Issue Punishment" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier of the Account" }), { target: { value: "dan" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(issuePunishment).toHaveBeenCalledWith({ applicationId: "app", ruleIdentifier: "", identifier: "dan" });
});
