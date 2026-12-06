import { expect, test } from "vitest";
import { hintEmail } from "@sharadox/account-web-library/email-hint";

test("shows enough of an Email to recognize it, not to read it", () => {
  expect(hintEmail("ana.pires@gmail.com")).toBe("a•••@g•••.com");
  expect(hintEmail("b@example.co.uk")).toBe("b•••@e•••.uk");
  expect(hintEmail("c@localhost")).toBe("c•••@l•••");
});
