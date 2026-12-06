/** Whether an account is under a Ban, until when (null: permanent), and by which Penalties (the longest first). */
export type BanState = { banned: false } | { banned: true; endsAt: Date | null; penaltyIds: string[] };
