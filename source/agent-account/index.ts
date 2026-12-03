import { createPublicKey } from "node:crypto";
import type { Kysely } from "kysely";
import { z } from "zod";
import { uuidVersion7 } from "@sharadox/web-library/identifier/uuid-version-7";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { deleteAccount } from "@sharadox/account-web-library/account-deletion";
import { checkAccountName } from "@sharadox/account-web-library/account-name";
import type {
  AgentKeyRequest,
  AgentKeyResult,
  AgentRequest,
  AgentResult,
  AgentView,
} from "@sharadox/account-web-library/agent-account/type";
import { recordAuditEvent } from "@sharadox/account-web-library/audit-event";
import { databaseError } from "@sharadox/account-web-library/database-error";
import { checkIdentifier } from "@sharadox/account-web-library/identifier";
import type { PictureStorage } from "@sharadox/account-web-library/picture-storage/type";
import { createSessionToken } from "@sharadox/account-web-library/session-token";
import { ACCESS_TOKEN_SECONDS } from "@sharadox/account-web-library/token-grant";

const MOST_AGENTS = 10;
const MOST_KEYS = 5;
const COORDINATE = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const PUBLIC_KEY = z.object({
  kty: z.literal("EC"),
  crv: z.literal("P-256"),
  x: COORDINATE,
  y: COORDINATE,
  // A private key is refused, not trimmed: whoever sent it must know it leaked.
  d: z.never().optional(),
});

/** A key as it is stored: only its public fields, and only a real point of the curve. */
function readPublicKey(key: unknown): string | undefined {
  const parsed = PUBLIC_KEY.safeParse(key);
  if (!parsed.success) return undefined;
  const { kty, crv, x, y } = parsed.data;
  try {
    createPublicKey({ key: { kty, crv, x, y }, format: "jwk" });
  } catch {
    return undefined;
  }
  return JSON.stringify({ kty, crv, x, y });
}

/**
 * Makes an agent account for a program that works alone: it belongs to a person, has roles of its own, and never may
 * do more than its owner. It signs in only with its keys (`addAgentKey`). Ask for a fresh code first (step-up).
 *
 * @example
 * const result = await createAgent(database, { ownerId, name: "Planner", identifier: "ana-planner" });
 */
export async function createAgent(
  database: Kysely<AccountDatabase>,
  { ownerId, name, identifier, now = Date.now() }: AgentRequest,
): Promise<AgentResult> {
  const named = checkAccountName(name);
  if (!named.valid) return { created: false, reason: "name-invalid" };
  if (!checkIdentifier(identifier).valid) return { created: false, reason: "identifier-invalid" };
  const agentId = uuidVersion7({ now });
  const at = new Date(now);
  try {
    return await database.transaction().execute(async (transaction) => {
      // Held, so two made at once are counted one after the other.
      const owner = await transaction
        .selectFrom("account")
        .select("id")
        .where("id", "=", ownerId)
        .where("kind", "=", "person")
        .forUpdate()
        .executeTakeFirst();
      if (!owner) return { created: false, reason: "no-account" };
      const agents = await transaction.selectFrom("account").select("id").where("owner_id", "=", ownerId).execute();
      if (agents.length >= MOST_AGENTS) return { created: false, reason: "too-many" };
      await transaction
        .insertInto("account")
        .values({
          id: agentId,
          kind: "agent",
          name: named.name,
          owner_id: ownerId,
          created_at: at,
          last_active_at: at,
        })
        .execute();
      await transaction
        .insertInto("identifier")
        .values({ id: uuidVersion7({ now }), value: identifier, account_id: agentId, created_at: at })
        .execute();
      await recordAuditEvent(transaction, { accountId: ownerId, action: "agent.created", detail: { agentId }, now });
      return { created: true, agentId };
    });
  } catch (error) {
    if (databaseError(error)?.constraint === "identifier_value_key")
      return { created: false, reason: "identifier-taken" };
    throw error;
  }
}

/**
 * Whether an agent belongs to a person.
 *
 * @example
 * if (!(await ownsAgent(database, { ownerId, agentId }))) return refused();
 */
export async function ownsAgent(
  database: Kysely<AccountDatabase>,
  { ownerId, agentId }: { ownerId: string; agentId: string },
): Promise<boolean> {
  const agent = await database
    .selectFrom("account")
    .select("id")
    .where("id", "=", agentId)
    .where("owner_id", "=", ownerId)
    .executeTakeFirst();
  return agent !== undefined;
}

/**
 * A person's agents with their working keys, newest first.
 *
 * @example
 * const agents = await listAgents(database, { ownerId });
 */
export async function listAgents(
  database: Kysely<AccountDatabase>,
  { ownerId }: { ownerId: string },
): Promise<AgentView[]> {
  const agents = await database
    .selectFrom("account")
    .innerJoin("identifier", "identifier.account_id", "account.id")
    .select(["account.id", "account.name", "account.created_at", "identifier.value as identifier"])
    .where("account.owner_id", "=", ownerId)
    .orderBy("account.id", "desc")
    .execute();
  const keys = await database
    .selectFrom("agent_key")
    .innerJoin("account", "account.id", "agent_key.account_id")
    .select([
      "agent_key.id",
      "agent_key.account_id",
      "agent_key.name",
      "agent_key.created_at",
      "agent_key.last_used_at",
    ])
    .where("account.owner_id", "=", ownerId)
    .where("agent_key.revoked_at", "is", null)
    .orderBy("agent_key.id", "desc")
    .execute();
  return agents.map((agent) => ({
    id: agent.id,
    name: agent.name,
    identifier: agent.identifier,
    createdAt: agent.created_at,
    keys: keys
      .filter((key) => key.account_id === agent.id)
      .map((key) => ({ id: key.id, name: key.name, createdAt: key.created_at, lastUsedAt: key.last_used_at })),
  }));
}

/**
 * Adds a key an agent signs in with: the public half only, so nothing here could sign in as it. Ask for a fresh code
 * first (step-up).
 *
 * @example
 * const result = await addAgentKey(database, { ownerId, agentId, name: "Server", publicKey });
 */
export async function addAgentKey(
  database: Kysely<AccountDatabase>,
  { ownerId, agentId, name, publicKey, now = Date.now() }: AgentKeyRequest,
): Promise<AgentKeyResult> {
  const named = checkAccountName(name);
  if (!named.valid) return { added: false, reason: "name-invalid" };
  const stored = readPublicKey(publicKey);
  if (!stored) return { added: false, reason: "key-invalid" };
  const keyId = uuidVersion7({ now });
  return database.transaction().execute(async (transaction) => {
    const agent = await transaction
      .selectFrom("account")
      .select("id")
      .where("id", "=", agentId)
      .where("owner_id", "=", ownerId)
      .forUpdate()
      .executeTakeFirst();
    if (!agent) return { added: false, reason: "no-agent" };
    const keys = await transaction
      .selectFrom("agent_key")
      .select("id")
      .where("account_id", "=", agentId)
      .where("revoked_at", "is", null)
      .execute();
    if (keys.length >= MOST_KEYS) return { added: false, reason: "too-many" };
    await transaction
      .insertInto("agent_key")
      .values({ id: keyId, account_id: agentId, name: named.name, public_key: stored, created_at: new Date(now) })
      .execute();
    await recordAuditEvent(transaction, {
      accountId: ownerId,
      action: "agent-key.added",
      detail: { agentId, keyId },
      now,
    });
    return { added: true, keyId };
  });
}

/**
 * Revokes one of an agent's keys; every token the agent has stops working too.
 *
 * @example
 * await revokeAgentKey(database, { ownerId, agentId, keyId });
 */
export async function revokeAgentKey(
  database: Kysely<AccountDatabase>,
  { ownerId, agentId, keyId, now = Date.now() }: { ownerId: string; agentId: string; keyId: string; now?: number },
): Promise<{ revoked: boolean }> {
  return database.transaction().execute(async (transaction) => {
    if (!(await ownsAgent(transaction, { ownerId, agentId }))) return { revoked: false };
    const result = await transaction
      .updateTable("agent_key")
      .set({ revoked_at: new Date(now) })
      .where("id", "=", keyId)
      .where("account_id", "=", agentId)
      .where("revoked_at", "is", null)
      .executeTakeFirst();
    if (result.numUpdatedRows === 0n) return { revoked: false };
    await transaction.deleteFrom("access_token").where("account_id", "=", agentId).execute();
    await recordAuditEvent(transaction, {
      accountId: ownerId,
      action: "agent-key.revoked",
      detail: { agentId, keyId },
      now,
    });
    return { revoked: true };
  });
}

/**
 * Removes an agent for good, with its keys, tokens and roles. Ask for a fresh code first (step-up).
 *
 * @example
 * await removeAgent(database, storage, { ownerId, agentId, ledgerPepper });
 */
export async function removeAgent(
  database: Kysely<AccountDatabase>,
  storage: PictureStorage,
  {
    ownerId,
    agentId,
    ledgerPepper,
    now = Date.now(),
  }: { ownerId: string; agentId: string; ledgerPepper: string; now?: number },
): Promise<{ removed: boolean }> {
  if (!(await ownsAgent(database, { ownerId, agentId }))) return { removed: false };
  const { deleted } = await deleteAccount(database, storage, { accountId: agentId, ledgerPepper, now });
  await recordAuditEvent(database, { accountId: ownerId, action: "agent.removed", detail: { agentId }, now });
  return { removed: deleted };
}

/**
 * A 10-minute access token for an agent that just proved itself (`authenticateClient`).
 *
 * @example
 * const { accessToken } = await issueAgentToken(database, { agentId, scope });
 */
export async function issueAgentToken(
  database: Kysely<AccountDatabase>,
  { agentId, scope, now = Date.now() }: { agentId: string; scope: string[]; now?: number },
): Promise<{ accessToken: string; expiresInSeconds: number }> {
  const { token, hash } = createSessionToken();
  await database
    .insertInto("access_token")
    .values({
      id: uuidVersion7({ now }),
      account_id: agentId,
      token_hash: hash,
      scope,
      created_at: new Date(now),
      expires_at: new Date(now + ACCESS_TOKEN_SECONDS * 1000),
    })
    .execute();
  return { accessToken: token, expiresInSeconds: ACCESS_TOKEN_SECONDS };
}
