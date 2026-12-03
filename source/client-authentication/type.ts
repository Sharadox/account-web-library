export interface ClientProof {
  /** The request's form fields. */
  fields: URLSearchParams;
  /** The addresses a signature may be meant for: the issuer and the endpoint asked. */
  audience: string[];
  /** Milliseconds since 1970 (now by default). */
  now?: number;
}

/** Who is asking: a client (`proved` by its signature, or only named), or an agent account acting alone. */
export type ClientHolder =
  | { kind: "client"; id: string; key: string; name: string; trusted: boolean; proved: boolean }
  | { kind: "agent"; accountId: string; ownerId: string };

export type ClientAuthentication = { authenticated: true; holder: ClientHolder } | { authenticated: false };
