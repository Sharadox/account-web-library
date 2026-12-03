import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { LogoutRequest } from "@sharadox/account-web-library/logout-request/type";

const STATE_LENGTH = 500;

/**
 * Reads a client's request to sign a person out: which client, and where to go afterwards, only ever one of its own
 * addresses, exactly. It proves nothing, so ask the person before signing anyone out.
 *
 * @example
 * const { client, address } = await readLogoutRequest(database, new URL(request.url).searchParams);
 */
export async function readLogoutRequest(
  database: Kysely<AccountDatabase>,
  fields: URLSearchParams,
): Promise<LogoutRequest> {
  const key = fields.get("client_id");
  const client = key
    ? await database.selectFrom("client").select(["id", "key", "name"]).where("key", "=", key).executeTakeFirst()
    : undefined;
  if (!client) return { client: null, address: null };
  const named = { key: client.key, name: client.name };
  const wanted = fields.get("post_logout_redirect_uri");
  const state = fields.get("state");
  const repeated = [...new Set(fields.keys())].some((name) => fields.getAll(name).length > 1);
  if (!wanted || repeated || (state !== null && state.length > STATE_LENGTH)) return { client: named, address: null };
  const own = await database
    .selectFrom("client_address")
    .select("value")
    .where("client_id", "=", client.id)
    .where("kind", "=", "after-logout")
    .where("value", "=", wanted)
    .executeTakeFirst();
  if (!own) return { client: named, address: null };
  const address = new URL(own.value);
  if (state !== null) address.searchParams.set("state", state);
  return { client: named, address: address.href };
}
