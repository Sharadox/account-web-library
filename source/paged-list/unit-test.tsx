// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { usePagedList } from "@sharadox/account-web-library/paged-list";
import type { Page } from "@sharadox/account-web-library/page/type";

let visible: () => void = () => {};
beforeEach(() =>
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        visible = () => callback([{ isIntersecting: true }]);
      }
      observe() {}
      disconnect() {}
    },
  ),
);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

interface Item {
  key: string;
}
function Shown({ page, readPage }: { page?: Page<Item>; readPage?: (cursor: string) => Promise<Page<Item>> }) {
  const list = usePagedList(page, readPage, (item) => item.key);
  return (
    <div>
      <p>{list.items === undefined ? "waiting" : list.items.map(({ key }) => key).join(",")}</p>
      {list.loading && <p>loading</p>}
      {list.complete && <p>complete</p>}
      {list.sentinel}
    </div>
  );
}

const deferred = <Value,>() => {
  let resolve: (value: Value) => void = () => {};
  let reject: (error: Error) => void = () => {};
  const promise = new Promise<Value>((done, fail) => ((resolve = done), (reject = fail)));
  return { promise, resolve, reject };
};

test("shows the first page, loads the next as the list's end scrolls near, and stops after the last", async () => {
  const second = deferred<Page<Item>>();
  const readPage = vi.fn(async (cursor: string) => (cursor === "2" ? second.promise : { items: [], nextCursor: null }));
  const { rerender } = render(<Shown readPage={readPage} />);
  expect(screen.getByText("waiting")).toBeTruthy();
  rerender(<Shown page={{ items: [{ key: "a" }], nextCursor: "2" }} readPage={readPage} />);
  expect(screen.getByText("a")).toBeTruthy();
  act(() => visible());
  act(() => visible());
  expect(readPage).toHaveBeenCalledTimes(1);
  expect(screen.getByText("loading")).toBeTruthy();
  await act(async () => second.resolve({ items: [{ key: "a" }, { key: "b" }], nextCursor: "3" }));
  expect(screen.getByText("a,b")).toBeTruthy();
  await act(async () => visible());
  expect(readPage).toHaveBeenLastCalledWith("3");
  // The last page: nothing more to watch for.
  const { container } = render(<Shown page={{ items: [], nextCursor: null }} readPage={readPage} />);
  expect(container.querySelector("[aria-hidden]")).toBeNull();
});

test("a refreshed first page keeps the pages loaded after it; a failed page stops the loading", async () => {
  const failing = deferred<Page<Item>>();
  const readPage = vi.fn(() => failing.promise);
  const { rerender } = render(<Shown page={{ items: [{ key: "a" }], nextCursor: "2" }} readPage={readPage} />);
  act(() => visible());
  await act(async () => failing.reject(new Error("offline")));
  expect(screen.queryByText("loading")).toBeNull();
  expect(document.querySelector("[aria-hidden]")).toBeNull();
  rerender(<Shown page={{ items: [{ key: "z" }], nextCursor: "2" }} readPage={readPage} />);
  expect(screen.getByText("z")).toBeTruthy();
  expect(document.querySelector("[aria-hidden]")).toBeNull();
});

test("without a way to read more, the first page is all", () => {
  const { container } = render(<Shown page={{ items: [{ key: "a" }], nextCursor: "2" }} />);
  expect(container.querySelector("[aria-hidden]")).toBeNull();
});

test("complete once every page is there: never while the first is on its way or another page is left", async () => {
  const readPage = vi.fn(async () => ({ items: [{ key: "b" }], nextCursor: null }));
  const { rerender } = render(<Shown readPage={readPage} />);
  expect(screen.queryByText("complete")).toBeNull();
  rerender(<Shown page={{ items: [{ key: "a" }], nextCursor: "2" }} readPage={readPage} />);
  expect(screen.queryByText("complete")).toBeNull();
  await act(async () => visible());
  expect(screen.getByText("complete")).toBeTruthy();
  cleanup();
  render(<Shown page={{ items: [{ key: "a" }], nextCursor: null }} />);
  expect(screen.getByText("complete")).toBeTruthy();
});
