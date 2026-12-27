import { createMemoryFileStorage } from "@sharadox/account-web-library/memory-file-storage";
import { TEST_FIELD_KEYRING, createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import type { CodeDelivery, CommunicationDelivery } from "@sharadox/account-web-library/contact-channel/type";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { TEST_RELYING_PARTY } from "@sharadox/account-web-library/test-passkey";

/** The root secret every test server uses. */
export const TEST_SECRET = "a-root-secret-of-at-least-thirty-two-characters";

/**
 * An account server for tests: a fresh database in memory, an Email channel that keeps what it sends, files in
 * memory, the Application `example` on `development`, passkeys for `example.com` (`TEST_RELYING_PARTY`), and a proof of
 * work of 1 bit.
 *
 * @example
 * const { server, codes, close } = await createTestServer();
 */
export async function createTestServer(): Promise<TestServer> {
  const memory = await createTestAccountDatabase();
  const codes: CodeDelivery[] = [];
  const communications: CommunicationDelivery[] = [];
  return {
    server: {
      database: memory.database,
      emailChannel: {
        send: async (delivery) => void codes.push(delivery),
        communicate: async (delivery) => void communications.push(delivery),
      },
      fileStorage: createMemoryFileStorage(),
      secret: TEST_SECRET,
      keyring: TEST_FIELD_KEYRING,
      application: { identifier: "example", branch: "development" },
      relyingParty: TEST_RELYING_PARTY,
      limits: { difficulty: 1 },
    },
    codes,
    communications,
    close: memory.close,
  };
}
