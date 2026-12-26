/**
 * The tables of rows the code adds by identifier when first used: Communications (definitions, by kebab-case
 * identifier) and branches (a git branch's name), each unique without regard to case. Types are never such rows: each
 * type value is a table of its own.
 */
export type IdentifierRowTable = "communication" | "branch";
