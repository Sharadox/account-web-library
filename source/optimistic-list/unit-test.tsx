// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";

afterEach(cleanup);

interface Item {
  key: string;
}
let list: ReturnType<typeof useOptimisticList<Item>>;
function Shown({ base }: { base: Item[] }) {
  list = useOptimisticList(base, (item) => item.key);
  return <p>{list.items.map(({ item, pending }) => `${item.key}${pending ? "…" : ""}`).join(",")}</p>;
}

const deferred = () => {
  let resolve: (value: boolean) => void = () => {};
  const promise = new Promise<boolean>((done) => (resolve = done));
  return { promise, resolve };
};

test("an added item shows at once with a loader, stays once done, and goes back when refused", async () => {
  const { rerender } = render(<Shown base={[{ key: "a" }]} />);
  const first = deferred();
  act(() => void list.add({ key: "b" }, () => first.promise));
  expect(screen.getByText("a,b…")).toBeTruthy();
  await act(async () => first.resolve(true));
  expect(screen.getByText("a,b")).toBeTruthy();
  // The page's own list arrives with it: shown once.
  rerender(<Shown base={[{ key: "a" }, { key: "b" }]} />);
  expect(screen.getByText("a,b")).toBeTruthy();
  const second = deferred();
  act(() => void list.add({ key: "c" }, () => second.promise));
  await act(async () => second.resolve(false));
  expect(screen.getByText("a,b")).toBeTruthy();
  // Already there: nothing is added twice.
  await act(async () => void (await list.add({ key: "a" }, async () => true)));
  expect(screen.getByText("a,b")).toBeTruthy();
});

test("removing marks the item with a loader, then it goes; refused, it comes back", async () => {
  const { rerender } = render(<Shown base={[{ key: "a" }, { key: "b" }]} />);
  const first = deferred();
  act(() => void list.remove("a", () => first.promise));
  expect(screen.getByText("a…,b")).toBeTruthy();
  await act(async () => first.resolve(false));
  expect(screen.getByText("a,b")).toBeTruthy();
  await act(async () => void (await list.remove("b", async () => true)));
  expect(screen.getByText("a")).toBeTruthy();
  rerender(<Shown base={[{ key: "a" }]} />);
  expect(screen.getByText("a")).toBeTruthy();
  // A pending addition removed: it goes too.
  await act(async () => void (await list.add({ key: "c" }, async () => true)));
  await act(async () => void (await list.remove("c", async () => true)));
  expect(screen.getByText("a")).toBeTruthy();
});
