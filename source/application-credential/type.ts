/** Who an Application says it is: its key, and its secret when it gave one. */
export interface ApplicationCredential {
  applicationKey: string;
  applicationSecret?: string;
}
