import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { readAuthorizationRequest } from "@sharadox/account-web-library/authorization-request";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { createTestClient } from "@sharadox/account-web-library/test-client";

let memory: MemoryDatabase<AccountDatabase>;
let clientId: string;
beforeEach(async () => {
  memory = await createTestAccountDatabase();
  clientId = await createTestClient(memory.database);
});
afterEach(() => memory.close());

const ADDRESS = "https://platform.example.com/callback";
const right = {
  response_type: "code",
  client_id: "platform",
  redirect_uri: ADDRESS,
  scope: "openid platform.job.read",
  state: "s",
  nonce: "n",
  code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  code_challenge_method: "S256",
};
const read = (change: Record<string, string | undefined> = {}) => {
  const entries = Object.entries({ ...right, ...change }).filter((entry): entry is [string, string] => !!entry[1]);
  return readAuthorizationRequest(memory.database, new URLSearchParams(entries));
};
const refused = (error: string, state: string | null = "s") => ({
  valid: false,
  error,
  redirect: { address: ADDRESS, state },
});

test("reads a right request", async () => {
  expect(await read()).toEqual({
    valid: true,
    request: {
      client: { id: clientId, key: "platform", name: "Platform", trusted: true },
      redirectAddress: ADDRESS,
      scope: ["openid", "platform.job.read"],
      state: "s",
      nonce: "n",
      codeChallenge: right.code_challenge,
      prompt: [],
      maximumAgeSeconds: null,
    },
  });
});

test("reads what to ask for, and leaves out what wasn't given; a repeated scope counts once", async () => {
  expect(
    await read({ prompt: "login consent", max_age: "60", nonce: undefined, state: undefined, scope: "openid openid" }),
  ).toMatchObject({
    valid: true,
    request: { prompt: ["login", "consent"], maximumAgeSeconds: 60, nonce: null, state: null, scope: ["openid"] },
  });
});

test("never sends anyone to an address that isn't the client's own", async () => {
  for (const change of [
    { client_id: "nobody" },
    { client_id: undefined },
    { redirect_uri: undefined },
    { redirect_uri: "https://evil.example.com/callback" },
    { redirect_uri: `${ADDRESS}/` },
    { redirect_uri: `${ADDRESS}?more=1` },
    { redirect_uri: "https://platform.example.com/callback/../evil" },
  ])
    expect(await read(change)).toEqual({ valid: false, error: "invalid_request" });
});

test("refuses, back at the client, what the standard doesn't allow", async () => {
  expect(await read({ response_type: "token" })).toEqual(refused("unsupported_response_type"));
  expect(await read({ response_type: undefined })).toEqual(refused("unsupported_response_type"));
  for (const change of [
    { code_challenge: undefined },
    { code_challenge: "short" },
    { code_challenge_method: "plain" },
    { code_challenge_method: undefined },
    { state: "s".repeat(501) },
    { nonce: "n".repeat(501) },
    { prompt: "none login" },
    { prompt: "anything" },
    { max_age: "-1" },
    { max_age: "soon" },
    { request: "x" },
    { request_uri: "x" },
  ])
    expect(await read(change)).toEqual(refused("invalid_request", change.state ? null : "s"));
});

test("refuses scopes that don't exist, none at all, or far too many", async () => {
  for (const scope of [undefined, "platform.nothing", "openid  ", `openid ${"platform.job.read ".repeat(200)}`])
    expect(await read({ scope })).toEqual(refused("invalid_scope"));
});

test("refuses a field given twice", async () => {
  const twice = new URLSearchParams(right);
  twice.append("scope", "openid");
  expect(await readAuthorizationRequest(memory.database, twice)).toEqual(refused("invalid_request"));
  const address = new URLSearchParams(right);
  address.append("redirect_uri", "https://evil.example.com/");
  expect(await readAuthorizationRequest(memory.database, address)).toEqual({ valid: false, error: "invalid_request" });
});
