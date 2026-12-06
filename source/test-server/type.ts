import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { CodeDelivery, NoticeDelivery } from "@sharadox/account-web-library/contact-channel/type";
import type { MemoryFileStorage } from "@sharadox/account-web-library/memory-file-storage/type";

/** An account server for tests, with what it sent and stored in view. */
export interface TestServer {
  server: AccountServer & { fileStorage: MemoryFileStorage };
  /** Every Authentication Code the Email channel sent. */
  codes: CodeDelivery[];
  /** Every notice the Email channel sent. */
  notices: NoticeDelivery[];
  close(): Promise<void>;
}
