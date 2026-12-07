// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { stubScroll } from "@sharadox/account-web-library/test-scroll";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";
import { PunishmentReviewList } from "@sharadox/account-web-library/punishment-review-list";
import type {
  PunishmentReviewListProperties,
  PunishmentReviewView,
} from "@sharadox/account-web-library/punishment-review-list/type";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const review = (id: string, decided = false): PunishmentReviewView => ({
  id,
  issuedPunishmentId: `punishment-${id}`,
  punishmentIdentifier: "ban",
  applicationIdentifier: "shop",
  ruleIdentifier: "spam",
  identifier: id === "1" ? "ana" : null,
  statement: `Statement ${id}`,
  createdAt: "2026-07-01T12:05:00.000Z",
  decision: decided ? { outcome: "upheld", decidedAt: "2026-07-02T12:05:00.000Z" } : null,
});

const list = (properties: Partial<PunishmentReviewListProperties>) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <PunishmentReviewList
      locale="en"
      punishmentReviews={Promise.resolve({ items: [review("1"), review("2"), review("3", true)], nextCursor: null })}
      words={{ "shop.spam": "No Spam", shop: "Shop" }}
      decidePunishmentReview={vi.fn(async () => null)}
      readPunishmentReviewPage={vi.fn()}
      {...properties}
    />
  </ToastProvider>
);

test("while the Punishment Reviews are on their way: a card with skeletons and its buttons waiting", () => {
  render(list({ punishmentReviews: new Promise(() => {}) }));
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Uphold" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Lift" }) as HTMLButtonElement).disabled).toBe(true);
});

test("each review: the Rule, the Application, who, when and why; Uphold and Lift show at once, and go back if refused", async () => {
  let finish: (value: null | { reason: string }) => void = () => {};
  const decidePunishmentReview = vi.fn(() => new Promise<null | { reason: string }>((resolve) => (finish = resolve)));
  await act(async () => render(list({ decidePunishmentReview })));
  expect(screen.getAllByText("Ban · No Spam")).toHaveLength(3);
  expect(screen.getAllByText("Shop")).toHaveLength(3);
  expect(screen.getByText("@ana")).toBeTruthy();
  expect(screen.getByText("Statement 1")).toBeTruthy();
  expect(screen.getAllByText("Jul 1, 2026, 1:05 PM")).toHaveLength(3);
  expect(screen.getByText("Upheld")).toBeTruthy();
  expect(screen.getAllByRole("button", { name: "Uphold" })).toHaveLength(2);
  fireEvent.click(screen.getAllByRole("button", { name: "Uphold" })[0]!);
  expect(decidePunishmentReview).toHaveBeenCalledWith({ punishmentReviewId: "1", outcome: "upheld" });
  expect(screen.getAllByText("Upheld")).toHaveLength(2);
  await act(async () => finish({ reason: "owner" }));
  expect(screen.getAllByText("Upheld")).toHaveLength(1);
  fireEvent.click(screen.getAllByRole("button", { name: "Uphold" })[0]!);
  await act(async () => finish(null));
  expect(screen.getByText("Punishment upheld.")).toBeTruthy();
  expect(screen.getAllByText("Upheld")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Lift" }));
  expect(decidePunishmentReview).toHaveBeenLastCalledWith({ punishmentReviewId: "2", outcome: "lifted" });
  await act(async () => finish(null));
  expect(screen.queryByText("Statement 2")).toBeNull();
  expect(screen.getByText("Punishment lifted.")).toBeTruthy();
});

test("nothing to decide", async () => {
  await act(async () => render(list({ punishmentReviews: Promise.resolve({ items: [], nextCursor: null }) })));
  expect(screen.getByText("No Punishment Reviews to decide.")).toBeTruthy();
});

test("the next page comes as the list's end scrolls near, with a skeleton while on its way", async () => {
  const scroll = stubScroll();
  let finish: (page: { items: PunishmentReviewView[]; nextCursor: null }) => void = () => {};
  const readPunishmentReviewPage = vi.fn(
    () => new Promise<{ items: PunishmentReviewView[]; nextCursor: null }>((resolve) => (finish = resolve)),
  );
  await act(async () =>
    render(
      list({ readPunishmentReviewPage, punishmentReviews: Promise.resolve({ items: [review("1")], nextCursor: "2" }) }),
    ),
  );
  act(() => scroll.reveal());
  expect(readPunishmentReviewPage).toHaveBeenCalledWith("2");
  expect(screen.getAllByRole("status", { name: "Loading…" }).length).toBeGreaterThan(0);
  await act(async () => finish({ items: [review("9")], nextCursor: null }));
  expect(screen.getByText("Statement 9")).toBeTruthy();
  expect(screen.queryByRole("status", { name: "Loading…" })).toBeNull();
});

test("when a Role prohibits deciding Punishment Reviews, both decisions are disabled up front, with why", async () => {
  await act(async () =>
    render(
      withProhibitions(list({ punishmentReviews: Promise.resolve({ items: [review("r1")], nextCursor: null }) }), [
        "punishment-review-decision",
        "create",
      ]),
    ),
  );
  const decisions = screen.getAllByRole("button").filter((button) => button.getAttribute("aria-label") === null);
  expect(decisions).toHaveLength(2);
  for (const button of decisions) expect(isProhibited(button)).toBe(true);
});
