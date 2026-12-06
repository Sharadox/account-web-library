import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { CodeDelivery, NoticeDelivery } from "@sharadox/account-web-library/contact-channel/type";
import type { FileStorage, StoredObject } from "@sharadox/account-web-library/file-storage/type";

/** An account server for tests, with what it sent and stored in view. */
export interface TestServer {
  server: AccountServer & { fileStorage: FileStorage & { objects: Map<string, StoredObject> } };
  /** Every Authentication Code the Email channel sent. */
  codes: CodeDelivery[];
  /** Every notice the Email channel sent. */
  notices: NoticeDelivery[];
  close(): Promise<void>;
}
