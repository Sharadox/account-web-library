/**
 * Whether an account is under a Ban in an Application, until when (null: permanent), and by which issued Punishments
 * (the longest first).
 */
export type BanState = { banned: false } | { banned: true; endsAt: Date | null; issuedPunishmentIds: string[] };
