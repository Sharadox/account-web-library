/** How a database stands against the account system's migrations, each named `<library>/<migration>`. */
export interface AccountSystemMigrationState {
  /** Migrations this code has that the database hasn't applied yet, in the order they would run. */
  pending: string[];
  /** Migrations the database applied that this code doesn't know (a newer branch applied them). */
  unknown: string[];
}
