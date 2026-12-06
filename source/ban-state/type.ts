/** Whether an account is under a Ban, until when (null: permanent), and by which Punishments (the longest first). */
export type BanState = { banned: false } | { banned: true; endsAt: Date | null; punishmentIds: string[] };
