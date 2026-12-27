// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { AuthenticationScreen } from "@sharadox/account-web-library/authentication-screen";
import type {
  AuthenticationScreenMethod,
  AuthenticationScreenProperties,
  AuthenticationScreenView,
  AuthenticationStartAnswer,
} from "@sharadox/account-web-library/authentication-screen/type";

const router = { replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const passkeyBrowser = vi.hoisted(() => ({ authenticateWithPasskey: vi.fn() }));
vi.mock("@sharadox/account-web-library/passkey-browser", () => passkeyBrowser);

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});
beforeEach(() => {
  router.replace.mockClear();
  router.refresh.mockClear();
});
afterEach(cleanup);

const later = (seconds: number) => new Date(Date.now() + seconds * 1_000).toISOString();

const email: AuthenticationScreenMethod = {
  reference: "e1",
  type: "email",
  hint: "ana@example.com",
  required: true,
  proven: false,
};
const authenticator: AuthenticationScreenMethod = {
  reference: "a1",
  type: "authenticator-application",
  hint: "",
  required: true,
  proven: false,
};
const view = (overrides: Partial<AuthenticationScreenView>): AuthenticationScreenView => ({
  ticket: "t1",
  step: "methods",
  rule: "all",
  methods: [email],
  ...overrides,
});
const sent = (method: AuthenticationScreenMethod) => ({ ...method, expiresAt: later(600), resendAt: later(60) });

const challenge = vi.fn(async () => ({
  id: "c",
  salt: "salt",
  difficulty: 1,
  expiresAt: Date.now() + 60_000,
  signature: "signed",
}));

/** Any solved proof of work from the page's challenges. */
const solution = { challenge: expect.objectContaining({ id: "c" }), nonce: expect.any(String) };

const actions = (): Omit<AuthenticationScreenProperties, "locale" | "returnAddress"> => ({
  challenge,
  start: vi.fn(async () => ({ status: "started" as const, view: view({}) })),
  requestCode: vi.fn(async () => ({
    status: "sent" as const,
    view: view({ methods: [sent(email)] }),
    expiresAt: later(600),
    resendAt: later(60),
  })),
  prove: vi.fn(async () => ({ status: "proven" as const, view: view({ step: "complete" }) })),
  complete: vi.fn(async () => ({ status: "signed-in" as const })),
  identifierAvailability: vi.fn(async () => ({ available: true as const })),
  createAccount: vi.fn(async () => ({ status: "created" as const })),
});

const authentication = (properties: Partial<AuthenticationScreenProperties>) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <AuthenticationScreen locale="en" returnAddress="/en/shop" {...actions()} {...properties} />
  </ToastProvider>
);

const paste = (text: string) =>
  fireEvent.paste(within(screen.getByRole("dialog")).getAllByRole("textbox")[0]!, {
    clipboardData: { getData: () => text },
  });

/** Picks Email, types the address and continues. */
const byEmail = async (address = "ana@example.com") => {
  fireEvent.click(screen.getByRole("button", { name: "Email" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Email" }), { target: { value: address } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Continue" })));
};

test("signed out: buttons to pick how to identify the Account, then its field; Use Another Way goes back", async () => {
  const start = vi
    .fn()
    .mockResolvedValueOnce({ status: "refused", reason: "address" })
    .mockResolvedValueOnce({ status: "started", view: view({}) });
  render(authentication({ start }));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sign In or Create Account");
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Identifier" }));
  expect(screen.getByRole("textbox", { name: "Identifier" })).toBeTruthy();
  expect(screen.getByText("@")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Use Another Way" }));
  await byEmail("nope ");
  expect(start).toHaveBeenCalledWith({ identification: { type: "email", address: "nope" }, solution });
  expect(screen.getByRole("alert").textContent).toBe("That email doesn't look right.");
  fireEvent.change(screen.getByRole("textbox", { name: "Email" }), { target: { value: "ana@example.com" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Continue" })));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Prove It's You");
  expect(screen.getByText("Prove every Authentication Method below, in any order.")).toBeTruthy();
});

test("hidden and shown again (Next.js keeps a page left, as Activity): it starts from the beginning", async () => {
  const shown = (mode: "visible" | "hidden") => <Activity mode={mode}>{authentication({})}</Activity>;
  const { rerender } = render(shown("visible"));
  await byEmail();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Prove It's You");
  await act(async () => rerender(shown("hidden")));
  await act(async () => rerender(shown("visible")));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sign In or Create Account");
  expect(screen.getByRole("button", { name: "Email" })).toBeTruthy();
});

test("an Identifier is sent without its @; a failure to start is apologized for", async () => {
  const start = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ status: "started", view: view({}) });
  render(authentication({ start }));
  fireEvent.click(screen.getByRole("button", { name: "Identifier" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: " @ana " } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Continue" })));
  expect(screen.getByRole("alert").textContent).toBe("Something went wrong. Please try again.");
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Continue" })));
  expect(start).toHaveBeenLastCalledWith({ identification: { type: "identifier", value: "ana" }, solution });
  expect(screen.getByText("ana@example.com")).toBeTruthy();
});

test("an Email gets its code only when asked; the code in a dialog with countdowns; proven, signed in and back", async () => {
  const properties = actions();
  const prove = vi
    .fn()
    .mockResolvedValueOnce({ status: "refused", reason: "incorrect" })
    .mockResolvedValueOnce({
      status: "proven",
      view: view({ step: "complete", methods: [{ ...email, proven: true }] }),
    });
  render(authentication({ ...properties, prove }));
  await byEmail();
  expect(properties.requestCode).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send Code" })));
  expect(properties.requestCode).toHaveBeenCalledWith({ ticket: "t1", reference: "e1", solution });
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByRole("heading", { name: "Check Your Email" })).toBeTruthy();
  expect(within(dialog).getByText("ana@example.com")).toBeTruthy();
  expect(within(dialog).getByText(/^Expires In \d+:\d\d$/)).toBeTruthy();
  expect(within(dialog).getByRole("button", { name: /^Send a New Code In/ })).toBeTruthy();
  // Closed, the card keeps its countdowns and a way back to the code.
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  expect(screen.getAllByText(/^Expires In \d+:\d\d$/).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "Enter Code" }));
  await act(async () => paste("111111"));
  expect(prove).toHaveBeenLastCalledWith({ ticket: "t1", reference: "e1", code: "111111", solution });
  expect(within(screen.getByRole("dialog")).getByRole("alert").textContent).toBe("That code isn't right.");
  await act(async () => paste("123456"));
  expect(properties.complete).toHaveBeenCalledWith({ ticket: "t1", solution, deleteAfterThirtyDays: false });
  expect(screen.getByText("Signed in.")).toBeTruthy();
  expect(router.replace).toHaveBeenCalledWith("/en/shop");
  expect(router.refresh).toHaveBeenCalled();
});

test("a new code from the dialog once the wait is over; refusals to send are said, the card stays", async () => {
  const properties = actions();
  const requestCode = vi
    .fn()
    .mockResolvedValueOnce({ status: "refused", reason: "rate-limit", retryAfterSeconds: 120 })
    .mockResolvedValueOnce({
      status: "sent",
      view: view({ methods: [{ ...email, expiresAt: later(600), resendAt: later(-1) }] }),
      expiresAt: later(600),
      resendAt: later(-1),
    })
    .mockResolvedValueOnce({ status: "refused", reason: "too-soon", retryAfterSeconds: 30 })
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({
      status: "sent",
      view: view({ methods: [{ ...email, expiresAt: later(600), resendAt: later(60) }] }),
      expiresAt: later(600),
      resendAt: later(60),
    });
  render(authentication({ ...properties, requestCode }));
  await byEmail();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send Code" })));
  expect(screen.getByText("Too many tries. Wait 2 minutes.")).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send Code" })));
  const dialog = screen.getByRole("dialog");
  // The dialog's own alert: the notifications show in the dialog too (above it), in their region.
  const said = () =>
    within(dialog)
      .getAllByRole("alert")
      .filter((alert) => !screen.getByRole("region", { name: "Communications" }).contains(alert))
      .map((alert) => alert.textContent);
  await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Send a New Code" })));
  expect(said()).toEqual(["A code was just sent. Wait a minute before sending another."]);
  await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Send a New Code" })));
  expect(said()).toEqual(["Something went wrong. Please try again."]);
  await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Send a New Code" })));
  expect(within(dialog).getByText("A new code is on its way.")).toBeTruthy();
  expect(within(dialog).getByRole("button", { name: /^Send a New Code In/ })).toBeTruthy();
});

test("a ticket that ran out starts again from the beginning", async () => {
  const properties = actions();
  render(
    authentication({
      ...properties,
      requestCode: vi.fn(async () => ({ status: "refused" as const, reason: "ticket" })),
    }),
  );
  await byEmail();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send Code" })));
  expect(screen.getByText("That took too long. Please start again.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Identifier" })).toBeTruthy();
});

test("with none Required, every method at once (no selector); an Authenticator Application takes a code without sending", async () => {
  const properties = actions();
  const methods = [
    { ...email, hint: "a•••@e•••.com", required: false },
    { ...authenticator, required: false },
  ];
  const prove = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ status: "refused", reason: "ticket" });
  render(
    authentication({
      ...properties,
      prove,
      start: vi.fn(async () => ({ status: "started" as const, view: view({ rule: "any", methods }) })),
    }),
  );
  await byEmail();
  expect(screen.getByText("Choose one of your Authentication Methods and prove it.")).toBeTruthy();
  // Every option shows at once, each its own card: nothing to open first.
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(screen.getAllByRole("article")).toHaveLength(2);
  expect(screen.getByText("a•••@e•••.com")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send Code" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Enter Code" }));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByText("Type the code your Authenticator Application shows.")).toBeTruthy();
  expect(within(dialog).queryByRole("button", { name: /Send a New Code/ })).toBeNull();
  await act(async () => paste("123456"));
  expect(within(dialog).getByRole("alert").textContent).toBe("Something went wrong. Please try again.");
  await act(async () => paste("654321"));
  expect(properties.requestCode).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Email" })).toBeTruthy();
});

test("an Action's Authentication: no buttons to pick, the Required methods at once, then back authenticated", async () => {
  const properties = actions();
  const prove = vi
    .fn()
    .mockResolvedValueOnce({
      status: "proven",
      view: view({
        methods: [
          { ...email, hint: "ana@example.com" },
          { ...authenticator, proven: true },
        ],
      }),
    })
    .mockResolvedValueOnce({ status: "refused", reason: "ticket" });
  const complete = vi.fn(async () => ({ status: "authenticated" as const }));
  let resolve: (value: AuthenticationStartAnswer) => void = () => {};
  const startAction = vi
    .fn()
    .mockReturnValueOnce(new Promise<AuthenticationStartAnswer>((done) => (resolve = done)))
    .mockResolvedValueOnce({ status: "started", view: view({ ticket: "t2", methods: [authenticator] }) });
  await act(async () => render(authentication({ ...properties, prove, complete, startAction })));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Authentication");
  expect(screen.getByRole("status", { name: "Loading the Authentication…" })).toBeTruthy();
  expect(startAction).toHaveBeenCalledWith({ solution });
  await act(async () => resolve({ status: "started", view: view({ methods: [email, authenticator] }) }));
  expect(screen.queryByRole("button", { name: "Identifier" })).toBeNull();
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.getByText("This Action needs an Authentication first.")).toBeTruthy();
  expect(screen.getAllByRole("article")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Enter Code" }));
  await act(async () => paste("123456"));
  expect(screen.getByText("Proven")).toBeTruthy();
  expect(complete).not.toHaveBeenCalled();
  // A ticket that ran out here starts a new Authentication for the Action, afresh.
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send Code" })));
  await act(async () => paste("123456"));
  expect(startAction).toHaveBeenCalledTimes(2);
  expect(screen.getAllByRole("article")).toHaveLength(1);
  expect(screen.queryByText("Proven")).toBeNull();
});

test("an Action's Authentication completes: authenticated, and back to where it was", async () => {
  const properties = actions();
  const complete = vi.fn(async () => ({ status: "authenticated" as const }));
  await act(async () =>
    render(
      authentication({
        ...properties,
        complete,
        startAction: async () => ({ status: "started", view: view({ methods: [authenticator] }) }),
        prove: vi.fn(async () => ({
          status: "proven" as const,
          view: view({ step: "complete", methods: [{ ...authenticator, proven: true }] }),
        })),
      }),
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Enter Code" }));
  await act(async () => paste("123456"));
  expect(complete).toHaveBeenCalledWith({ ticket: "t1", solution, deleteAfterThirtyDays: false });
  expect(screen.getByText("Authenticated.")).toBeTruthy();
  expect(router.replace).toHaveBeenCalledWith("/en/shop");
});

test("completing, refused, is said; a failure apologized for", async () => {
  const properties = actions();
  const complete = vi
    .fn()
    .mockResolvedValueOnce({ status: "refused", reason: "incomplete" })
    .mockRejectedValueOnce(new Error("offline"));
  const prove = vi.fn(async () => ({
    status: "proven" as const,
    view: view({ step: "complete", methods: [authenticator] }),
  }));
  await act(async () =>
    render(
      authentication({
        ...properties,
        complete,
        prove,
        startAction: async () => ({ status: "started", view: view({ methods: [authenticator] }) }),
      }),
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Enter Code" }));
  await act(async () => paste("123456"));
  expect(screen.getByText("Prove every Authentication Method first.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Enter Code" }));
  await act(async () => paste("123456"));
  expect(screen.getByText("Something went wrong. Please try again.")).toBeTruthy();
  expect(router.replace).not.toHaveBeenCalled();
});

test("an Email with no Account: Create Account once the Name is valid and the Identifier free", async () => {
  const properties = actions();
  const identifierAvailability = vi.fn(async ({ value }: { value: string }) =>
    value === "ana" ? { available: false as const, reason: "taken" } : { available: true as const },
  );
  const createAccount = vi
    .fn()
    .mockResolvedValueOnce({ status: "refused", reason: "identifier-taken" })
    .mockResolvedValueOnce({ status: "created" });
  render(
    authentication({
      ...properties,
      identifierAvailability,
      createAccount,
      rulesHref: "/en/rules",
      prove: vi.fn(async () => ({ status: "proven" as const, view: view({ step: "create-account" }) })),
    }),
  );
  await byEmail();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send Code" })));
  await act(async () => paste("123456"));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Create Account");
  expect(screen.getByRole("link", { name: "By creating an Account you accept the Rules." }).getAttribute("href")).toBe(
    "/en/rules",
  );
  const create = screen.getByRole("button", { name: "Create Account" }) as HTMLButtonElement;
  expect(create.disabled).toBe(true);
  fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Ana" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "a!" } });
  expect(screen.getByText("Use letters and digits, with - _ or . between them, up to 50.")).toBeTruthy();
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "@ana" } });
  expect(screen.getByText("Checking…")).toBeTruthy();
  expect(await screen.findByText("That identifier is taken. Try another.")).toBeTruthy();
  expect(identifierAvailability).toHaveBeenCalledWith({ ticket: "t1", value: "ana", solution });
  expect(create.disabled).toBe(true);
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "ana2" } });
  expect(await screen.findByText("Available.")).toBeTruthy();
  fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: " " } });
  expect(create.disabled).toBe(true);
  fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: " Ana  Silva " } });
  expect(create.disabled).toBe(false);
  await act(async () => fireEvent.click(create));
  expect(createAccount).toHaveBeenCalledWith({
    ticket: "t1",
    name: "Ana Silva",
    identifier: "ana2",
    solution,
    deleteAfterThirtyDays: false,
  });
  expect(screen.getByText("That identifier is taken. Try another.")).toBeTruthy();
  await act(async () => fireEvent.click(create));
  expect(screen.getByText("Account created.")).toBeTruthy();
  expect(router.replace).toHaveBeenCalledWith("/en/shop");
});

test("creating an Account: a failure is apologized for, a ticket that ran out starts again", async () => {
  const properties = actions();
  const createAccount = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ status: "refused", reason: "ticket" });
  const identifierAvailability = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue({ available: true });
  render(
    authentication({
      ...properties,
      createAccount,
      identifierAvailability,
      prove: vi.fn(async () => ({ status: "proven" as const, view: view({ step: "create-account" }) })),
    }),
  );
  await byEmail();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send Code" })));
  await act(async () => paste("123456"));
  expect(screen.queryByRole("link")).toBeNull();
  fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Ana" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "ana" } });
  expect(await screen.findByText("Something went wrong. Please try again.")).toBeTruthy();
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "ana3" } });
  expect(await screen.findByText("Available.")).toBeTruthy();
  const create = screen.getByRole("button", { name: "Create Account" });
  await act(async () => fireEvent.click(create));
  expect(screen.getAllByText("Something went wrong. Please try again.").length).toBeGreaterThan(0);
  await act(async () => fireEvent.click(create));
  expect(screen.getByRole("button", { name: "Email" })).toBeTruthy();
});

test("an Action's Authentication with none Required: every method at once, no selector", async () => {
  await act(async () =>
    render(
      authentication({
        startAction: async () => ({ status: "started", view: view({ rule: "any", methods: [email, authenticator] }) }),
      }),
    ),
  );
  expect(screen.getByText("Choose one of your Authentication Methods and prove it.")).toBeTruthy();
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(screen.getByRole("button", { name: "Send Code" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Enter Code" })).toBeTruthy();
});

test("an Identifier's availability that arrives after another was typed is left out", async () => {
  let answerSlow: (value: { available: false; reason: string }) => void = () => {};
  const identifierAvailability = vi.fn(({ value }: { value: string }) =>
    value === "slow"
      ? new Promise<{ available: false; reason: string }>((done) => (answerSlow = done))
      : Promise.resolve({ available: true as const }),
  );
  render(
    authentication({
      identifierAvailability,
      prove: vi.fn(async () => ({ status: "proven" as const, view: view({ step: "create-account" }) })),
    }),
  );
  await byEmail();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send Code" })));
  await act(async () => paste("123456"));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "slow" } });
  await act(async () => new Promise((done) => setTimeout(done, 450)));
  expect(identifierAvailability).toHaveBeenCalledWith({ ticket: "t1", value: "slow", solution });
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "fast" } });
  await act(async () => answerSlow({ available: false, reason: "taken" }));
  expect(screen.queryByText("That identifier is taken. Try another.")).toBeNull();
  expect(await screen.findByText("Available.")).toBeTruthy();
});

test("Sign In: an unchecked box to delete the new Access after 30 days, kept until the Access is made", async () => {
  const properties = actions();
  render(authentication(properties));
  expect(screen.queryByRole("checkbox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Email" }));
  const box = screen.getByRole("checkbox", { name: "Delete this Access after 30 days" }) as HTMLInputElement;
  expect(box.checked).toBe(false);
  fireEvent.click(box);
  fireEvent.change(screen.getByRole("textbox", { name: "Email" }), { target: { value: "ana@example.com" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Continue" })));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send Code" })));
  await act(async () => paste("123456"));
  expect(properties.complete).toHaveBeenCalledWith({ ticket: "t1", solution, deleteAfterThirtyDays: true });
});

test("Create Account: the same box, and its answer goes with the new Account's Access", async () => {
  const properties = actions();
  render(
    authentication({
      ...properties,
      prove: vi.fn(async () => ({ status: "proven" as const, view: view({ step: "create-account" }) })),
    }),
  );
  await byEmail();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send Code" })));
  await act(async () => paste("123456"));
  const box = screen.getByRole("checkbox", { name: "Delete this Access after 30 days" }) as HTMLInputElement;
  expect(box.checked).toBe(false);
  fireEvent.click(box);
  fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Ana" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "ana" } });
  expect(await screen.findByText("Available.")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Create Account" })));
  expect(properties.createAccount).toHaveBeenCalledWith({
    ticket: "t1",
    name: "Ana",
    identifier: "ana",
    solution,
    deleteAfterThirtyDays: true,
  });
});

test("every step sends its own solution, each counted once, prepared from the person's first touch, never while the page loads", async () => {
  const properties = actions();
  let count = 0;
  const challenge = vi.fn(async () => ({
    id: `c${++count}`,
    salt: "salt",
    difficulty: 1,
    expiresAt: Date.now() + 60_000,
    signature: "signed",
  }));
  render(authentication({ ...properties, challenge }));
  expect(challenge).not.toHaveBeenCalled();
  act(() => void fireEvent.pointerDown(document.body));
  expect(challenge).toHaveBeenCalledTimes(3);
  await byEmail();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send Code" })));
  await act(async () => paste("123456"));
  const used = [properties.start, properties.requestCode, properties.prove, properties.complete].map(
    (action) =>
      (vi.mocked(action).mock.calls[0]![0] as { solution: { challenge: { id: string } } }).solution.challenge.id,
  );
  expect(used).toEqual(["c1", "c2", "c3", "c4"]);
});

test("an Action's Authentication that can't start says why, and starts again on Try Again", async () => {
  const startAction = vi
    .fn()
    .mockResolvedValueOnce({ status: "refused", reason: "proof" })
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ status: "started", view: view({ methods: [authenticator] }) });
  await act(async () => render(authentication({ startAction })));
  // Said on the card and in a communication.
  expect(screen.getAllByText("Your browser didn't finish its check. Please try again.")).toHaveLength(2);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try Again" })));
  expect(screen.getAllByText("Something went wrong. Please try again.").length).toBeGreaterThan(0);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try Again" })));
  expect(screen.getAllByRole("article")).toHaveLength(1);
  expect(startAction).toHaveBeenCalledTimes(3);
});

test("an Action's Authentication left before it starts sets nothing", async () => {
  let resolve: (value: AuthenticationStartAnswer) => void = () => {};
  const startAction = vi.fn(() => new Promise<AuthenticationStartAnswer>((done) => (resolve = done)));
  const { unmount } = await act(async () => render(authentication({ startAction })));
  expect(startAction).toHaveBeenCalledOnce();
  unmount();
  await act(async () => resolve({ status: "started", view: view({}) }));
  expect(screen.queryByRole("article")).toBeNull();
});

test("while completing, the screen says to wait a moment", async () => {
  let resolve: (value: { status: "signed-in" }) => void = () => {};
  const complete = vi.fn(() => new Promise<{ status: "signed-in" }>((done) => (resolve = done)));
  render(authentication({ complete }));
  await byEmail();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send Code" })));
  await act(async () => paste("123456"));
  expect(screen.getByText("One moment…")).toBeTruthy();
  await act(async () => resolve({ status: "signed-in" }));
  expect(screen.getByText("Signed in.")).toBeTruthy();
});

// The router would fetch the other site's page data across origins first (refused by CORS), then load it anyway.
test("done, a return to another site of the domain (the application) is a plain navigation, never the router", async () => {
  const replace = vi.fn();
  vi.stubGlobal("location", { href: "https://account.example.com/en/authentication", replace });
  const complete = vi.fn(async () => ({ status: "authenticated" as const }));
  await act(async () =>
    render(
      authentication({
        returnAddress: "https://application.example.com/en/job",
        complete,
        startAction: async () => ({ status: "started", view: view({ methods: [authenticator] }) }),
        prove: vi.fn(async () => ({
          status: "proven" as const,
          view: view({ step: "complete", methods: [{ ...authenticator, proven: true }] }),
        })),
      }),
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Enter Code" }));
  await act(async () => paste("123456"));
  expect(screen.getByText("Authenticated.")).toBeTruthy();
  expect(replace).toHaveBeenCalledWith("https://application.example.com/en/job");
  expect(router.replace).not.toHaveBeenCalled();
  expect(router.refresh).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

const alerts = () =>
  screen
    .getAllByRole("alert")
    .map((alert) => alert.textContent)
    .join(" ");
const passkeyMethod: AuthenticationScreenMethod = {
  reference: "p1",
  type: "passkey",
  hint: "",
  required: true,
  proven: false,
};
const passkeyOptions = { challenge: "challenge", allowCredentials: [], userVerification: "required" as const };
const passkeyAnswer = { id: "credential", rawId: "credential", type: "public-key", response: {} };

test("Sign In With a Passkey: no Identifier, the device's answer proves it, the PRF output stays in the browser", async () => {
  const prfOutput = new Uint8Array(32).fill(7);
  passkeyBrowser.authenticateWithPasskey.mockReset().mockResolvedValue({ response: passkeyAnswer, prfOutput });
  const start = vi.fn(async () => ({
    status: "started" as const,
    view: view({ methods: [passkeyMethod], passkeyOptions }),
  }));
  const prove = vi.fn(async () => ({
    status: "proven" as const,
    view: view({ step: "complete", methods: [{ ...passkeyMethod, proven: true }] }),
    accountId: "account-1",
  }));
  const complete = vi.fn(async () => ({ status: "signed-in" as const }));
  const onPasskeyUnlock = vi.fn();
  render(authentication({ start, prove, complete, startPasskey: vi.fn(), onPasskeyUnlock }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign In With a Passkey" })));
  expect(start).toHaveBeenCalledWith({ identification: { type: "passkey" }, solution });
  expect(passkeyBrowser.authenticateWithPasskey).toHaveBeenCalledWith(passkeyOptions);
  expect(prove).toHaveBeenCalledWith({ ticket: "t1", reference: "p1", response: passkeyAnswer, solution });
  expect(JSON.stringify(prove.mock.calls)).not.toContain("7,7,7");
  expect(onPasskeyUnlock).toHaveBeenCalledWith(prfOutput, "account-1");
  expect(complete).toHaveBeenCalled();
  expect(router.replace).toHaveBeenCalled();
});

test("without passkeys set up, there's no Sign In With a Passkey; a refused start says why", async () => {
  render(authentication({}));
  expect(screen.queryByRole("button", { name: "Sign In With a Passkey" })).toBeNull();
  cleanup();
  const start = vi.fn(async () => ({ status: "refused" as const, reason: "passkey" }));
  render(authentication({ start, startPasskey: vi.fn() }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign In With a Passkey" })));
  expect(alerts()).toContain("Passkeys can't be used here.");
});

test("a listed passkey: Use Passkey asks for its options, then the device; a cancel or a refusal says so", async () => {
  passkeyBrowser.authenticateWithPasskey
    .mockReset()
    .mockRejectedValueOnce(new Error("NotAllowedError"))
    .mockResolvedValue({ response: passkeyAnswer, prfOutput: null });
  const start = vi.fn(async () => ({ status: "started" as const, view: view({ methods: [email, passkeyMethod] }) }));
  const startPasskey = vi
    .fn()
    .mockResolvedValueOnce({ status: "refused", reason: "rate-limit", retryAfterSeconds: 60 })
    .mockResolvedValue({ status: "started", options: passkeyOptions });
  const prove = vi
    .fn()
    .mockResolvedValueOnce({ status: "refused", reason: "incorrect" })
    .mockResolvedValue({ status: "proven", view: view({ methods: [email, { ...passkeyMethod, proven: true }] }) });
  const onPasskeyUnlock = vi.fn();
  render(authentication({ start, startPasskey, prove, onPasskeyUnlock }));
  fireEvent.click(screen.getByRole("button", { name: "Identifier" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "ana" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Continue" })));
  expect(screen.getByRole("heading", { name: "Passkey" })).toBeTruthy();
  expect(screen.getByText("Your fingerprint, your face or your screen lock.")).toBeTruthy();
  const use = () => act(async () => fireEvent.click(screen.getByRole("button", { name: "Use Passkey" })));
  await use();
  expect(alerts()).toContain("Too many tries. Wait 1 minute.");
  await use();
  expect(startPasskey).toHaveBeenLastCalledWith({ ticket: "t1", reference: "p1", solution });
  expect(alerts()).toContain("Your passkey didn't answer.");
  await use();
  expect(alerts()).toContain("That code isn't right.");
  await use();
  expect(prove).toHaveBeenLastCalledWith({ ticket: "t1", reference: "p1", response: passkeyAnswer, solution });
  expect(screen.getByText("Proven")).toBeTruthy();
  expect(onPasskeyUnlock).not.toHaveBeenCalled();
});

test("a listed passkey can't be used when the site offers no passkeys", async () => {
  const start = vi.fn(async () => ({ status: "started" as const, view: view({ methods: [passkeyMethod] }) }));
  render(authentication({ start }));
  fireEvent.click(screen.getByRole("button", { name: "Identifier" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "ana" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Continue" })));
  expect((screen.getByRole("button", { name: "Use Passkey" }) as HTMLButtonElement).disabled).toBe(true);
});
