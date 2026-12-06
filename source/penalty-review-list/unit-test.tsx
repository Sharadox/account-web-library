// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { PenaltyReviewList } from "@sharadox/account-web-library/penalty-review-list";
import type {
  PenaltyReviewListProperties,
  PenaltyReviewView,
} from "@sharadox/account-web-library/penalty-review-list/type";

afterEach(cleanup);

const review = (id: string, decided = false): PenaltyReviewView => ({
  id,
  penaltyId: `penalty-${id}`,
  applicationKey: "shop",
  ruleKey: "spam",
  identifier: id === "1" ? "ana" : null,
  statement: `Statement ${id}`,
  createdAt: "2026-07-01T12:05:00.000Z",
  decision: decided ? { outcome: "upheld", decidedAt: "2026-07-02T12:05:00.000Z" } : null,
});

const list = (properties: Partial<PenaltyReviewListProperties>) => (
  <ToastProvider label="Notifications" dismissLabel="Dismiss">
    <PenaltyReviewList
      locale="en"
      penaltyReviews={Promise.resolve([review("1"), review("2"), review("3", true)])}
      words={{ "shop.spam": "No Spam", shop: "Shop" }}
      decidePenaltyReview={vi.fn(async () => null)}
      {...properties}
    />
  </ToastProvider>
);

test("while the Penalty Reviews are on their way: a card with skeletons and its buttons waiting", () => {
  render(list({ penaltyReviews: new Promise(() => {}) }));
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Uphold" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Lift" }) as HTMLButtonElement).disabled).toBe(true);
});

test("each review: the Rule, the Application, who, when and why; Uphold and Lift show at once, and go back if refused", async () => {
  let finish: (value: null | { reason: string }) => void = () => {};
  const decidePenaltyReview = vi.fn(() => new Promise<null | { reason: string }>((resolve) => (finish = resolve)));
  await act(async () => render(list({ decidePenaltyReview })));
  expect(screen.getAllByText("No Spam")).toHaveLength(3);
  expect(screen.getAllByText("Shop")).toHaveLength(3);
  expect(screen.getByText("@ana")).toBeTruthy();
  expect(screen.getByText("Statement 1")).toBeTruthy();
  expect(screen.getAllByText("1 Jul 2026, 13:05")).toHaveLength(3);
  expect(screen.getByText("Upheld")).toBeTruthy();
  expect(screen.getAllByRole("button", { name: "Uphold" })).toHaveLength(2);
  fireEvent.click(screen.getAllByRole("button", { name: "Uphold" })[0]!);
  expect(decidePenaltyReview).toHaveBeenCalledWith({ penaltyReviewId: "1", outcome: "upheld" });
  expect(screen.getAllByText("Upheld")).toHaveLength(2);
  await act(async () => finish({ reason: "owner" }));
  expect(screen.getAllByText("Upheld")).toHaveLength(1);
  fireEvent.click(screen.getAllByRole("button", { name: "Uphold" })[0]!);
  await act(async () => finish(null));
  expect(screen.getByText("Penalty upheld.")).toBeTruthy();
  expect(screen.getAllByText("Upheld")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Lift" }));
  expect(decidePenaltyReview).toHaveBeenLastCalledWith({ penaltyReviewId: "2", outcome: "lifted" });
  await act(async () => finish(null));
  expect(screen.queryByText("Statement 2")).toBeNull();
  expect(screen.getByText("Penalty lifted.")).toBeTruthy();
});

test("nothing to decide", async () => {
  await act(async () => render(list({ penaltyReviews: Promise.resolve([]) })));
  expect(screen.getByText("No Penalty Reviews to decide.")).toBeTruthy();
});
