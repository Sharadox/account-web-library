// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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
        rules={[{ id: "1", identifier: "spam", punishments: [{ identifier: "ban", seconds: 7 * 86_400 }] }]}
        punishments={[
          { id: "p1", identifier: "ban", roleIdentifiers: ["ban"] },
          { id: "p2", identifier: "mute", roleIdentifiers: [] },
        ]}
        defineRule={vi.fn(async () => null)}
        deleteRule={vi.fn(async () => null)}
        {...properties}
      />
    </ToastProvider>,
  );

const choose = (option: string, punishment = "Ban") => {
  fireEvent.click(screen.getByRole("combobox", { name: punishment }));
  fireEvent.click(screen.getByRole("option", { name: option }));
};
const add = async (identifier: string) => {
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: identifier } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
};

test("each Rule with its Punishments; a new Rule carrying none, some for some days, or permanently", async () => {
  const defineRule = vi.fn(async () => null);
  list({ defineRule });
  expect(screen.getByText("No Spam")).toBeTruthy();
  expect(screen.getByText("spam · Ban for 7 days")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add Rule" }));
  expect(screen.queryByRole("spinbutton", { name: "Ban · Days" })).toBeNull();
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "bad\tidentifier" } });
  expect(screen.getByRole("alert")).toBeTruthy();
  await add("late-payment");
  expect(defineRule).toHaveBeenLastCalledWith({ applicationId: "app", identifier: "late-payment", punishments: [] });
  expect(screen.getByText("late-payment · No Punishment")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add Rule" }));
  choose("For a Duration");
  fireEvent.change(screen.getByRole("spinbutton", { name: "Ban · Days" }), { target: { value: "3" } });
  choose("Permanent", "mute");
  await add("insults");
  expect(defineRule).toHaveBeenLastCalledWith({
    applicationId: "app",
    identifier: "insults",
    punishments: [
      { identifier: "ban", seconds: 3 * 86_400 },
      { identifier: "mute", seconds: null },
    ],
  });
  expect(screen.getByText("insults · Ban for 3 days · Permanent mute")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add Rule" }));
  choose("For a Duration");
  fireEvent.change(screen.getByRole("spinbutton", { name: "Ban · Days" }), { target: { value: "" } });
  choose("No Punishment", "mute");
  await add("rudeness");
  expect(defineRule).toHaveBeenLastCalledWith({
    applicationId: "app",
    identifier: "rudeness",
    punishments: [{ identifier: "ban", seconds: 86_400 }],
  });
  fireEvent.click(screen.getByRole("button", { name: "Add Rule" }));
  choose("Permanent");
  await add("fraud");
  expect(defineRule).toHaveBeenLastCalledWith({
    applicationId: "app",
    identifier: "fraud",
    punishments: [{ identifier: "ban", seconds: null }],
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

/** The refusal shown on the field, once, and as a notification. */
const expectRefusedOn = (field: HTMLElement, words: string) => {
  expect(field.getAttribute("aria-invalid")).toBe("true");
  expect(within(field.closest("form")!).getAllByText(words)).toHaveLength(1);
  const notifications = within(screen.getByRole("region", { name: "Communications" }));
  expect(notifications.getAllByRole("alert").map((alert) => alert.textContent)).toContain(words);
};

test("a Rule already listed is refused on the field and as a notification, never defined again over it", async () => {
  const defineRule = vi.fn(async () => null);
  list({ defineRule });
  fireEvent.click(screen.getByRole("button", { name: "Add Rule" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "Spam" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(defineRule).not.toHaveBeenCalled();
  expectRefusedOn(
    screen.getByRole("textbox", { name: "Identifier" }),
    "That identifier is taken (capitals don't count). Try another.",
  );
});
