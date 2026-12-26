/** What the token endpoint needs besides the request. */
export interface ApplicationTokenOptions {
  /** The requester's IP address (from the platform, never a header the client sets). */
  clientAddress: string;
  now?: number;
}
