import { createHash, type webcrypto } from "node:crypto";
import type { Kysely } from "kysely";
import { z } from "zod";
import { uuidVersion7 } from "@sharadox/web-library/identifier/uuid-version-7";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type {
  ClientAuthentication,
  ClientHolder,
  ClientProof,
} from "@sharadox/account-web-library/client-authentication/type";
import { readSignedToken } from "@sharadox/account-web-library/signed-token";

const ASSERTION_TYPE = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer";
/** The longest a signature may be valid for. */
const ASSERTION_SECONDS = 300;
const ASSERTION_LENGTH = 4_000;
const REFUSED = { authenticated: false } as const;

const CLAIMS = z.object({
  iss: z.string(),
  sub: z.string(),
  aud: z.union([z.string(), z.array(z.string())]),
  exp: z.number(),
  nbf: z.number().optional(),
  jti: z.string().min(1).max(200),
});
const ID = z.uuid();

/** Someone who can sign, with the key to check it. */
interface Signer {
  publicKey: webcrypto.JsonWebKey;
  holder: ClientHolder;
  agentKeyId?: string;
}

async function findSigner(
  database: Kysely<AccountDatabase>,
  { name, keyId }: { name: string; keyId: string | undefined },
): Promise<Signer | undefined> {
  if (!ID.safeParse(name).success) {
    const client = await database
      .selectFrom("client")
      .select(["id", "key", "name", "trusted", "public_key"])
      .where("key", "=", name)
      .executeTakeFirst();
    if (!client?.public_key) return undefined;
    const { public_key: publicKey, ...rest } = client;
    return { publicKey, holder: { kind: "client", ...rest, proved: true } };
  }
  if (!ID.safeParse(keyId).success) return undefined;
  const agent = await database
    .selectFrom("agent_key")
    .innerJoin("account", "account.id", "agent_key.account_id")
    .select(["agent_key.id", "agent_key.public_key", "account.owner_id"])
    .where("agent_key.id", "=", keyId!)
    .where("agent_key.account_id", "=", name)
    .where("agent_key.revoked_at", "is", null)
    .executeTakeFirst();
  return (
    agent && {
      publicKey: agent.public_key,
      holder: { kind: "agent", accountId: name, ownerId: agent.owner_id! },
      agentKeyId: agent.id,
    }
  );
}

/** Remembers a signature until it expires; false when it was already used. */
async function useOnce(database: Kysely<AccountDatabase>, name: string, id: string, expiresAt: Date) {
  const result = await database
    .insertInto("used_assertion")
    .values({
      id: uuidVersion7(),
      assertion_hash: createHash("sha256")
        .update(JSON.stringify([name, id]))
        .digest("base64url"),
      expires_at: expiresAt,
    })
    .onConflict((conflict) => conflict.column("assertion_hash").doNothing())
    .executeTakeFirst();
  return result.numInsertedOrUpdatedRows === 1n;
}

/**
 * Who is asking, from a request's fields: a client or agent that signed it with its own key (`private_key_jwt`, at
 * most 5 minutes long, once), or a client without a key, only named by `client_id`. A client that has a key can't
 * just be named, so nobody can pass for it.
 *
 * @example
 * const client = await authenticateClient(database, { fields, audience: [issuer, tokenAddress] });
 * if (!client.authenticated) return Response.json({ error: "invalid_client" }, { status: 401 });
 */
export async function authenticateClient(
  database: Kysely<AccountDatabase>,
  { fields, audience, now = Date.now() }: ClientProof,
): Promise<ClientAuthentication> {
  if ([...new Set(fields.keys())].some((name) => fields.getAll(name).length > 1)) return REFUSED;
  const named = fields.get("client_id");
  const assertion = fields.get("client_assertion");
  const type = fields.get("client_assertion_type");
  if (assertion === null && type === null) {
    if (!named) return REFUSED;
    const client = await database
      .selectFrom("client")
      .select(["id", "key", "name", "trusted"])
      .where("key", "=", named)
      .where("public_key", "is", null)
      .executeTakeFirst();
    return client ? { authenticated: true, holder: { kind: "client", ...client, proved: false } } : REFUSED;
  }
  if (!assertion || type !== ASSERTION_TYPE || assertion.length > ASSERTION_LENGTH) return REFUSED;

  // Who it says it is, only to find the key: nothing is believed until the signature is checked with it.
  const said = z.object({ iss: z.string().max(100) }).safeParse(unchecked(assertion, 1));
  const header = z.object({ kid: z.string().max(100).optional() }).safeParse(unchecked(assertion, 0));
  if (!said.success || !header.success) return REFUSED;
  const signer = await findSigner(database, { name: said.data.iss, keyId: header.data.kid });
  const claims = CLAIMS.safeParse(signer && readSignedToken(assertion, () => signer.publicKey)?.claims);
  if (!signer || !claims.success) return REFUSED;
  const { iss, sub, aud, exp, nbf, jti } = claims.data;
  const seconds = now / 1000;
  if (
    sub !== iss ||
    (named !== null && named !== iss) ||
    ![aud].flat().some((value) => audience.includes(value)) ||
    exp <= seconds ||
    exp > seconds + ASSERTION_SECONDS ||
    (nbf !== undefined && nbf > seconds) ||
    !(await useOnce(database, iss, jti, new Date(exp * 1000)))
  )
    return REFUSED;
  if (signer.agentKeyId)
    await database
      .updateTable("agent_key")
      .set({ last_used_at: new Date(now) })
      .where("id", "=", signer.agentKeyId)
      .execute();
  return { authenticated: true, holder: signer.holder };
}

/** One part of a token as it is written, before anything proves it. */
function unchecked(token: string, part: 0 | 1): unknown {
  try {
    return JSON.parse(Buffer.from(token.split(".")[part] ?? "", "base64url").toString("utf8"));
  } catch {
    return undefined;
  }
}

/**
 * Forgets used signatures once they have expired (they are refused as expired anyway), from the daily job. Returns
 * how many went.
 *
 * @example
 * await pruneUsedAssertions(database);
 */
export async function pruneUsedAssertions(
  database: Kysely<AccountDatabase>,
  { now = Date.now() }: { now?: number } = {},
): Promise<number> {
  const result = await database.deleteFrom("used_assertion").where("expires_at", "<", new Date(now)).executeTakeFirst();
  return Number(result.numDeletedRows);
}
