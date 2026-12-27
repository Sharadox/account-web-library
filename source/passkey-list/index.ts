import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { readPage } from "@sharadox/account-web-library/page";
import type { Page, PageInput } from "@sharadox/account-web-library/page/type";
import type { Passkey } from "@sharadox/account-web-library/passkey-list/type";
import { readPasskeyTransports } from "@sharadox/account-web-library/passkey-transport";

/**
 * The account's passkeys, newest first, a page at a time (100 unless `limit` asks for fewer, after `cursor`, the
 * previous page's `nextCursor`), with whether each gives PRF, is Required, and its transports.
 *
 * @example
 * const { items, nextCursor } = await listPasskeys(database, { accountId });
 */
export async function listPasskeys(
  database: Kysely<AccountDatabase>,
  { accountId, ...page }: { accountId: string } & PageInput,
): Promise<Page<Passkey>> {
  const { items, nextCursor } = await readPage(
    database
      .selectFrom("passkey")
      .innerJoin(
        "device_authentication_method",
        "device_authentication_method.id",
        "passkey.device_authentication_method_id",
      )
      .innerJoin(
        "authentication_method",
        "authentication_method.id",
        "device_authentication_method.authentication_method_id",
      )
      .leftJoin("passkey_prf", "passkey_prf.passkey_id", "passkey.id")
      .leftJoin(
        "required_authentication_method",
        "required_authentication_method.authentication_method_id",
        "authentication_method.id",
      )
      .select([
        "passkey.id",
        "authentication_method.id as authentication_method_id",
        "authentication_method.created_at",
        "passkey_prf.id as prf",
        "required_authentication_method.id as required",
      ])
      .where("authentication_method.account_id", "=", accountId),
    [
      { expression: sql.ref("authentication_method.created_at"), direction: "desc", type: "timestamp" },
      { expression: sql.ref("passkey.id"), direction: "desc", type: "uuid" },
    ],
    page,
  );
  const transports = await readPasskeyTransports(
    database,
    items.map(({ id }) => id),
  );
  return {
    items: items.map((row) => ({
      authenticationMethodId: row.authentication_method_id,
      passkeyId: row.id,
      createdAt: row.created_at,
      prf: row.prf !== null,
      required: row.required !== null,
      transports: transports.get(row.id)!,
    })),
    nextCursor,
  };
}
