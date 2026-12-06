/** The tables of kinds whose rows the code adds when first used: each a kebab-case `identifier` (a branch name for `branch`, a BCP 47 identifier for `language`), unique without regard to case. */
export type KindTable = "notification_type" | "communication" | "branch" | "file_area" | "file_thing" | "language";

/** The tables of kinds the migrations fill and the code only reads. */
export type FixedKindTable = "punishment_review_outcome" | "inactivity_warning_stage" | "punishment_type" | "file_type";
