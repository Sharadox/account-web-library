import { z } from "zod";
import type {
  OpenIdDocument,
  OpenIdDocumentOptions,
  OpenIdOperation,
  ProgramGuideOptions,
} from "@sharadox/account-web-library/open-id-document/type";
import {
  AUTHORIZATION_FIELDS,
  CLAIMS_ANSWER,
  DEVICE_ANSWER,
  DEVICE_FIELDS,
  INTROSPECTION_ANSWER,
  INTROSPECTION_FIELDS,
  KEYS_ANSWER,
  REFUSAL_ANSWER,
  REVOCATION_FIELDS,
  SIGN_OUT_FIELDS,
  TOKEN_ANSWER,
  TOKEN_FIELDS,
} from "@sharadox/account-web-library/open-id-schema";

/** Without naming JSON Schema's version: OpenAPI 3.1 already uses it. */
const schemaOf = (schema: z.ZodType): object =>
  Object.fromEntries(Object.entries(z.toJSONSchema(schema)).filter(([key]) => key !== "$schema"));
const json = (description: string, schema: z.ZodType) => ({
  description,
  content: { "application/json": { schema: schemaOf(schema) } },
});

/** An address that takes a form. */
const form = (operationId: string, summary: string, fields: z.ZodType, answer: object): { post: OpenIdOperation } => ({
  post: {
    operationId,
    summary,
    security: [],
    requestBody: {
      required: true,
      content: { "application/x-www-form-urlencoded": { schema: schemaOf(fields) } },
    },
    responses: {
      200: answer,
      400: json("Refused, with OAuth's own reason.", REFUSAL_ANSWER),
      401: json("The client didn't prove who it is.", REFUSAL_ANSWER),
      429: {
        ...json("Too many requests.", REFUSAL_ANSWER),
        headers: { "Retry-After": { description: "Seconds to wait.", schema: { type: "integer" } } },
      },
    },
  },
});

/** A page a browser is sent to. */
const page = (
  operationId: string,
  summary: string,
  fields: z.ZodObject,
  refusal?: string,
): { get: OpenIdOperation } => ({
  get: {
    operationId,
    summary,
    security: [],
    parameters: Object.entries(fields.shape).map(([name, schema]) => ({
      name,
      in: "query",
      required: !(schema as z.ZodType).safeParse(undefined).success,
      schema: schemaOf(schema as z.ZodType),
    })),
    responses: {
      307: { description: "On to the next page, or back to the application." },
      ...(refusal ? { 400: { description: refusal } } : {}),
    },
  },
});

const plain = (operationId: string, summary: string, schema: z.ZodType): { get: OpenIdOperation } => ({
  get: { operationId, summary, security: [], responses: { 200: json(summary, schema) } },
});

const information = (operationId: string): OpenIdOperation => ({
  operationId,
  summary: "What an access token's holder may know about the account.",
  security: [{ bearer: [] }],
  responses: {
    200: json("The account.", CLAIMS_ANSWER),
    401: json("The token doesn't work (any more).", REFUSAL_ANSWER),
    403: json("The token doesn't have the openid scope.", REFUSAL_ANSWER),
  },
});

/**
 * The API document (OpenAPI 3.1) of the sign-in addresses, written from the same schemas the answers are tested with.
 *
 * @example
 * export const GET = () => Response.json(openIdDocument({ issuer: "https://account.example.com", name: "Example" }));
 */
export function openIdDocument({ issuer, name }: OpenIdDocumentOptions): OpenIdDocument {
  const discovery = z.record(z.string(), z.unknown());
  return {
    openapi: "3.1.0",
    info: {
      title: `${name} Account`,
      version: "1.0.0",
      description: "Signing in to every application, and access for agents and programs (OAuth 2.1, OpenID Connect).",
    },
    servers: [{ url: issuer }],
    paths: {
      "/.well-known/openid-configuration": plain(
        "readConfiguration",
        "Where everything is and what is supported.",
        discovery,
      ),
      "/.well-known/oauth-authorization-server": plain("readServer", "The same, at OAuth's own address.", discovery),
      "/api/oauth/authorize": page(
        "authorize",
        "Where an application sends a person to sign in.",
        AUTHORIZATION_FIELDS,
        "A request that can't be trusted: it goes nowhere.",
      ),
      "/api/oauth/sign-out": page(
        "signOut",
        "Where an application sends a person to sign out, after asking them.",
        SIGN_OUT_FIELDS,
      ),
      "/api/oauth/device-authorization": form(
        "startDeviceAuthorization",
        "A program without a browser asks to act for a person, who types its code.",
        DEVICE_FIELDS,
        json("The codes.", DEVICE_ANSWER),
      ),
      "/api/oauth/token": form(
        "getToken",
        "Codes and refresh tokens for new tokens, and an agent's own token.",
        TOKEN_FIELDS,
        json("The tokens.", TOKEN_ANSWER),
      ),
      "/api/oauth/user-information": { get: information("readAccount"), post: information("readAccountByPost") },
      "/api/oauth/keys": plain("readKeys", "The public keys that check signed tokens.", KEYS_ANSWER),
      "/api/oauth/introspection": form(
        "checkToken",
        "What a token or an API key allows now. Only for the company's own applications.",
        INTROSPECTION_FIELDS,
        json("What it allows.", INTROSPECTION_ANSWER),
      ),
      "/api/oauth/revocation": form(
        "revokeToken",
        "Gives back a token, and everything that came with it.",
        REVOCATION_FIELDS,
        { description: "Done. The same for a token nobody knows." },
      ),
    },
    components: { securitySchemes: { bearer: { type: "http", scheme: "bearer" } } },
  };
}

/**
 * How a program gets in, a line per way, for `llms.txt`.
 *
 * @example
 * programGuide({ issuer, client: "artificial-intelligence-agent", document: "/openapi.json" });
 */
export function programGuide({ issuer, client, document }: ProgramGuideOptions): string[] {
  return [
    `API document (OpenAPI): ${issuer}${document}. Discovery: ${issuer}/.well-known/openid-configuration`,
    `Acting for a person: POST client_id=${client} and the scope to ${issuer}/api/oauth/device-authorization, show the person the code and address it answers, then ask ${issuer}/api/oauth/token with the device code until they decide`,
    `Working alone: a person makes an agent in their account's Security page and adds its P-256 public key; it then gets 10-minute tokens at ${issuer}/api/oauth/token with grant_type=client_credentials and a JWT signed with its key, never allowed more than its owner`,
    `With an API key: a person makes one in their account's Security page, for at most 90 days and only for what they choose; send it as Authorization: Bearer`,
  ];
}
