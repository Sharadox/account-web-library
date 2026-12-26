// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { AccountSection } from "@sharadox/account-web-library/account-section";
import { WayRefusalProvider } from "@sharadox/account-web-library/way-refusal";

afterEach(cleanup);

test("a section of an area's page: its heading names it, its id is where jumps land", () => {
  render(
    <AccountSection id="devices" title="Devices" description="Where you're signed in.">
      <p>List</p>
    </AccountSection>,
  );
  const section = screen.getByRole("region", { name: "Devices" });
  expect(section.id).toBe("devices");
  expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Devices");
  expect(section.textContent).toContain("Where you're signed in.");
});

test("a section can go without a heading of its own (the only one on its page)", () => {
  render(
    <AccountSection id="summary" title="Summary" description="All at once." hideTitle>
      <p>List</p>
    </AccountSection>,
  );
  expect(screen.queryByRole("heading")).toBeNull();
  expect(screen.getByRole("region", { name: "Summary" })).toBeTruthy();
});

test("a section whose read the account may not do keeps its heading; a notice takes its content's place", async () => {
  render(
    <WayRefusalProvider
      locale="en"
      answers={Promise.resolve([{ actionIdentifier: "access", way: "read", allowed: false, reason: "prohibition" }])}
    >
      <AccountSection id="accesses" title="Accesses" description="Where." read={{ action: "access", way: "read" }}>
        <p>List</p>
      </AccountSection>
    </WayRefusalProvider>,
  );
  await act(async () => {});
  expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Accesses");
  expect(screen.queryByText("List")).toBeNull();
  expect(screen.getByRole("note").textContent).toBe("One of your Roles prohibits that.");
});

test("every section says what it is: a description is required beside its title", () => {
  const titled = { id: "roles", title: "Roles", children: <p>List</p> };
  // @ts-expect-error A section without a description doesn't compile.
  const missing = <AccountSection {...titled} />;
  render(missing);
  expect(screen.getByRole("region", { name: "Roles" })).toBeTruthy();
});
