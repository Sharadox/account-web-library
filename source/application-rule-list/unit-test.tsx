// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { ApplicationRuleList } from "@sharadox/account-web-library/application-rule-list";
import type { ApplicationRuleListProperties } from "@sharadox/account-web-library/application-rule-list/type";

afterEach(cleanup);

const list = (properties: Partial<ApplicationRuleListProperties>) =>
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <ApplicationRuleList
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{ "shop.spam": "No Spam" }}
        rules={[{ id: "1", identifier: "spam", punishments: [{ type: "ban", seconds: 7 * 86_400 }] }]}
        defineRule={vi.fn(async () => null)}
        deleteRule={vi.fn(async () => null)}
        {...properties}
      />
    </ToastProvider>,
  );

const choose = (option: string) => {
  fireEvent.click(screen.getByRole("combobox", { name: "Punishment" }));
  fireEvent.click(screen.getByRole("option", { name: option }));
};
const add = async (identifier: string) => {
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: identifier } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
};

test("each Rule with its Punishment; a new Rule with no Ban, a Ban of some days, or a permanent Ban", async () => {
  const defineRule = vi.fn(async () => null);
  list({ defineRule });
  expect(screen.getByText("No Spam")).toBeTruthy();
  expect(screen.getByText("spam · Ban for 7 days")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add Rule" }));
  expect(screen.queryByRole("spinbutton", { name: "Days" })).toBeNull();
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "bad\tidentifier" } });
  expect(screen.getByRole("alert")).toBeTruthy();
  await add("late-payment");
  expect(defineRule).toHaveBeenLastCalledWith({ applicationId: "app", identifier: "late-payment", punishments: [] });
  expect(screen.getByText("late-payment · No Punishment")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add Rule" }));
  choose("Ban for a Duration");
  fireEvent.change(screen.getByRole("spinbutton", { name: "Days" }), { target: { value: "3" } });
  await add("insults");
  expect(defineRule).toHaveBeenLastCalledWith({
    applicationId: "app",
    identifier: "insults",
    punishments: [{ type: "ban", seconds: 3 * 86_400 }],
  });
  expect(screen.getByText("insults · Ban for 3 days")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add Rule" }));
  choose("Ban for a Duration");
  fireEvent.change(screen.getByRole("spinbutton", { name: "Days" }), { target: { value: "" } });
  await add("rudeness");
  expect(defineRule).toHaveBeenLastCalledWith({
    applicationId: "app",
    identifier: "rudeness",
    punishments: [{ type: "ban", seconds: 86_400 }],
  });
  fireEvent.click(screen.getByRole("button", { name: "Add Rule" }));
  choose("Permanent Ban");
  await add("fraud");
  expect(defineRule).toHaveBeenLastCalledWith({
    applicationId: "app",
    identifier: "fraud",
    punishments: [{ type: "ban", seconds: null }],
  });
  expect(screen.getByText("fraud · Permanent Ban")).toBeTruthy();
});

test("deleting a Rule", async () => {
  const deleteRule = vi.fn(async () => null);
  list({ deleteRule });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete No Spam" })));
  expect(deleteRule).toHaveBeenCalledWith({ applicationId: "app", identifier: "spam" });
  expect(screen.getByText("No Rules yet.")).toBeTruthy();
});
