// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { stubScroll } from "@sharadox/account-web-library/test-scroll";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";
import { CommunicationList } from "@sharadox/account-web-library/communication-list";
import type { CommunicationListProperties } from "@sharadox/account-web-library/communication-list/type";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const contacts = (work: boolean) => [
  { contactId: "home", address: "ana@example.com", enabled: true },
  { contactId: "work", address: "ana@work.example", enabled: work },
];
const communications = [
  { identifier: "authentication-code", required: true, application: null, contacts: contacts(true) },
  { identifier: "inactivity-warning", required: false, application: true, contacts: contacts(false) },
  { identifier: "order-shipped", required: false, application: false, contacts: null },
];

const list = (properties: Partial<CommunicationListProperties> = {}) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <CommunicationList
      locale="en"
      communications={Promise.resolve({ items: communications, nextCursor: null })}
      words={{ "authentication-code": "Authentication Codes", "inactivity-warning": "Inactivity Warnings" }}
      setCommunication={vi.fn(async () => null)}
      readCommunicationSettingPage={vi.fn()}
      {...properties}
    />
  </ToastProvider>
);

test("while the Communications are on their way: a card with a disabled switch and a skeleton", () => {
  render(list({ communications: new Promise(() => {}) }));
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
  expect((screen.getByRole("switch") as HTMLButtonElement).disabled).toBe(true);
});

test("a switch per type and per Email for each Communication; the required ones locked on", async () => {
  await act(async () => render(list()));
  const codes = screen.getByRole("group", { name: "Authentication Codes" });
  expect(within(codes).queryByRole("switch", { name: /In This Application/ })).toBeNull();
  for (const name of ["Authentication Codes: ana@example.com", "Authentication Codes: ana@work.example"]) {
    const locked = within(codes).getByRole("switch", { name }) as HTMLButtonElement;
    expect(locked.disabled).toBe(true);
    expect(locked.getAttribute("aria-checked")).toBe("true");
  }
  expect(screen.getAllByText("Always on.")).toHaveLength(1);
  const warnings = screen.getByRole("group", { name: "Inactivity Warnings" });
  expect(
    within(warnings)
      .getByRole("switch", { name: "Inactivity Warnings: In This Application" })
      .getAttribute("aria-checked"),
  ).toBe("true");
  expect(
    within(warnings)
      .getByRole("switch", { name: "Inactivity Warnings: ana@work.example" })
      .getAttribute("aria-checked"),
  ).toBe("false");
  const order = screen.getByRole("group", { name: "order-shipped" });
  expect(within(order).getAllByRole("switch")).toHaveLength(1);
});

test("flipping one shows at once and saves for its type or Email; a refusal flips it back and says why", async () => {
  const setCommunication = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ reason: "required" });
  await act(async () => render(list({ setCommunication })));
  const warnings = screen.getByRole("group", { name: "Inactivity Warnings" });
  const work = within(warnings).getByRole("switch", { name: "Inactivity Warnings: ana@work.example" });
  await act(async () => fireEvent.click(work));
  expect(setCommunication).toHaveBeenCalledWith({
    identifier: "inactivity-warning",
    type: "contact",
    contactId: "work",
    enabled: true,
  });
  expect(work.getAttribute("aria-checked")).toBe("true");
  expect(screen.getByText("Saved.")).toBeTruthy();
  const inApplication = within(warnings).getByRole("switch", { name: "Inactivity Warnings: In This Application" });
  await act(async () => fireEvent.click(inApplication));
  expect(setCommunication).toHaveBeenLastCalledWith({
    identifier: "inactivity-warning",
    type: "application",
    enabled: false,
  });
  expect(inApplication.getAttribute("aria-checked")).toBe("true");
  expect(screen.getByText("This Communication can't be turned off.")).toBeTruthy();
});

test("the next page comes as the list's end scrolls near, with a skeleton while on its way", async () => {
  const scroll = stubScroll();
  let finish: (page: { items: (typeof communications)[number][]; nextCursor: null }) => void = () => {};
  const readCommunicationSettingPage = vi.fn(
    () => new Promise<{ items: (typeof communications)[number][]; nextCursor: null }>((resolve) => (finish = resolve)),
  );
  await act(async () =>
    render(
      list({
        readCommunicationSettingPage,
        communications: Promise.resolve({ items: [communications[0]!], nextCursor: "2" }),
      }),
    ),
  );
  act(() => scroll.reveal());
  expect(readCommunicationSettingPage).toHaveBeenCalledWith("2");
  expect(screen.getAllByRole("status", { name: "Loading…" }).length).toBeGreaterThan(0);
  await act(async () => finish({ items: [communications[2]!], nextCursor: null }));
  expect(screen.getByText("order-shipped")).toBeTruthy();
  expect(screen.queryByRole("status", { name: "Loading…" })).toBeNull();
});

test("when a Role prohibits changing Communication settings, every switch is disabled up front, with why", async () => {
  await act(async () => render(withProhibitions(list(), ["communication-setting", "write"])));
  const switches = screen.getAllByRole("switch");
  expect(switches.length).toBeGreaterThan(0);
  for (const control of switches) expect(isProhibited(control)).toBe(true);
});

test("grouped by category, one card each with its title and what it is about; the account's own under Your Account, the rest under Other Communications", async () => {
  const more = [
    ...communications,
    { identifier: "quotation-sent", required: false, application: true, contacts: contacts(true) },
    { identifier: "payment-received", required: false, application: true, contacts: contacts(true) },
    { identifier: "newsletter", required: false, application: null, contacts: contacts(true) },
  ];
  await act(async () =>
    render(
      list({
        communications: Promise.resolve({ items: more, nextCursor: null }),
        words: {
          "authentication-code": "Authentication Codes",
          "inactivity-warning": "Inactivity Warnings",
          "quotation-sent": "Your Quotation",
          "payment-received": "Payment Received",
        },
        groups: [
          {
            title: "Your Work",
            description: "Quotations and payments for the work we do for you.",
            identifiers: ["payment-received", "quotation-sent", "never-sent"],
          },
        ],
        descriptions: { "quotation-sent": "When we send you a quotation to read and accept." },
      }),
    ),
  );
  const cards = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
  expect(cards).toEqual(["Your Work", "Your Account", "Other Communications"]);
  expect(screen.getByText("Quotations and payments for the work we do for you.")).toBeTruthy();
  const work = screen.getByRole("list", { name: "Your Work" });
  // In the group's order, each its own row: its name, one line saying what it is, its switches.
  expect(
    within(work)
      .getAllByRole("group")
      .map((group) => group.getAttribute("aria-label")),
  ).toEqual(["Payment Received", "Your Quotation"]);
  const quotation = within(work).getByRole("group", { name: "Your Quotation" });
  expect(within(quotation).getByText("When we send you a quotation to read and accept.")).toBeTruthy();
  expect(within(quotation).getAllByRole("switch")).toHaveLength(3);
  // The account's own Communications come with their lines, from the library.
  const account = screen.getByRole("list", { name: "Your Account" });
  expect(
    within(account)
      .getAllByRole("group")
      .map((group) => group.getAttribute("aria-label")),
  ).toEqual(["Authentication Codes", "Inactivity Warnings"]);
  expect(
    within(account).getByText("The codes that let you sign in. They are always sent, so you can always sign in."),
  ).toBeTruthy();
  const other = screen.getByRole("list", { name: "Other Communications" });
  expect(
    within(other)
      .getAllByRole("group")
      .map((group) => group.getAttribute("aria-label")),
  ).toEqual(["newsletter", "order-shipped"]);
});

test("the cards and lines in Portuguese too; a category with nothing in it shows no card", async () => {
  await act(async () =>
    render(
      list({
        locale: "pt",
        communications: Promise.resolve({ items: [communications[1]!], nextCursor: null }),
        groups: [{ title: "O Seu Trabalho", description: "Orçamentos.", identifiers: ["quotation-sent"] }],
      }),
    ),
  );
  expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual(["A Sua Conta"]);
  expect(screen.getByText("Avisos antes de eliminarmos uma Conta que não é usada há muito tempo.")).toBeTruthy();
});

test("one header row names the columns once (In This Application, then each Email); each row just its name, its line and a switch per column", async () => {
  await act(async () => render(list()));
  const card = within(screen.getByRole("list", { name: "Your Account" }).parentElement!);
  const header = card.getByTestId("communication-columns");
  // Each Email column is labelled "Email", its address on one line below (cut with an ellipsis by the stylesheet),
  // and the full address in a tip, which names the column.
  const shown = (cell: Element) =>
    (cell.textContent ?? "").replace(cell.querySelector("[role=tooltip]")?.textContent ?? "", "");
  expect(Array.from(header.children).map(shown)).toEqual([
    "",
    "In This Application",
    "Emailana@example.com",
    "Emailana@work.example",
  ]);
  for (const address of ["ana@example.com", "ana@work.example"]) {
    const column = within(header).getByRole("group", { name: address });
    const tip = within(column).getByRole("button", { name: address });
    expect(document.getElementById(tip.getAttribute("aria-describedby")!)!.textContent).toBe(address);
  }
  expect(within(header).queryByRole("group", { name: "" })).toBeNull();
  // The addresses and In This Application are written once, in the header: the switches show only short words.
  expect(card.getAllByText("ana@work.example")).toHaveLength(2); // the column's line and its tip
  expect(within(header).getAllByText("Email")).toHaveLength(2);
  expect(card.getAllByText("In This Application")).toHaveLength(1);
  const warnings = screen.getByRole("group", { name: "Inactivity Warnings" });
  expect(
    within(warnings)
      .getAllByRole("switch")
      .map((control) => control.textContent),
  ).toEqual(["Application", "Email", "Email"]);
  // A column a Communication never goes on keeps its place, empty.
  const codes = screen.getByRole("group", { name: "Authentication Codes" });
  expect(codes.querySelectorAll("[data-column]")).toHaveLength(3);
  expect(within(codes).getAllByRole("switch")).toHaveLength(2);
});

test("with several Emails, a select chooses which Email's column a phone shows; with one, none", async () => {
  await act(async () => render(list()));
  const chosen = () =>
    Array.from(screen.getByRole("group", { name: "Inactivity Warnings" }).querySelectorAll("[data-chosen]")).map(
      (cell) => cell.getAttribute("data-column"),
    );
  expect(chosen()).toEqual(["application", "home"]);
  fireEvent.click(screen.getByRole("combobox", { name: "Email Shown" }));
  await act(async () => fireEvent.click(screen.getByRole("option", { name: "ana@work.example" })));
  expect(chosen()).toEqual(["application", "work"]);
  cleanup();
  const one = communications.map((communication) => ({
    ...communication,
    contacts: communication.contacts && communication.contacts.slice(0, 1),
  }));
  await act(async () => render(list({ communications: Promise.resolve({ items: one, nextCursor: null }) })));
  expect(screen.queryByRole("combobox", { name: "Email Shown" })).toBeNull();
});

test("on a phone a column a Communication never goes on takes no room, so its switches start where the others do", async () => {
  await act(async () => render(list()));
  const order = screen.getByRole("group", { name: "order-shipped" });
  // Its Email cells are empty: on a phone (the stylesheet) an empty cell is not drawn.
  expect(
    Array.from(order.querySelectorAll("[data-column]")).filter((cell) => cell.childElementCount === 0),
  ).toHaveLength(2);
  const stylesheet = readFileSync("source/communication-list/index.module.scss", "utf8");
  expect(stylesheet).toMatch(/@media \(max-width: 560px\) \{[\s\S]*\.cell \{[\s\S]*&:empty \{\s*display: none;/);
});

test("a column's address stays on one line, cut with an ellipsis, never broken mid-word", () => {
  const stylesheet = readFileSync("source/communication-list/index.module.scss", "utf8");
  expect(stylesheet).toMatch(
    /\.address \{[^}]*white-space: nowrap;[^}]*overflow: hidden;[^}]*text-overflow: ellipsis;/,
  );
});
