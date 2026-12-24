// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { stubScroll } from "@sharadox/account-web-library/test-scroll";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";
import { EmailList } from "@sharadox/account-web-library/email-list";
import type { EmailListProperties, ListedEmail } from "@sharadox/account-web-library/email-list/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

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

const ana: ListedEmail = {
  authenticationMethodId: "m1",
  contactId: "c1",
  address: "ana@example.com",
  required: true,
  createdAt: "2026-07-01T12:05:00.000Z",
};
const work: ListedEmail = {
  ...ana,
  authenticationMethodId: "m2",
  contactId: "c2",
  address: "ana@work.example",
  required: false,
};

const challenge = vi.fn(async () => ({
  id: "c",
  salt: "s",
  difficulty: 1,
  expiresAt: Date.now() + 60_000,
  signature: "x",
}));

const list = (properties: Partial<EmailListProperties>) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <EmailList
      locale="en"
      emails={Promise.resolve({ items: [ana, work], nextCursor: null })}
      challenge={challenge}
      requestEmail={vi.fn(async () => ({
        status: "sent" as const,
        contactId: "c3",
        expiresAt: "2099-01-01T00:10:00.000Z",
        resendAt: "2000-01-01T00:00:00.000Z",
      }))}
      confirmEmail={vi.fn(async () => null)}
      removeEmail={vi.fn(async () => null)}
      setRequired={vi.fn(async () => null)}
      readEmailPage={vi.fn()}
      {...properties}
    />
  </ToastProvider>
);

const paste = (text: string) =>
  fireEvent.paste(
    screen.getAllByRole("textbox", { hidden: true }).find((box) => box.getAttribute("inputmode") === "numeric")!,
    {
      clipboardData: { getData: () => text },
    },
  );

test("while the Emails are on their way: a card of skeletons with its switch and buttons disabled", () => {
  render(list({ emails: new Promise(() => {}) }));
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Add Email" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("switch", { name: "Required" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Remove" }) as HTMLButtonElement).disabled).toBe(true);
});

test("one card per Email: its address, when it was added, a Required switch that flips back if refused", async () => {
  const setRequired = vi.fn(async (): Promise<ScreenAnswer> => ({ reason: "who-knows" }));
  await act(async () => render(list({ setRequired })));
  const cards = screen.getAllByRole("listitem");
  expect(cards).toHaveLength(2);
  expect(cards[0]!.textContent).toContain("ana@example.com");
  expect(cards[0]!.textContent).toContain("Jul 1, 2026, 1:05 PM");
  const required = within(cards[1]!).getByRole("switch", { name: "Required" });
  expect(required.getAttribute("aria-checked")).toBe("false");
  await act(async () => fireEvent.click(required));
  expect(setRequired).toHaveBeenCalledWith({ authenticationMethodId: "m2", required: true });
  expect(required.getAttribute("aria-checked")).toBe("false");
  expect(screen.getByText("Something went wrong. Please try again.")).toBeTruthy();
});

test("Remove takes the Email away at once; refused (the last one), it comes back", async () => {
  let finish: (answer: ScreenAnswer) => void = () => {};
  const removeEmail = vi.fn(() => new Promise<ScreenAnswer>((resolve) => (finish = resolve)));
  await act(async () => render(list({ removeEmail })));
  fireEvent.click(within(screen.getAllByRole("listitem")[1]!).getByRole("button", { name: "Remove" }));
  expect(removeEmail).toHaveBeenCalledWith("c2");
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  await act(async () => finish({ reason: "last" }));
  expect(screen.getByText("Your last Email can't be removed.")).toBeTruthy();
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  removeEmail.mockResolvedValueOnce(null);
  await act(async () =>
    fireEvent.click(within(screen.getAllByRole("listitem")[1]!).getByRole("button", { name: "Remove" })),
  );
  expect(screen.getByText("Removed.")).toBeTruthy();
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
});

test("Add Email: the address, then its code in the dialog with its countdowns; the new Email shows at once", async () => {
  const requestEmail = vi.fn().mockResolvedValueOnce({ reason: "contact-taken" }).mockResolvedValue({
    status: "sent",
    contactId: "c3",
    expiresAt: "2099-01-01T00:10:00.000Z",
    resendAt: "2000-01-01T00:00:00.000Z",
  });
  const confirmEmail = vi.fn(async ({ code }: { code: string }): Promise<ScreenAnswer> =>
    code === "111111" ? { reason: "incorrect" } : null,
  );
  await act(async () =>
    render(list({ requestEmail, confirmEmail, emails: Promise.resolve({ items: [ana], nextCursor: null }) })),
  );
  fireEvent.click(screen.getByRole("button", { name: "Add Email" }));
  const field = screen.getByRole("textbox", { name: "Email" });
  fireEvent.change(field, { target: { value: "taken@example.com" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(requestEmail).toHaveBeenCalledWith({
    address: "taken@example.com",
    solution: { challenge: expect.objectContaining({ id: "c" }), nonce: expect.any(String) },
  });
  expect(screen.getAllByText("That email belongs to another account.")).toHaveLength(2);
  fireEvent.change(field, { target: { value: "new@example.com" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(screen.getByRole("heading", { name: "Check Your Email" })).toBeTruthy();
  expect(screen.getByText("new@example.com")).toBeTruthy();
  expect(screen.getByText(/^Expires In/)).toBeTruthy();
  // A new code, at once (its wait is over).
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send a New Code" })));
  expect(requestEmail).toHaveBeenCalledTimes(3);
  await act(async () => paste("111111"));
  expect(screen.getByText("That code isn't right.")).toBeTruthy();
  await act(async () => paste("123456"));
  expect(confirmEmail).toHaveBeenLastCalledWith({ contactId: "c3", code: "123456", required: false });
  expect(screen.getByText("Added.")).toBeTruthy();
  const cards = screen.getAllByRole("listitem");
  expect(cards).toHaveLength(2);
  expect(cards[1]!.textContent).toContain("new@example.com");
  expect(cards[1]!.textContent).toContain("Saving…");
  expect(screen.queryByRole("textbox", { name: "Email" })).toBeNull();
});

test("a refused new code says why in the dialog; Cancel closes the form; closing the dialog keeps it", async () => {
  const requestEmail = vi
    .fn()
    .mockResolvedValueOnce({
      status: "sent",
      contactId: "c3",
      expiresAt: "2099-01-01T00:10:00.000Z",
      resendAt: "2000-01-01T00:00:00.000Z",
    })
    .mockResolvedValue({ reason: "rate-limit", retryAfterSeconds: 120 });
  await act(async () => render(list({ requestEmail })));
  fireEvent.click(screen.getByRole("button", { name: "Add Email" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Email" }), { target: { value: "new@example.com" } });
  await act(async () => fireEvent.submit(screen.getByRole("textbox", { name: "Email" }).closest("form")!));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send a New Code" })));
  expect(screen.getByText("Too many tries. Wait 2 minutes.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.getByRole("textbox", { name: "Email" })).toBeTruthy();
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Email" }), { key: "a" });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("textbox", { name: "Email" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Add Email" }));
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Email" }), { key: "Escape" });
  expect(screen.queryByRole("textbox", { name: "Email" })).toBeNull();
});

test("the last Email can't be removed: Remove disabled, with a tip saying to keep one (more pages left: allowed)", async () => {
  const keep = "You Must Keep at Least One Contact Authentication Method";
  await act(async () => render(list({ emails: Promise.resolve({ items: [ana], nextCursor: null }) })));
  expect((screen.getByRole("button", { name: "Remove" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByRole("tooltip", { hidden: true }).textContent).toBe(keep);
  cleanup();
  stubScroll();
  await act(async () => render(list({ emails: Promise.resolve({ items: [ana], nextCursor: "2" }) })));
  expect((screen.getByRole("button", { name: "Remove" }) as HTMLButtonElement).disabled).toBe(false);
  cleanup();
  // One of two going: the other is the last one now.
  await act(async () => render(list({ removeEmail: () => new Promise(() => {}) })));
  fireEvent.click(within(screen.getAllByRole("listitem")[1]!).getByRole("button", { name: "Remove" }));
  expect((screen.getByRole("button", { name: "Remove" }) as HTMLButtonElement).disabled).toBe(true);
});

test("the next page comes as the list's end scrolls near, with a skeleton while on its way", async () => {
  const scroll = stubScroll();
  let finish: (page: { items: ListedEmail[]; nextCursor: null }) => void = () => {};
  const readEmailPage = vi.fn(
    () => new Promise<{ items: ListedEmail[]; nextCursor: null }>((resolve) => (finish = resolve)),
  );
  await act(async () => render(list({ readEmailPage, emails: Promise.resolve({ items: [ana], nextCursor: "2" }) })));
  act(() => scroll.reveal());
  expect(readEmailPage).toHaveBeenCalledWith("2");
  expect(screen.getAllByRole("status", { name: "Loading…" }).length).toBeGreaterThan(0);
  await act(async () => finish({ items: [work], nextCursor: null }));
  expect(screen.getByText("ana@work.example")).toBeTruthy();
  expect(screen.queryByRole("status", { name: "Loading…" })).toBeNull();
});

test("what a Role prohibits (adding, removing, requiring) is disabled up front, with why", async () => {
  await act(async () =>
    render(
      withProhibitions(
        list({}),
        ["contact", "create"],
        ["contact", "delete"],
        ["authentication-method-requirement", "write"],
      ),
    ),
  );
  expect(isProhibited(screen.getByRole("button", { name: "Add Email" }))).toBe(true);
  for (const button of screen.getAllByRole("button", { name: "Remove" })) expect(isProhibited(button)).toBe(true);
  for (const control of screen.getAllByRole("switch")) expect(isProhibited(control)).toBe(true);
});

/** The refusal shown on the field, once, and as a notification. */
const expectRefusedOn = (field: HTMLElement, words: string) => {
  expect(field.getAttribute("aria-invalid")).toBe("true");
  expect(within(field.closest("form")!).getAllByText(words)).toHaveLength(1);
  const notifications = within(screen.getByRole("region", { name: "Communications" }));
  expect(notifications.getAllByRole("alert").map((alert) => alert.textContent)).toContain(words);
};

test("an Email refused (already on an account) shows on its field and as a notification", async () => {
  const requestEmail = vi.fn(async () => ({ reason: "already" }));
  await act(async () => render(list({ requestEmail, emails: Promise.resolve({ items: [ana], nextCursor: null }) })));
  fireEvent.click(screen.getByRole("button", { name: "Add Email" }));
  const field = screen.getByRole("textbox", { name: "Email" });
  fireEvent.change(field, { target: { value: "ana@example.com" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expectRefusedOn(field, "That email is already on your account.");
});
