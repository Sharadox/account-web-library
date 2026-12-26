// How many Punishment Reviews, and how long a statement. Kept apart from the database's modules, which re-export them, so client pieces take them without kysely.

/** The most Punishment Reviews one Punishment can have. */
export const PUNISHMENT_REVIEW_LIMIT = 2;

/** The longest statement, in characters. */
export const PUNISHMENT_REVIEW_STATEMENT_MAXIMUM_LENGTH = 2000;
