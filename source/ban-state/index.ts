import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { BanState } from "@sharadox/account-web-library/ban-state/type";
import { activePunishments } from "@sharadox/account-web-library/punishment-list";

/** Permanent first, then the latest end first. */
const ending = (end: Date | null) => (end === null ? Number.POSITIVE_INFINITY : end.getTime());

/**
 * Whether an account is under an active Ban, and until when: the latest end of its Bans, or permanent if any is. A
 * banned account is confined to one screen (the countdown, Delete Account, Punishment Review, Sign Out, Add Account).
 *
 * @example
 * const ban = await banState(database, { accountId }); // { banned: true, endsAt: null, punishmentIds: […] }
 */
export async function banState(
  database: Kysely<AccountDatabase>,
  { accountId, now = Date.now() }: { accountId: string; now?: number },
): Promise<BanState> {
  const bans = (await activePunishments(database, { accountId, now }))
    .filter(({ type }) => type === "ban")
    .sort((a, b) => ending(b.endsAt) - ending(a.endsAt));
  if (bans.length === 0) return { banned: false };
  return { banned: true, endsAt: bans[0]!.endsAt, punishmentIds: bans.map(({ punishmentId }) => punishmentId) };
}
