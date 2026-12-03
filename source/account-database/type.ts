import type { ProtectionDatabase } from "@sharadox/protection-web-library/protection-database/type";
import type { ColumnType, Generated } from "kysely";

/** A timestamp the database fills in when not given. */
type DefaultTime = ColumnType<Date, Date | undefined, Date>;

/** An application the accounts sign in to (`account` itself, `platform`, `shop`…). */
export interface ApplicationTable {
  /** UUIDv7. */
  id: Generated<string>;
  /** Its permanent short name, the prefix of its permissions (`account`, `platform`). */
  key: string;
  name: string;
  created_at: DefaultTime;
}

/** A person, or an agent owned by a person. */
export interface AccountTable {
  id: string;
  kind: "person" | "agent";
  /** The person's or agent's name, 1 to 50 characters. */
  name: string;
  /** The person who owns an agent; null for people. */
  owner_id: string | null;
  created_at: DefaultTime;
  last_active_at: DefaultTime;
  /** The language its notices are written in (`pt-PT`); English when null. */
  language: ColumnType<string | null, string | null | undefined, string | null>;
  /** The birthday, for a gift: day and month (both or neither), and the year only if the owner gave it. */
  birth_day: ColumnType<number | null, number | null | undefined, number | null>;
  birth_month: ColumnType<number | null, number | null | undefined, number | null>;
  birth_year: ColumnType<number | null, number | null | undefined, number | null>;
}

/** A way to reach an account (email now; phone and messaging later). */
export interface ContactTable {
  id: string;
  account_id: string;
  kind: string;
  /** Normalized (see `normalizeContact`). */
  value: string;
  /** When a one-time code proved it; null until then. A verified contact belongs to one account only. */
  verified_at: Date | null;
  /** Whether codes for signing in may be sent to it. */
  sign_in: Generated<boolean>;
  /** Whether every sign-in must pass a code sent to it (otherwise it is one way among others). */
  required: Generated<boolean>;
  created_at: DefaultTime;
}

/** One line of the append-only audit log. */
export interface AuditEventTable {
  id: string;
  at: DefaultTime;
  /** The account it is about (kept after the account is deleted, as a bare id). */
  account_id: string | null;
  /** Who did it, when not the account itself (an administrator, an agent). */
  actor_account_id: string | null;
  /** The application it happened in; null for the account system as a whole. */
  application_id: string | null;
  action: string;
  detail: ColumnType<Record<string, unknown>, Record<string, unknown> | undefined, never>;
}

/** A one-time code sent to a contact, stored only as an HMAC bound to its purpose and request. */
export interface CodeRequestTable {
  id: string;
  /** `sign-in`, `contact-verification` or `step-up`. */
  purpose: string;
  /** The account asking (step-up, contact verification); null when signing in. */
  account_id: string | null;
  kind: string;
  value: string;
  code_hash: string;
  created_at: Date;
  expires_at: Date;
  attempts: Generated<number>;
  /** When the right code came back. */
  used_at: Date | null;
  /** When a newer request for the same contact and purpose replaced it. */
  voided_at: Date | null;
}

/**
 * A unique name to reference something by (`@luis-pires`): one namespace for accounts now and organizations later,
 * unique without regard to case. Stored without the `@`.
 */
export interface IdentifierTable {
  id: string;
  /** Shown as written. */
  value: string;
  /** The account it names (exactly one owner per identifier). */
  account_id: string | null;
  created_at: DefaultTime;
}

/** An account's picture: the file itself is in object storage, under its id. */
export interface AccountPictureTable {
  id: string;
  account_id: string;
  content_type: "image/jpeg" | "image/png" | "image/gif" | "image/webp" | "image/avif" | "image/svg+xml";
  byte_size: number;
  width: number;
  height: number;
  created_at: DefaultTime;
}

/** An authenticator app (TOTP) for two-factor, its secret encrypted with a key outside the database. */
export interface TotpCredentialTable {
  id: string;
  account_id: string;
  /** What the owner calls it ("Phone"), 1 to 50 characters, or null (none given); an account can have any number. */
  name: string | null;
  /** Whether every sign-in must pass a code from it (otherwise it is one way among others). */
  required: Generated<boolean>;
  secret_ciphertext: string;
  /** The last 30-second step accepted, so a code can't be replayed. */
  last_used_step: ColumnType<string | null, number | string | null | undefined, number | string | null>;
  created_at: DefaultTime;
  /** When the first correct code turned it on; null while it is being set up. */
  confirmed_at: Date | null;
}

/** A single-use recovery code, stored only as an HMAC. */
export interface RecoveryCodeTable {
  id: string;
  account_id: string;
  code_hash: string;
  created_at: DefaultTime;
  used_at: Date | null;
}

/** One browser (the account site's cookie holds its token; only the token's hash is stored). */
export interface BrowserSessionTable {
  id: string;
  token_hash: string;
  /** The browser's description (its User-Agent, at most 500 characters), for the list of devices. */
  user_agent: ColumnType<string | null, string | null | undefined, string | null>;
  created_at: Date;
  last_seen_at: Date;
  expires_at: Date;
}

/** One account signed in on one browser: a browser can hold any number of them (the account selector). */
export interface AccountSessionTable {
  id: string;
  browser_session_id: string;
  account_id: string;
  created_at: Date;
  last_seen_at: Date;
  expires_at: Date;
  /** When two-factor was last passed in this session; null without it. */
  second_factor_at: Date | null;
  /** When a fresh code last confirmed it is really them, for sensitive changes (`step-up`). */
  step_up_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
}

/** Something an account may do in one application (`platform.job.read`); declared by the application. */
export interface PermissionTable {
  id: string;
  application_id: string;
  /** Starts with the application's key. */
  key: string;
  description: Generated<string>;
  created_at: DefaultTime;
}

/** A set of permissions in one application (or every one: `application_id` null). */
export interface RoleTable {
  id: string;
  application_id: string | null;
  key: string;
  name: string;
  /** While granted, the account has only this role's permissions there (how bans work). */
  exclusive: Generated<boolean>;
  /** Every account holds its application's default role, without a grant. */
  is_default: Generated<boolean>;
  created_at: DefaultTime;
}

export interface RolePermissionTable {
  id: string;
  role_id: string;
  permission_id: string;
}

/** A role given to an account, maybe for one resource, from a moment until another (or for good). */
export interface RoleGrantTable {
  id: string;
  account_id: string;
  role_id: string;
  /** `platform:project:42`; null for the whole application. */
  resource: string | null;
  starts_at: DefaultTime;
  ends_at: Date | null;
  source: "manual" | "membership" | "ban" | "system";
  /** Who gave it; null for the system, or once that account is gone. */
  granted_by: string | null;
  reason: string | null;
  created_at: DefaultTime;
}

/** Words in each language (`{ en, pt }`). */
type Words = Record<string, string>;

/** One version of a public rule, with its penalties for the 1st, 2nd… offense (seconds, or "permanent"). */
export interface RuleTable {
  id: string;
  /** Null for every application. */
  application_id: string | null;
  code: string;
  version: number;
  title: ColumnType<Words, Words | string, Words | string>;
  description: ColumnType<Words, Words | string, Words | string>;
  schedule: ColumnType<(number | "permanent")[], (number | "permanent")[] | string, (number | "permanent")[] | string>;
  created_at: DefaultTime;
}

/** A ban: the exclusive grant it made, its statement of reasons, and how its length was reached. */
export interface BanTable {
  id: string;
  grant_id: string;
  account_id: string;
  statement: string;
  evidence: string | null;
  /** Seconds, or "permanent". */
  penalty: string;
  created_by: string | null;
  created_at: DefaultTime;
}

/** A rule version a ban cites. */
export interface BanRuleTable {
  id: string;
  ban_id: string;
  rule_id: string;
}

/** The one appeal a ban may have, and its decision. */
export interface AppealTable {
  id: string;
  ban_id: string;
  text: string;
  created_at: DefaultTime;
  decision: "upheld" | "shortened" | "lifted" | null;
  reasons: string | null;
  decided_by: string | null;
  decided_at: Date | null;
}

/** A banned account's contact, kept (as an HMAC only) after the account is deleted, until the ban ends. */
export interface BannedContactTable {
  id: string;
  contact_hash: string;
  application_id: string | null;
  ends_at: Date | null;
  rule_codes: string[];
  created_at: DefaultTime;
}

/** An inactivity warning sent, for one period of inactivity (from `active_at`). */
export interface InactivityWarningTable {
  id: string;
  account_id: string;
  stage: "6-months" | "3-months" | "1-month" | "1-week" | "1-day";
  /** The `last_active_at` it counted from: signing in starts a new period. */
  active_at: Date;
  sent_at: DefaultTime;
}

/** Something an account was told, in its inbox (the bell). */
export interface NotificationTable {
  id: string;
  account_id: string;
  /** What happened: a `Notice` kind (`new-sign-in`, `contact-added`…). */
  kind: string;
  /** The notice's details (dates as ISO strings). */
  detail: ColumnType<Record<string, unknown>, string | undefined, string>;
  created_at: DefaultTime;
  /** When the owner read it; null while unread. */
  read_at: Date | null;
}

/** An owner's choice for one kind of notice on one channel; without a row, the default applies. */
export interface NotificationPreferenceTable {
  id: string;
  account_id: string;
  kind: string;
  channel: "in-app" | "email";
  enabled: boolean;
}

/** A public key as a JSON Web Key; written as JSON text. */
type PublicKeyColumn = ColumnType<JsonWebKey, string, string>;

/** A key ID and logout tokens are signed with; its id is the `kid`. */
export interface SigningKeyTable {
  id: string;
  public_key: PublicKeyColumn;
  /** `encryptSecret` of the private key, under a key kept outside the database. */
  private_key_ciphertext: string;
  created_at: DefaultTime;
  /** When it stopped signing; null for the one in use. */
  retired_at: Date | null;
}

/** An application (or someone else's program) that signs people in here or acts for them. */
export interface ClientTable {
  id: string;
  /** The application it belongs to; null for anyone else's. */
  application_id: ColumnType<string | null, string | null | undefined, string | null>;
  /** Its `client_id`. */
  key: string;
  name: string;
  /** Ours: no consent is asked. */
  trusted: Generated<boolean>;
  /** What it signs its requests with (`private_key_jwt`); null for a public client. */
  public_key: ColumnType<JsonWebKey | null, string | null | undefined, string | null>;
  created_at: DefaultTime;
}

/** An exact address a client may use. */
export interface ClientAddressTable {
  id: string;
  client_id: string;
  kind: "redirect" | "after-logout" | "back-channel-logout";
  value: string;
}

/** One approval: a person letting a client act for them. Its tokens are revoked together. */
export interface ClientGrantTable {
  id: string;
  client_id: string;
  account_id: string;
  /** The `account_session` it came from (the `sid`), which may be gone. */
  session_id: ColumnType<string | null, string | null | undefined, string | null>;
  scope: string[];
  signed_in_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
  created_at: DefaultTime;
  last_used_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
  revoked_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
}

/** A single-use code a client exchanges for tokens, with the PKCE challenge it must answer. */
export interface AuthorizationCodeTable {
  id: string;
  grant_id: string;
  code_hash: string;
  redirect_address: string;
  code_challenge: string;
  nonce: string | null;
  created_at: Date;
  expires_at: Date;
  used_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
}

/** An opaque token, from a grant or held by an agent account (one of the two). */
export interface AccessTokenTable {
  id: string;
  grant_id: ColumnType<string | null, string | null | undefined, string | null>;
  account_id: ColumnType<string | null, string | null | undefined, string | null>;
  token_hash: string;
  scope: string[];
  created_at: Date;
  expires_at: Date;
}

/** A token that gets new ones, once. */
export interface RefreshTokenTable {
  id: string;
  grant_id: string;
  token_hash: string;
  created_at: Date;
  expires_at: Date;
  used_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
}

/** A device or program waiting for a person to approve it somewhere else. */
export interface DeviceCodeTable {
  id: string;
  client_id: string;
  device_code_hash: string;
  user_code_hash: string;
  scope: string[];
  address: string | null;
  user_agent: string | null;
  grant_id: ColumnType<string | null, string | null | undefined, string | null>;
  decision: ColumnType<
    "approved" | "denied" | null,
    "approved" | "denied" | null | undefined,
    "approved" | "denied" | null
  >;
  created_at: Date;
  expires_at: Date;
  last_polled_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
  used_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
}

/** A key a person or agent made for a program, stored only as a hash, limited to a scope and at most 90 days. */
export interface ApiKeyTable {
  id: string;
  account_id: string;
  name: string;
  key_hash: string;
  scope: string[];
  created_at: DefaultTime;
  expires_at: Date;
  last_used_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
  revoked_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
}

/** The public half of a key an agent account signs in with. */
export interface AgentKeyTable {
  id: string;
  account_id: string;
  name: string;
  public_key: PublicKeyColumn;
  created_at: DefaultTime;
  last_used_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
  revoked_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
}

/** A client to tell when a session ends, kept until it was told. */
export interface LogoutTargetTable {
  id: string;
  client_id: string;
  account_id: string;
  session_id: string;
  created_at: Date;
  ended_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
  sent_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
  attempts: Generated<number>;
}

/** A signature a client already proved itself with: it works once. */
export interface UsedAssertionTable {
  id: string;
  assertion_hash: string;
  expires_at: Date;
}

/** The tables `migrateAccount` creates, for typing a Kysely instance. */
export interface AccountDatabase {
  application: ApplicationTable;
  account: AccountTable;
  contact: ContactTable;
  audit_event: AuditEventTable;
  code_request: CodeRequestTable;
  browser_session: BrowserSessionTable;
  account_session: AccountSessionTable;
  identifier: IdentifierTable;
  account_picture: AccountPictureTable;
  totp_credential: TotpCredentialTable;
  recovery_code: RecoveryCodeTable;
  permission: PermissionTable;
  role: RoleTable;
  role_permission: RolePermissionTable;
  role_grant: RoleGrantTable;
  rule: RuleTable;
  ban: BanTable;
  ban_rule: BanRuleTable;
  appeal: AppealTable;
  banned_contact: BannedContactTable;
  inactivity_warning: InactivityWarningTable;
  notification: NotificationTable;
  notification_preference: NotificationPreferenceTable;
  signing_key: SigningKeyTable;
  client: ClientTable;
  client_address: ClientAddressTable;
  client_grant: ClientGrantTable;
  authorization_code: AuthorizationCodeTable;
  access_token: AccessTokenTable;
  refresh_token: RefreshTokenTable;
  device_code: DeviceCodeTable;
  api_key: ApiKeyTable;
  agent_key: AgentKeyTable;
  logout_target: LogoutTargetTable;
  used_assertion: UsedAssertionTable;
}

/** The account tables and the protection tables (rate limits, spending caps, used challenges) the server needs. */
export type AccountServerDatabase = AccountDatabase & ProtectionDatabase;
