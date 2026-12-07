import type { InactivityWarningStage } from "@sharadox/account-web-library/inactivity-warning-stage/type";

/**
 * The stages of inactivity warnings, most distant first: each a table of its own, with a row for each account warned
 * at it in its current idle period (activity deletes them).
 */
export const INACTIVITY_WARNING_STAGES: readonly InactivityWarningStage[] = [
  { identifier: "six-months", monthsBeforeDeletion: 6, table: "inactivity_warning_six_months" },
  { identifier: "three-months", monthsBeforeDeletion: 3, table: "inactivity_warning_three_months" },
  { identifier: "one-month", monthsBeforeDeletion: 1, table: "inactivity_warning_one_month" },
];
