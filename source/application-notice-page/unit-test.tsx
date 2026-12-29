// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { ApplicationNoticePage } from "@sharadox/account-web-library/application-notice-page";

afterEach(cleanup);

test("is a page of its own: a main heading, the sentence under it and what it holds, in one column", () => {
  const { container } = render(
    <ApplicationNoticePage title="Not Open Yet" description="Only its owner can use it.">
      <p>What it holds</p>
    </ApplicationNoticePage>,
  );
  const heading = screen.getByRole("heading", { level: 1, name: "Not Open Yet" });
  const page = container.firstElementChild!;
  expect(page.tagName).toBe("SECTION");
  expect(page.getAttribute("aria-labelledby")).toBe(heading.id);
  expect(heading.id).not.toBe("");
  expect(heading.nextElementSibling?.textContent).toBe("Only its owner can use it.");
  expect(page.textContent).toContain("What it holds");
});
