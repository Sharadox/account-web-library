// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { DeviceScreen } from "@sharadox/account-web-library/device-screen";
import type { DeviceScreenProperties } from "@sharadox/account-web-library/device-screen/type";
import { renderAccountScreen } from "@sharadox/account-web-library/test-screen";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
afterEach(cleanup);

const asked = {
  status: "done" as const,
  client: { name: "AI Agent", trusted: false },
  scope: [{ key: "platform.job.read", text: "See jobs" }],
  address: "203.0.113.1",
  userAgent: "Robot/1.0",
};
const setUp = (change: Partial<DeviceScreenProperties> = {}) => {
  const properties: DeviceScreenProperties = {
    locale: "en",
    account: { name: "Ana Silva", identifier: "ana", pictureUrl: null },
    find: vi.fn(async () => asked),
    decide: vi.fn(async () => ({ status: "done" as const })),
    ...change,
  };
  renderAccountScreen(<DeviceScreen {...properties} />);
  return properties;
};
const press = (name: string) => act(async () => fireEvent.click(screen.getByRole("button", { name })));
const type = (value: string) => fireEvent.change(screen.getByLabelText("Code"), { target: { value } });

test("type the code, see who asks, from where and for what, then allow", async () => {
  const { find, decide } = setUp();
  type("bcdf-ghjk");
  await press("Continue");
  expect(find).toHaveBeenCalledWith("bcdf-ghjk");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Allow AI Agent to Use Your Account?");
  for (const text of ["203.0.113.1", "Robot/1.0", "See jobs", "@ana"]) expect(screen.getByText(text)).toBeTruthy();
  expect(screen.getByText(/isn't one of our applications/)).toBeTruthy();
  await press("Allow");
  expect(decide).toHaveBeenCalledWith("bcdf-ghjk", true);
  expect(screen.getByRole("status").textContent).toContain("Go back to the program");
});

test("refusing says so", async () => {
  const { decide } = setUp();
  type("BCDFGHJK");
  await press("Continue");
  await press("Don't Allow");
  expect(decide).toHaveBeenCalledWith("BCDFGHJK", false);
  expect(screen.getByRole("status").textContent).toContain("Nothing was allowed");
});

test("a code from the address is only filled in: the person still continues", () => {
  const { find } = setUp({ code: "BCDF-GHJK" });
  expect((screen.getByLabelText("Code") as HTMLInputElement).value).toBe("BCDF-GHJK");
  expect(find).not.toHaveBeenCalled();
});

test("a wrong code is explained, and can be typed again", async () => {
  setUp({ find: async () => ({ status: "refused", reason: "device-code" }) });
  type("x");
  await press("Continue");
  expect(screen.getByText(/isn't waiting/)).toBeTruthy();
  expect(screen.getByLabelText("Code")).toBeTruthy();
});

test("an empty code is asked for, and a decision that came too late is explained", async () => {
  const { find } = setUp({ decide: async () => ({ status: "refused", reason: "device-code" }) });
  await press("Continue");
  expect(find).not.toHaveBeenCalled();
  type("BCDFGHJK");
  await press("Continue");
  await press("Allow");
  expect(screen.getByRole("alert").textContent).toContain("isn't waiting");
});

test("a program of ours, from nowhere known, speaks Portuguese", async () => {
  setUp({
    locale: "pt",
    find: async () => ({ ...asked, client: { name: "App", trusted: true }, address: null, userAgent: null }),
  });
  fireEvent.change(screen.getByLabelText("Código"), { target: { value: "B" } });
  await press("Continuar");
  expect(screen.queryByText(/não é uma das nossas/)).toBeNull();
  expect(screen.queryByText(/203/)).toBeNull();
});
