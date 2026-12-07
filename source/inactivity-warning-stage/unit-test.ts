import { expect, test } from "vitest";
import { INACTIVITY_WARNING_STAGES } from "@sharadox/account-web-library/inactivity-warning-stage";

test("warnings 6, 3 and 1 months before the deletion, most distant first, each stage a table of its own", () => {
  expect(INACTIVITY_WARNING_STAGES).toEqual([
    { identifier: "six-months", monthsBeforeDeletion: 6, table: "inactivity_warning_six_months" },
    { identifier: "three-months", monthsBeforeDeletion: 3, table: "inactivity_warning_three_months" },
    { identifier: "one-month", monthsBeforeDeletion: 1, table: "inactivity_warning_one_month" },
  ]);
});
