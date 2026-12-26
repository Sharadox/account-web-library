/** Who an Application says it is: its identifier, and its secret when it gave one. */
export interface ApplicationCredential {
  applicationIdentifier: string;
  applicationSecret?: string;
}
