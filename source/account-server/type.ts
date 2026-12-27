import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import type { Kysely } from "kysely";
import type { TokenBucketRule } from "@sharadox/protection-web-library/token-bucket/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import type { ContactChannel } from "@sharadox/account-web-library/contact-channel/type";
import type { FileStorage } from "@sharadox/account-web-library/file-storage/type";
import type { PasskeyRelyingParty } from "@sharadox/account-web-library/passkey-relying-party/type";

/** How fast each kind of visitor may go. Every field has a default (see `DEFAULT_ACCOUNT_LIMITS`). */
export interface AccountLimits {
  /** Authentication Codes sent to one Contact. */
  perContact: TokenBucketRule;
  /** Authentication Codes asked for from one address group (an IPv4 address, an IPv6 /64). */
  perAddress: TokenBucketRule;
  /** Authentication Codes asked for by everyone together. */
  global: TokenBucketRule;
  /** Codes typed (Authentication Codes and Authenticator Application codes) from one address group. */
  verificationsPerAddress: TokenBucketRule;
  /** Requests from Applications (exchanging authorization codes), from one address group. */
  applicationRequestsPerAddress: TokenBucketRule;
  /** Passkey sign-ins started from one address group (each stores a challenge). */
  passkeyAuthenticationsPerAddress: TokenBucketRule;
  /** Other accounts' public keys looked up by one signed-in account (so nobody walks the Identifiers). */
  publicKeyReadsPerAccount: TokenBucketRule;
  /** Communications an Application sends through the account site (`answerCommunicationSend`), all accounts together. */
  communicationsPerApplication: TokenBucketRule;
  /** Communications Applications send one account through the account site, all Applications together. */
  communicationsPerAccount: TokenBucketRule;
  /** The most Emails sent in a UTC day; past it, sending pauses (never spends). */
  dailyEmails: number;
  /** Leading zero bits of the proof of work asked before sending a code. */
  difficulty: number;
}

/** The Application this server is: its identifier (`luis-pires-decor`, kebab-case), which branch it runs on and which languages it speaks. */
export interface AccountServerApplication {
  identifier: string;
  /**
   * The languages it speaks besides English (BCP 47: `["pt"]`), stored by `setUpAccountApplication`: the ones an
   * account may choose for its Emails and Communications. English always, and the default.
   */
  languages?: readonly string[];
  /** The git branch it runs on (`index`, `development`, `<feature>.development`; see `fileStorageBranch`). */
  branch: string;
}

/** What every account function needs: the database, the channel, the files, and one root secret. */
export interface AccountServer {
  database: Kysely<AccountServerDatabase>;
  /** How Communications reach an Email. */
  emailChannel: ContactChannel;
  /** Where Avatars and other files are stored. */
  fileStorage: FileStorage;
  /** At least 32 random characters, server only (`ACCOUNT_SECRET`); every key is derived from it. */
  secret: string;
  /**
   * The keys the personal columns are encrypted with on our servers (Names, Identifiers, Emails, Punishment Review
   * statements): `readFieldKeyring()` from `@sharadox/field-encryption-web-library/field-keyring`, which reads
   * `FIELD_ENCRYPTION_KEYS` and `FIELD_INDEX_KEY`. Server only.
   */
  keyring: FieldKeyring;
  application: AccountServerApplication;
  /** The relying party its passkeys belong to (the registrable domain); without it, nothing offers a passkey. */
  relyingParty?: PasskeyRelyingParty;
  limits?: Partial<AccountLimits>;
}
