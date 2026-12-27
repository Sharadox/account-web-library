import { expect, test } from "vitest";
import { TEST_EVENT_REMINDER } from "@sharadox/account-web-library/test-communication";

test("the event reminder fixture carries only when, never what", () => {
  expect(TEST_EVENT_REMINDER.identifier).toBe("event-reminder");
  expect(Object.keys(TEST_EVENT_REMINDER.words).sort()).toEqual(["en", "pt"]);
  const shape = TEST_EVENT_REMINDER.values({ origins: [] });
  expect(shape.safeParse({ startsAt: "2027-01-04T14:00:00Z", timeZone: "UTC", allDay: false }).success).toBe(false);
});
