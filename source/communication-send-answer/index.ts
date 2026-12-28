import type { CommunicationChannels } from "@sharadox/account-web-library/communication/type";
import { limitRate } from "@sharadox/protection-web-library/rate-limit";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { hashAccessToken } from "@sharadox/account-web-library/access-token";
import { accountLimits } from "@sharadox/account-web-library/account-server";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { communicate } from "@sharadox/account-web-library/communication";
import { hasApplicationAccount } from "@sharadox/account-web-library/communication-disabled";
import type { CommunicationSendOptions } from "@sharadox/account-web-library/communication-send-answer/type";
import {
  declaredCommunicationContent,
  readCommunicationValues,
} from "@sharadox/account-web-library/declared-communication";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import { done, readRouteBody, refused, routeResponse } from "@sharadox/account-web-library/route-answer";
import { deriveSecret } from "@sharadox/account-web-library/secret-derive";
import { isUuid } from "@sharadox/account-web-library/uuid-check";

/**
 * Where the account site mounts `answerCommunicationSend`.
 *
 * @example
 * // src/app/api/communication/send/route.ts
 * export const POST = (request: Request) => answerCommunicationSend(server, request, { applications });
 */
export const COMMUNICATION_SEND_PATH = "/api/communication/send";

/** A refusal's answer in the OpenAPI document. */
const refusal = (description: string, reasons: readonly string[]) => ({
  description,
  content: {
    "application/json": {
      schema: {
        type: "object",
        required: ["status", "reason"],
        properties: {
          status: { const: "refused" },
          reason: { enum: reasons },
          retryAfterSeconds: { type: "integer" },
        },
      },
    },
  },
});

/**
 * The route's OpenAPI 3.1 path item, for the account site's API document (merged into its `paths`; its
 * `applicationAccess` security scheme is the HTTP Bearer token the token endpoint's `client_credentials` gives).
 *
 * @example
 * const document = { openapi: "3.1.0", paths: { ...COMMUNICATION_SEND_OPENAPI }, components: { securitySchemes: { applicationAccess: { type: "http", scheme: "bearer" } } } };
 */
export const COMMUNICATION_SEND_OPENAPI = {
  [COMMUNICATION_SEND_PATH]: {
    post: {
      operationId: "communication-send",
      summary: "Send a Communication to an account",
      description:
        "For a product (a sub-Application of this account site's Application) with its own Access from the token " +
        "endpoint (grant_type=client_credentials, its key and secret as HTTP Basic). Sends one of the Communications " +
        "the product declared to an account with an Application Account in it: in its bell and by Email, as the " +
        "account's Communication settings allow, in the account's language. The product never sees the account's " +
        "Email. The values are checked strictly by the Communication's schema; addresses must be https and on the " +
        "product's own origins on the same branch, at most 2,048 characters.",
      security: [{ applicationAccess: [] }],
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: {
              type: "object",
              additionalProperties: false,
              required: ["accountId", "communication", "values"],
              properties: {
                accountId: {
                  type: "string",
                  format: "uuid",
                  description: "The account (its id, as the product knows it).",
                },
                communication: {
                  type: "string",
                  description: "The declared Communication's identifier (event-reminder).",
                },
                values: { type: "object", description: "Its values, exactly as it declares them." },
                channels: {
                  type: "object",
                  additionalProperties: false,
                  required: ["application", "contacts"],
                  description:
                    "Where this sending may go (both when left out): the bell (application), the Emails (contacts). " +
                    "It only narrows: each still goes only where the account's settings allow. Both false is refused.",
                  properties: { application: { type: "boolean" }, contacts: { type: "boolean" } },
                },
              },
            },
          },
        },
      },
      responses: {
        "200": {
          description: "Sent where the account's settings allow: in the bell or not, and to how many Emails.",
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["status", "result"],
                properties: {
                  status: { const: "done" },
                  result: {
                    type: "object",
                    required: ["application", "contacts"],
                    properties: { application: { type: "boolean" }, contacts: { type: "integer" } },
                  },
                },
              },
            },
          },
        },
        "400": refusal("The body isn't { accountId, communication, values, channels? }, or channels turns both off.", [
          "input",
        ]),
        "401": refusal("No valid Access of the product's own (client_credentials).", ["access"]),
        "403": refusal("The Application may not send through this account site.", ["application"]),
        "405": refusal("Only POST.", ["method"]),
        "422": refusal("Not declared by the product, no Application Account there, or values its schema refuses.", [
          "communication",
          "application-account",
          "values",
        ]),
        "429": refusal("Too many, per Application or per account: wait retryAfterSeconds (Retry-After).", [
          "rate-limit",
        ]),
      },
    },
  },
} as const;

/** The body's fields, exactly. */
const FIELDS = ["accountId", "communication", "values", "channels"];

/** The body's `channels`: absent (both), or exactly two booleans, not both false; else undefined (refused). */
const readChannels = (value: unknown): CommunicationChannels | null | undefined => {
  if (value === undefined) return null;
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const { application, contacts, ...rest } = value as Record<string, unknown>;
  if (Object.keys(rest).length > 0 || typeof application !== "boolean" || typeof contacts !== "boolean")
    return undefined;
  return application || contacts ? { application, contacts } : undefined;
};

/**
 * The Application whose own Access (`client_credentials`, type `application`, for its owner's account) a Bearer token
 * is, with its parent; undefined for anything else (none, expired, a person's or anyone else's Access).
 */
async function readCallingApplication(server: AccountServer, request: Request, now: number) {
  const token = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return undefined;
  const row = await server.database
    .selectFrom("access")
    .innerJoin("application", "application.id", "access.application_id")
    .leftJoin("sub_application", "sub_application.application_id", "application.id")
    .select(["application.identifier", "application.owner_account_id", "sub_application.parent_application_id"])
    .where("access.token_hash", "=", hashAccessToken(token))
    .executeTakeFirst();
  if (!row) return undefined;
  // The Access's own checks (expiry, its Application): the same as every Bearer token's.
  const access = await readAccess(server.database, { token, applicationIdentifier: row.identifier, now });
  if (!access?.noAction || access.type !== "application" || access.accountId !== row.owner_account_id) return undefined;
  return { id: access.applicationId, identifier: row.identifier, parentId: row.parent_application_id };
}

/**
 * The account site's `POST /api/communication/send` (`COMMUNICATION_SEND_PATH`): a product (a sub-Application, by its
 * own Access from the token endpoint's `client_credentials`, as `Authorization: Bearer …`) sends one of the
 * Communications it declared (`setUpSubApplication`'s `communications`) to an account that has an Application Account
 * in it, without ever holding the account's Email: `{ accountId, communication, values, channels? }` (`channels`
 * narrows this sending to the bell, the Emails, or both), the values checked strictly
 * by the Communication's schema for that product's origins. It goes through `communicate`: the bell in the product,
 * the Emails, each account's Communication settings, the link that turns it off, and the account's language. Answers
 * `{ status: "done", result: { application, contacts } }` (in the bell or not, to how many Emails), or refuses
 * (`routeResponse`): `method` 405, `access` 401 (no valid token of the product's own), `application` 403 (not one of
 * `applications`, or not a sub-Application of this site's), `input` 400, `rate-limit` 429 (per Application and per
 * account: `communicationsPerApplication`, `communicationsPerAccount`), `communication` 422 (not declared by that
 * product, or no words for it here), `application-account` 422 (whether the account exists or not), `values` 422.
 *
 * @example
 * export const POST = (request: Request) =>
 *   answerCommunicationSend(server, request, {
 *     applications: [{ identifier: "sharadox-calendar-web-application", origins: productOrigins(accountOrigin, ["calendar"]), communications: [EVENT_REMINDER] }],
 *   });
 */
export async function answerCommunicationSend(
  server: AccountServer,
  request: Request,
  { applications, now = Date.now() }: CommunicationSendOptions,
): Promise<Response> {
  if (request.method !== "POST") return routeResponse(refused("method"));
  const caller = await readCallingApplication(server, request, now);
  if (!caller) return routeResponse(refused("access"));
  const configured = applications.find(
    ({ identifier }) => identifier.toLowerCase() === caller.identifier.toLowerCase(),
  );
  const own = await server.database
    .selectFrom("application")
    .select("id")
    .where(identifierIs("identifier", server.application.identifier))
    .executeTakeFirst();
  if (!configured || caller.parentId === null || caller.parentId !== own?.id)
    return routeResponse(refused("application"));
  const body = await readRouteBody(request);
  const { accountId, communication } = body ?? {};
  if (
    !body ||
    Object.keys(body).some((key) => !FIELDS.includes(key)) ||
    typeof accountId !== "string" ||
    !isUuid(accountId) ||
    typeof communication !== "string" ||
    readChannels(body.channels) === undefined
  )
    return routeResponse(refused("input"));
  const channels = readChannels(body.channels);
  const limits = accountLimits(server);
  const limit = await limitRate(
    server.database,
    [
      { key: `communication-send:application:${caller.id}`, rule: limits.communicationsPerApplication },
      { key: `communication-send:account:${accountId}`, rule: limits.communicationsPerAccount },
    ],
    { secret: deriveSecret(server.secret, "rate-limit"), now },
  );
  if (!limit.allowed) return routeResponse(refused("rate-limit", limit.retryAfterSeconds));
  const declaration = configured.communications.find(
    ({ identifier }) => identifier.toLowerCase() === communication.toLowerCase(),
  );
  const declared = await server.database
    .selectFrom("declared_communication")
    .innerJoin("communication", "communication.id", "declared_communication.communication_id")
    .select("declared_communication.id")
    .where("declared_communication.application_id", "=", caller.id)
    .where(identifierIs("communication.identifier", communication))
    .executeTakeFirst();
  if (!declaration || !declared) return routeResponse(refused("communication"));
  if (!(await hasApplicationAccount(server.database, accountId, caller.id)))
    return routeResponse(refused("application-account"));
  const values = readCommunicationValues(declaration, body.values, { origins: configured.origins });
  if (values === undefined) return routeResponse(refused("values"));
  const sent = await communicate(server, {
    accountId,
    content: declaredCommunicationContent(declaration, values),
    applicationIdentifier: caller.identifier,
    ...(channels ? { channels } : {}),
    now,
  });
  return routeResponse(done(sent));
}
