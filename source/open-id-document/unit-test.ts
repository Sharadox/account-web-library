import { expect, test } from "vitest";
import { openIdDocument, programGuide } from "@sharadox/account-web-library/open-id-document";
import { answerDiscovery } from "@sharadox/account-web-library/open-id-endpoint";

const issuer = "https://account.example.com";
const document = openIdDocument({ issuer, name: "Example" });

test("describes every address discovery names that a program calls", async () => {
  const discovery = (await answerDiscovery({ issuer }).json()) as Record<string, string>;
  const addresses = Object.entries(discovery)
    .filter(([key]) => key.endsWith("_endpoint") || key === "jwks_uri")
    .map(([, address]) => address.replace(issuer, ""));
  expect(Object.keys(document.paths).sort()).toEqual(
    [...addresses, "/.well-known/openid-configuration", "/.well-known/oauth-authorization-server"].sort(),
  );
  expect(document.servers).toEqual([{ url: issuer }]);
});

test("says what each form takes and answers, and how it refuses", () => {
  const { post } = document.paths["/api/oauth/device-authorization"]!;
  expect(post).toMatchObject({
    operationId: "startDeviceAuthorization",
    security: [],
    requestBody: {
      required: true,
      content: {
        "application/x-www-form-urlencoded": { schema: { type: "object", required: ["client_id", "scope"] } },
      },
    },
    responses: {
      200: { content: { "application/json": { schema: { required: expect.arrayContaining(["user_code"]) } } } },
      400: { content: { "application/json": { schema: { required: ["error"] } } } },
      429: { headers: { "Retry-After": expect.anything() } },
    },
  });
  expect(document.paths["/api/oauth/user-information"]!.get).toMatchObject({ security: [{ bearer: [] }] });
  expect(document.paths["/api/oauth/authorize"]!.get!.parameters).toContainEqual(
    expect.objectContaining({ name: "code_challenge", in: "query", required: true }),
  );
  const ids = Object.values(document.paths).flatMap((path) =>
    Object.values(path).map(({ operationId }) => operationId),
  );
  expect(new Set(ids).size).toBe(ids.length);
  expect(JSON.stringify(document)).not.toContain("$schema");
});

test("tells a program how to get in, in a few lines", () => {
  const guide = programGuide({ issuer, client: "artificial-intelligence-agent", document: "/openapi.json" });
  expect(guide).toEqual([
    expect.stringContaining(`${issuer}/openapi.json`),
    expect.stringContaining("client_id=artificial-intelligence-agent"),
    expect.stringContaining("client_credentials"),
    expect.stringContaining("API key"),
  ]);
});
