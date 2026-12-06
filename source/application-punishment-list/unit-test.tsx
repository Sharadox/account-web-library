// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { ApplicationPunishmentList } from "@sharadox/account-web-library/application-punishment-list";

afterEach(cleanup);

const punishments = [
  {
    punishmentId: "p1",
    ruleIdentifier: "spam",
    type: "ban",
    createdAt: "2026-07-01T12:05:00.000Z",
    endsAt: null,
    identifier: "ana",
    addresses: [],
    reviewCount: 0,
  },
  {
    punishmentId: "p2",
    ruleIdentifier: "spam",
    type: "warning",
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
      <ApplicationPunishmentList
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{ "shop.spam": "No Spam" }}
        punishments={punishments}
        rules={[{ id: "r1", identifier: "spam", punishments: [{ type: "ban", seconds: null }] }]}
        issuePunishment={issuePunishment}
        liftPunishment={liftPunishment}
      />
    </ToastProvider>,
  );
  expect(screen.getByRole("heading", { name: "Punishments" })).toBeTruthy();
  expect(screen.getByText("@ana · No Spam")).toBeTruthy();
  expect(screen.getByText("bea@example.com · No Spam")).toBeTruthy();
  expect(screen.getByText("Ban · permanent")).toBeTruthy();
  expect(screen.getByText("warning · until Jul 8, 2026, 1:05 PM")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Issue Punishment" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier of the Account" }), { target: { value: "carla" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(issuePunishment).toHaveBeenCalledWith({ applicationId: "app", ruleIdentifier: "spam", identifier: "carla" });
  fireEvent.click(screen.getByRole("button", { name: "Delete @ana · No Spam" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Lift This Punishment?" })));
  expect(liftPunishment).toHaveBeenCalledWith({ applicationId: "app", punishmentId: "p1" });
});

test("without Rules nothing is chosen, and none issued says so", () => {
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <ApplicationPunishmentList
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{}}
        punishments={[]}
        rules={[]}
        issuePunishment={vi.fn()}
        liftPunishment={vi.fn()}
      />
    </ToastProvider>,
  );
  expect(screen.getByText("No Punishments.")).toBeTruthy();
});
