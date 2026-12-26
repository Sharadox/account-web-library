import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";

/** WebAuthn's transports (`AuthenticatorTransport`), each a presence table `passkey_transport_<transport>`. */
export const PASSKEY_TRANSPORTS = ["ble", "cable", "hybrid", "internal", "nfc", "smart-card", "usb"] as const;

/** One of WebAuthn's transports. */
export type PasskeyTransport = (typeof PASSKEY_TRANSPORTS)[number];

const table = (transport: PasskeyTransport) =>
  `passkey_transport_${transport.replace("-", "_")}` as "passkey_transport_usb";

/**
 * Records the transports a browser reported for a passkey (hints for the next sign-in); unknown ones are left out.
 *
 * @example
 * await addPasskeyTransports(transaction, passkeyId, response.response.transports ?? []);
 */
export async function addPasskeyTransports(
  database: Kysely<AccountDatabase>,
  passkeyId: string,
  transports: readonly string[],
): Promise<void> {
  for (const transport of PASSKEY_TRANSPORTS.filter((known) => transports.includes(known)))
    await database.insertInto(table(transport)).values({ passkey_id: passkeyId }).execute();
}

/**
 * The transports of each passkey, in WebAuthn's order, by passkey id.
 *
 * @example
 * const transports = await readPasskeyTransports(database, [passkeyId]); // Map { passkeyId => ["internal"] }
 */
export async function readPasskeyTransports(
  database: Kysely<AccountDatabase>,
  passkeyIds: readonly string[],
): Promise<Map<string, PasskeyTransport[]>> {
  const found = new Map<string, PasskeyTransport[]>(passkeyIds.map((id) => [id, []]));
  if (passkeyIds.length === 0) return found;
  const { rows } = await sql<{ passkey_id: string; transport: PasskeyTransport }>`${sql.join(
    PASSKEY_TRANSPORTS.map(
      (transport) =>
        sql`select passkey_id, ${transport}::text as transport from ${sql.table(table(transport))}
          where passkey_id in (${sql.join(passkeyIds)})`,
    ),
    sql` union all `,
  )}`.execute(database);
  for (const transport of PASSKEY_TRANSPORTS)
    for (const row of rows) if (row.transport === transport) found.get(row.passkey_id)!.push(transport);
  return found;
}
