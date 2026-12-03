export interface ConnectedApplication {
  /** The grant's id, to take it back. */
  id: string;
  client: { name: string; trusted: boolean };
  scope: string[];
  createdAt: Date;
  lastUsedAt: Date | null;
  /** Whether it ends with the sign-in it came from. */
  endsWithSignIn: boolean;
}
