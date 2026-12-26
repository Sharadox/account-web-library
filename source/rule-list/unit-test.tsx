// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { stubScroll } from "@sharadox/account-web-library/test-scroll";
import { RuleList } from "@sharadox/account-web-library/rule-list";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const words = { "shop.spam": "No Spam", insults: "No Insults", "shop.mute": "Silence" };

test("while the Rules are on their way: the heading at once, a skeleton for each value", () => {
  render(
    <RuleList
      locale="en"
      applicationIdentifier="shop"
      rules={new Promise(() => {})}
      words={words}
      readRulePage={vi.fn()}
    />,
  );
  expect(screen.getByRole("heading", { name: "Rules" })).toBeTruthy();
  // Under it, what Rules are.
  expect(screen.getByRole("heading", { name: "Rules" }).nextElementSibling!.textContent).toBe(
    "What everyone here must respect, and what happens to an Account that doesn't.",
  );
  expect(screen.getAllByRole("status", { name: "Loading…" })).toHaveLength(1);
  expect(document.querySelectorAll("[aria-busy='true'] li")).toHaveLength(3);
});

test("each Rule in the Application's words, with its Punishments in the Application's words", async () => {
  await act(async () =>
    render(
      <RuleList
        locale="en"
        applicationIdentifier="shop"
        rules={Promise.resolve({
          items: [
            { id: "1", identifier: "spam", punishments: [{ identifier: "ban", seconds: 7 * 86_400 }] },
            { id: "2", identifier: "insults", punishments: [{ identifier: "ban", seconds: null }] },
            { id: "3", identifier: "late-payment", punishments: [] },
            { id: "4", identifier: "noise", punishments: [{ identifier: "mute", seconds: 3_600 }] },
          ],
          nextCursor: null,
        })}
        words={words}
        readRulePage={vi.fn()}
      />,
    ),
  );
  const items = screen.getAllByRole("listitem").map((item) => item.textContent);
  expect(items).toEqual([
    "No SpamBan for 7 days",
    "No InsultsPermanent Ban",
    "late-paymentNo Punishment",
    "noiseSilence for 1 hour",
  ]);
});

test("no Rules", async () => {
  await act(async () =>
    render(
      <RuleList
        locale="pt"
        applicationIdentifier="shop"
        rules={Promise.resolve({ items: [], nextCursor: null })}
        words={{}}
        readRulePage={vi.fn()}
      />,
    ),
  );
  expect(screen.getByText("Nenhuma Regra.")).toBeTruthy();
});

test("the next page comes as the list's end scrolls near, with a skeleton while on its way", async () => {
  const scroll = stubScroll();
  let finish: (page: {
    items: { id: string; identifier: string; punishments: [] }[];
    nextCursor: null;
  }) => void = () => {};
  const readRulePage = vi.fn(
    () =>
      new Promise<{ items: { id: string; identifier: string; punishments: [] }[]; nextCursor: null }>(
        (resolve) => (finish = resolve),
      ),
  );
  await act(async () =>
    render(
      <RuleList
        locale="en"
        applicationIdentifier="shop"
        rules={Promise.resolve({ items: [{ id: "1", identifier: "spam", punishments: [] }], nextCursor: "2" })}
        readRulePage={readRulePage}
        words={words}
      />,
    ),
  );
  act(() => scroll.reveal());
  expect(readRulePage).toHaveBeenCalledWith("2");
  expect(screen.getAllByRole("status", { name: "Loading…" }).length).toBeGreaterThan(0);
  await act(async () => finish({ items: [{ id: "2", identifier: "noise", punishments: [] }], nextCursor: null }));
  expect(screen.getByText("noise")).toBeTruthy();
  expect(screen.queryByRole("status", { name: "Loading…" })).toBeNull();
});
