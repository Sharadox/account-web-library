import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { BanState } from "@sharadox/account-web-library/ban-state/type";
import { activeIssuedPunishments } from "@sharadox/account-web-library/punishment-list";

/** The identifier of the Role a Ban gives (it prohibits nearly everything; see `setUpAccountApplication`). */
export const BAN_ROLE = "ban";

/** The identifier of the Punishment that bans (it gives the Ban Role). */
export const BAN_PUNISHMENT = "ban";

/** Permanent first, then the latest end first. */
const ending = (end: Date | null) => (end === null ? Number.POSITIVE_INFINITY : end.getTime());

/**
 * Whether an account is under a Ban in an Application, for its one screen: its issued Punishments in force there
 * that give the Ban Role, the latest end (or permanent if any is). What a banned account may do is only what the Ban
 * Role doesn't prohibit (`may`); this tells the site which screen to show.
 *
 * @example
 * const ban = await banState(database, { accountId, applicationId }); // { banned: true, endsAt: null, issuedPunishmentIds: […] }
 */
export async function banState(
  database: Kysely<AccountDatabase>,
  { accountId, applicationId, now = Date.now() }: { accountId: string; applicationId: string; now?: number },
): Promise<BanState> {
  const bans = (await activeIssuedPunishments(database, { accountId, applicationId, now }))
    .filter(({ roleIdentifiers }) => roleIdentifiers.some((role) => role.toLowerCase() === BAN_ROLE))
    .sort((first, second) => ending(second.endsAt) - ending(first.endsAt));
  if (bans.length === 0) return { banned: false };
  return {
    banned: true,
    endsAt: bans[0]!.endsAt,
    issuedPunishmentIds: bans.map(({ issuedPunishmentId }) => issuedPunishmentId),
  };
}
