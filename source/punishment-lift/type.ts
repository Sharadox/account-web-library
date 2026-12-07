/** What lifting a Punishment came to (`none`: no such issued Punishment; `owner`: not the owner of its Application). */
export type PunishmentLift =
  | {
      lifted: true;
      /** Tells the punished account (`punishment-lifted`), in its bell and at its Contacts: run after the answer. */
      deliver: () => Promise<void>;
    }
  | { lifted: false; reason: "none" | "owner" };
