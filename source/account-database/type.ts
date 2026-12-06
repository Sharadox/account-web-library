import type { ProtectionDatabase } from "@sharadox/protection-web-library/protection-database/type";
import type { ColumnType, Generated } from "kysely";

/** A UUIDv7 id the database makes when not given. */
type Id = Generated<string>;

/** A timestamp the database fills in when not given. */
type DefaultTime = ColumnType<Date, Date | undefined, Date>;

/** An Account: a Name; its Identifier and Contacts are linked through their own tables. */
export interface AccountTable {
  id: Id;
  /** Any display name, 1 to 50 characters. */
  name: string;
  created_at: DefaultTime;
}

/** An Identifier (`luis-pires`): unique without regard to case, kept after its account goes while a Punishment holds it. */
export interface IdentifierTable {
  id: Id;
  /** Shown as written. */
  value: string;
  created_at: DefaultTime;
}

/** Links an account to its one Identifier. */
export interface AccountIdentifierTable {
  id: Id;
  account_id: string;
  identifier_id: string;
}

/** A Contact: anything the system can send a Communication to (only Email now). */
export interface ContactTable {
  id: Id;
  created_at: DefaultTime;
}

/** The Email of a Contact: lowercase, unique. */
export interface EmailTable {
  id: Id;
  contact_id: string;
  address: string;
}

/** Links an account to one of its Contacts (a Contact belongs to one account at most). */
export interface AccountContactTable {
  id: Id;
  account_id: string;
  contact_id: string;
}

/** An Authentication Method: a Contact or a Device, Required or not. */
export interface AuthenticationMethodTable {
  id: Id;
  account_id: string;
  required: ColumnType<boolean, boolean | undefined, boolean>;
  created_at: DefaultTime;
}

/** An Authentication Method that is one of the account's Contacts. */
export interface ContactAuthenticationMethodTable {
  id: Id;
  authentication_method_id: string;
  account_contact_id: string;
}

/** An Authentication Method that is a Device. */
export interface DeviceAuthenticationMethodTable {
  id: Id;
  authentication_method_id: string;
}

/** A Device that is an Authenticator Application (TOTP), its secret encrypted with a key outside the database. */
export interface AuthenticatorApplicationTable {
  id: Id;
  device_authentication_method_id: string;
  secret_ciphertext: string;
  /** The last 30-second step accepted, so a code can't be replayed (-1 before the first). */
  last_used_step: ColumnType<number, number | undefined, number>;
}

/** An Authentication Code sent to a Contact, stored only as an HMAC. */
export interface AuthenticationCodeTable {
  id: Id;
  contact_id: string;
  code_hash: string;
  attempt_count: ColumnType<number, number | undefined, number>;
  created_at: DefaultTime;
  expires_at: Date;
}

/** An Access: what a signed-in browser or a key holds (only the token's hash is stored). */
export interface AccessTable {
  id: Id;
  account_id: string;
  token_hash: string;
  created_at: DefaultTime;
  /** The one Application the Access works for (another Application needs its own Sign In). */
  application_id: string;
  /** Null: never expires. */
  expires_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
  /** When an Authentication last completed on it (Actions that require Authentication allow 10 minutes). */
  authenticated_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
}

/** A specific Authorization of an Access: with any, the Access may do only these Actions. */
export interface AccessActionTable {
  id: Id;
  access_id: string;
  action_id: string;
}

/** An Application using this Authentication and Authorization system, defined by its owner's account. */
export interface ApplicationTable {
  id: Id;
  /** Unique without regard to case; any form its owner picks (the account system's own are kebab-case). */
  identifier: string;
  owner_account_id: string;
  created_at: DefaultTime;
}

/** A return address an Application registered for Sign In with… */
export interface ApplicationAddressTable {
  id: Id;
  application_id: string;
  address: string;
}

/** An Application's secret, stored only as a hash (applications without one are public: PKCE alone). */
export interface ApplicationSecretTable {
  id: Id;
  application_id: string;
  secret_hash: string;
}

/** An Action an Application defines (stored as an identifier; the words come from internationalization). */
export interface ActionTable {
  id: Id;
  application_id: string;
  identifier: string;
  requires_authentication: ColumnType<boolean, boolean | undefined, boolean>;
}

/** An Authorization Group of an Application (`index` is its Index Authorization Group). */
export interface AuthorizationGroupTable {
  id: Id;
  application_id: string;
  identifier: string;
}

/** An Action an Authorization Group grants. */
export interface AuthorizationGroupActionTable {
  id: Id;
  authorization_group_id: string;
  action_id: string;
}

/** An account's membership of an Authorization Group. */
export interface AccountAuthorizationGroupTable {
  id: Id;
  account_id: string;
  authorization_group_id: string;
}

/** A public Rule of an Application. */
export interface RuleTable {
  id: Id;
  application_id: string;
  identifier: string;
}

/** A kind of Punishment (`ban` is the first), by identifier only; a kind's own data goes in its own tables. */
export interface PunishmentTypeTable {
  id: Id;
  identifier: string;
}

/** A Punishment a Rule carries: its type and how long it lasts (null: permanent). */
export interface RulePunishmentTable {
  id: Id;
  rule_id: string;
  punishment_type_id: string;
  duration_seconds: ColumnType<number | null, number | null | undefined, number | null>;
}

/** A Punishment for breaking a Rule, of a type the Rule carries, until `ends_at` (null: permanent). */
export interface PunishmentTable {
  id: Id;
  rule_id: string;
  punishment_type_id: string;
  created_at: DefaultTime;
  ends_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
}

/** A Punishment attached to an Identifier (which can't be deleted while it is). */
export interface PunishmentIdentifierTable {
  id: Id;
  punishment_id: string;
  identifier_id: string;
}

/** A Punishment attached to a Contact (which can't be deleted while it is). */
export interface PunishmentContactTable {
  id: Id;
  punishment_id: string;
  contact_id: string;
}

/** A Punishment Review asked for (at most two per Punishment). */
export interface PunishmentReviewTable {
  id: Id;
  punishment_id: string;
  statement: string;
  created_at: DefaultTime;
}

/** The decision on a Punishment Review that upheld the Punishment (a lifted Punishment is deleted, reviews and all). */
export interface PunishmentReviewDecisionTable {
  id: Id;
  punishment_review_id: string;
  outcome: "upheld";
  decided_at: DefaultTime;
}

/** A single-use authorization code of Sign In with…, stored only as a hash, bound to a PKCE challenge. */
export interface AuthorizationCodeTable {
  id: Id;
  application_id: string;
  account_id: string;
  code_hash: string;
  code_challenge: string;
  expires_at: Date;
}

/** A Notification for an account (its words come from internationalization, by identifier). */
export interface NotificationTable {
  id: Id;
  account_id: string;
  identifier: string;
  created_at: DefaultTime;
}

/** When a Notification was read. */
export interface NotificationReadTable {
  id: Id;
  notification_id: string;
  read_at: DefaultTime;
}

/** A Communication the account turned off (never one about Authentication Codes). */
export interface CommunicationDisabledTable {
  id: Id;
  account_id: string;
  identifier: string;
}

/** A stored file: the object is in storage, at a key derived from this row (see `fileKey`). */
export interface FileTable {
  id: Id;
  application_id: string;
  /** The git branch it was stored under (`index`, `development`, `<feature>.development`). */
  branch: string;
  /** The area of the application (`account`). */
  area: string;
  /** The thing in the area (`avatar`). */
  thing: string;
  extension: string;
  content_type: string;
  byte_size: number;
  created_at: DefaultTime;
}

/** An account's Avatar. */
export interface AccountAvatarTable {
  id: Id;
  account_id: string;
  file_id: string;
}

/** The last day an account was active (its own Sign Ins and the use of its Accesses), kept at most once a day. */
export interface AccountActivityTable {
  id: Id;
  account_id: string;
  /** A date (`yyyy-mm-dd`, UTC). */
  active_on: ColumnType<Date, Date | string, Date | string>;
}

/** An inactivity warning sent to an account (6, 3 or 1 months before its deletion), each once per idle period. */
export interface InactivityWarningTable {
  id: Id;
  account_id: string;
  months_left: 6 | 3 | 1;
  sent_at: DefaultTime;
}

/** The tables `accountMigrations` creates, for typing a Kysely instance. */
export interface AccountDatabase {
  account: AccountTable;
  identifier: IdentifierTable;
  account_identifier: AccountIdentifierTable;
  contact: ContactTable;
  email: EmailTable;
  account_contact: AccountContactTable;
  authentication_method: AuthenticationMethodTable;
  contact_authentication_method: ContactAuthenticationMethodTable;
  device_authentication_method: DeviceAuthenticationMethodTable;
  authenticator_application: AuthenticatorApplicationTable;
  authentication_code: AuthenticationCodeTable;
  access: AccessTable;
  access_action: AccessActionTable;
  application: ApplicationTable;
  application_address: ApplicationAddressTable;
  application_secret: ApplicationSecretTable;
  action: ActionTable;
  authorization_group: AuthorizationGroupTable;
  authorization_group_action: AuthorizationGroupActionTable;
  account_authorization_group: AccountAuthorizationGroupTable;
  rule: RuleTable;
  punishment_type: PunishmentTypeTable;
  rule_punishment: RulePunishmentTable;
  punishment: PunishmentTable;
  punishment_identifier: PunishmentIdentifierTable;
  punishment_contact: PunishmentContactTable;
  punishment_review: PunishmentReviewTable;
  punishment_review_decision: PunishmentReviewDecisionTable;
  authorization_code: AuthorizationCodeTable;
  notification: NotificationTable;
  notification_read: NotificationReadTable;
  communication_disabled: CommunicationDisabledTable;
  file: FileTable;
  account_avatar: AccountAvatarTable;
  account_activity: AccountActivityTable;
  inactivity_warning: InactivityWarningTable;
}

/** The account tables and protection-web-library's, as one server database has them. */
export type AccountServerDatabase = AccountDatabase & ProtectionDatabase;
