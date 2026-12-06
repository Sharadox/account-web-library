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

/** An Authentication Method: a Contact or a Device (Required when it has a `required_authentication_method` row). */
export interface AuthenticationMethodTable {
  id: Id;
  account_id: string;
  created_at: DefaultTime;
}

/** A Required Authentication Method: proven at every Authentication. */
export interface RequiredAuthenticationMethodTable {
  id: Id;
  authentication_method_id: string;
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
}

/** An Action that requires an Authentication in the last 10 minutes. */
export interface AuthenticationRequiredActionTable {
  id: Id;
  action_id: string;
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

/** An outcome of a Punishment Review (`upheld`; a lifted Punishment is deleted, reviews and all). */
export interface PunishmentReviewOutcomeTable {
  id: Id;
  identifier: string;
}

/** The decision on a Punishment Review, with its outcome. */
export interface PunishmentReviewDecisionTable {
  id: Id;
  punishment_review_id: string;
  punishment_review_outcome_id: string;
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

/**
 * A Communication: anything the system sends an account (`contact-added`), by identifier (its words come from
 * internationalization). A new one goes on every type.
 */
export interface CommunicationTable {
  id: Id;
  identifier: string;
}

/** A type a Communication is sent on: `application` (the bell, in the Application) and `contact` (each Contact). */
export interface CommunicationTypeTable {
  id: Id;
  identifier: string;
}

/** A Communication goes on a type (Authentication Codes only on `contact`). */
export interface CommunicationCommunicationTypeTable {
  id: Id;
  communication_id: string;
  communication_type_id: string;
}

/** A Communication that can never be turned off (Authentication Codes). */
export interface RequiredCommunicationTable {
  id: Id;
  communication_id: string;
}

/** A Communication sent to an account on the `application` type: an entry in its bell. */
export interface ApplicationCommunicationTable {
  id: Id;
  account_id: string;
  /** The Application whose bell it is in (with `account_id`, an Application Account). */
  application_id: string;
  communication_id: string;
  created_at: DefaultTime;
}

/** When an entry of the bell was read. */
export interface ApplicationCommunicationReadTable {
  id: Id;
  application_communication_id: string;
  read_at: DefaultTime;
}

/** A Communication the account turned off in the Application (never a required one). */
export interface ApplicationCommunicationDisabledTable {
  id: Id;
  account_id: string;
  /** The Application whose bell it is off in (with `account_id`, an Application Account). */
  application_id: string;
  communication_id: string;
}

/**
 * An account in an Application it uses, made the first time it does (a membership, an Access, a code of Sign In
 * with…); deleting it takes the account's memberships, Accesses, codes, bell and switches there with it.
 */
export interface ApplicationAccountTable {
  id: Id;
  account_id: string;
  application_id: string;
  created_at: DefaultTime;
}

/** A Communication turned off for one Contact of an account (never a required one). */
export interface ContactCommunicationDisabledTable {
  id: Id;
  account_contact_id: string;
  communication_id: string;
}

/** A git branch files are stored under (`index`, `development`, `<feature>.development`); it goes after its files. */
export interface BranchTable {
  id: Id;
  identifier: string;
}

/** An area of an application files belong to (`account`). */
export interface FileAreaTable {
  id: Id;
  identifier: string;
}

/** A thing files are (`avatar`). */
export interface FileThingTable {
  id: Id;
  identifier: string;
}

/** A type of file (`png`), with its media type and extension. */
export interface FileTypeTable {
  id: Id;
  identifier: string;
  content_type: string;
  extension: string;
}

/** A stored file: the object is in storage, at a key derived from this row and its kinds (see `fileKey`). */
export interface FileTable {
  id: Id;
  application_id: string;
  branch_id: string;
  file_area_id: string;
  file_thing_id: string;
  file_type_id: string;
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

/** A stage of inactivity warnings: how many months before the deletion (`six-months`: 6). */
export interface InactivityWarningStageTable {
  id: Id;
  identifier: string;
  months_before_deletion: number;
}

/** An inactivity warning sent to an account at a stage, each once per idle period. */
export interface InactivityWarningTable {
  id: Id;
  account_id: string;
  inactivity_warning_stage_id: string;
  sent_at: DefaultTime;
}

/** A language, by its BCP 47 identifier (`en`, `pt`). */
export interface LanguageTable {
  id: Id;
  identifier: string;
}

/** A language an Application speaks (English always, as the default). */
export interface ApplicationLanguageTable {
  id: Id;
  application_id: string;
  language_id: string;
}

/** The one language an account is written to in (none: English). */
export interface AccountLanguageTable {
  id: Id;
  account_id: string;
  language_id: string;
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
  application_account: ApplicationAccountTable;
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
  application_communication: ApplicationCommunicationTable;
  application_communication_read: ApplicationCommunicationReadTable;
  application_communication_disabled: ApplicationCommunicationDisabledTable;
  contact_communication_disabled: ContactCommunicationDisabledTable;
  file: FileTable;
  account_avatar: AccountAvatarTable;
  account_activity: AccountActivityTable;
  inactivity_warning: InactivityWarningTable;
  inactivity_warning_stage: InactivityWarningStageTable;
  required_authentication_method: RequiredAuthenticationMethodTable;
  authentication_required_action: AuthenticationRequiredActionTable;
  punishment_review_outcome: PunishmentReviewOutcomeTable;
  communication: CommunicationTable;
  communication_type: CommunicationTypeTable;
  communication_communication_type: CommunicationCommunicationTypeTable;
  required_communication: RequiredCommunicationTable;
  branch: BranchTable;
  file_area: FileAreaTable;
  file_thing: FileThingTable;
  file_type: FileTypeTable;
  language: LanguageTable;
  application_language: ApplicationLanguageTable;
  account_language: AccountLanguageTable;
}

/** The account tables and protection-web-library's, as one server database has them. */
export type AccountServerDatabase = AccountDatabase & ProtectionDatabase;
