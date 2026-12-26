/** A stage of inactivity warnings: how long before the deletion it warns, and the table of the accounts warned at it. */
export interface InactivityWarningStage {
  identifier: "six-months" | "three-months" | "one-month";
  monthsBeforeDeletion: number;
  table: "inactivity_warning_six_months" | "inactivity_warning_three_months" | "inactivity_warning_one_month";
}
