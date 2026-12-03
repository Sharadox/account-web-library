/** A client asking for a person to be signed out. Always ask the person first: anyone can make this request. */
export interface LogoutRequest {
  client: { key: string; name: string } | null;
  /** Where to go afterwards; null to stay here. */
  address: string | null;
}
