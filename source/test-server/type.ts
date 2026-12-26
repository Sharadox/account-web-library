import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { CodeDelivery, CommunicationDelivery } from "@sharadox/account-web-library/contact-channel/type";
import type { MemoryFileStorage } from "@sharadox/account-web-library/memory-file-storage/type";

/** An account server for tests, with what it sent and stored in view. */
export interface TestServer {
  server: AccountServer & { fileStorage: MemoryFileStorage };
  /** Every Authentication Code the Email channel sent. */
  codes: CodeDelivery[];
  /** Every Communication the Email channel sent. */
  communications: CommunicationDelivery[];
  close(): Promise<void>;
}
