/** What switching an Access's type came to (`access`: no such Access of the account; `access-type`: no such type). */
export type AccessTypeSet = { set: true } | { set: false; reason: "access" | "access-type" };
