// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { ScopeList } from "@sharadox/account-web-library/scope-list";

afterEach(cleanup);
const items = () => screen.getAllByRole("listitem").map((item) => item.textContent);

test("says what each permission allows, in words", () => {
  render(
    <ScopeList
      locale="en"
      scope={[
        { key: "openid", text: null },
        { key: "profile", text: null },
        { key: "platform.job.read", text: "See jobs" },
        { key: "platform.job.delete", text: null },
      ]}
    />,
  );
  expect(items()).toEqual(["See your name and identifier", "See jobs", "platform.job.delete"]);
});

test("knowing who you are is said when it is all there is", () => {
  render(<ScopeList locale="pt" scope={[{ key: "openid", text: null }]} />);
  expect(items()).toEqual(["Saber qual é a sua conta"]);
});
