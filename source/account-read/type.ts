/** What an account shows: its Name, Identifier and creation date. */
export interface AccountSummary {
  id: string;
  name: string;
  identifier: string;
  createdAt: Date;
}
