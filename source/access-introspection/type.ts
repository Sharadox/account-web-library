/** What introspection needs besides the request. */
export interface AccessIntrospectionOptions {
  /** The requester's IP address (from the platform, never a header the client sets). */
  clientAddress: string;
  now?: number;
}
