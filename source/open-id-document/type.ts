export interface OpenIdDocumentOptions {
  /** The account site's address, without a final slash. */
  issuer: string;
  /** The company's name. */
  name: string;
}

export interface ProgramGuideOptions {
  issuer: string;
  /** The client agents' programs share. */
  client: string;
  /** Where the API document is (`/openapi.json`). */
  document: string;
}

export interface OpenIdOperation {
  operationId: string;
  summary: string;
  security: Record<string, string[]>[];
  parameters?: { name: string; in: "query"; required: boolean; schema: object }[];
  requestBody?: object;
  responses: Record<string, object>;
}

/** An OpenAPI 3.1 document. */
export interface OpenIdDocument {
  openapi: string;
  info: { title: string; version: string; description: string };
  servers: { url: string }[];
  paths: Record<string, Partial<Record<"get" | "post", OpenIdOperation>>>;
  components: object;
}
