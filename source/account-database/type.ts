import type { ProtectionDatabase } from "@sharadox/protection-web-library/protection-database/type";
import type { ColumnType, Generated } from "kysely";

/** A UUIDv7 id the database makes when not given. */
type Id = Generated<string>;

/** A timestamp the database fills in when not given. */
type DefaultTime = ColumnType<Date, Date | undefined, Date>;

/** An Application Account the database fills in from the acting one (`asActor`); null when a system job did it. */
type Actor = ColumnType<string | null, string | null | undefined, string | null>;

/**
 * The audit columns every account table has: when the row was made (`created_at`) and by which Application Account
 * (`created_by`), and when and by which it was last changed (`last_updated_at`, `last_updated_by`: empty until the
 * first update, then set by a trigger on every change). The Application Account is the one `asActor` names, null when
 * a system job did it or that Application Account went.
 */
export interface Audit {
  created_at: DefaultTime;
  created_by: Actor;
  last_updated_at: ColumnType<Date | null, never, never>;
  last_updated_by: ColumnType<string | null, never, never>;
}

/** An Account: a Name; its Identifier and Contacts are linked through their own tables. */
export interface AccountTable extends Audit {
  id: Id;
  /** Any display name, 1 to 50 characters. */
  name: string;
}

/** An Identifier (`luis-pires`): unique without regard to case, kept after its account goes while a Punishment holds it. */
export interface IdentifierTable extends Audit {
  id: Id;
  /** Shown as written. */
  value: string;
}

/** Links an account to its one Identifier. */
export interface AccountIdentifierTable extends Audit {
  id: Id;
  account_id: string;
  identifier_id: string;
}

/** A Contact: anything the system can send a Communication to (only Email now). */
export interface ContactTable extends Audit {
  id: Id;
}

/** The Email of a Contact: lowercase, unique. */
export interface EmailTable extends Audit {
  id: Id;
  contact_id: string;
  address: string;
}

/** Links an account to one of its Contacts (a Contact belongs to one account at most). */
export interface AccountContactTable extends Audit {
  id: Id;
  account_id: string;
  contact_id: string;
}

/** An Authentication Method: a Contact or a Device (Required when it has a `required_authentication_method` row). */
export interface AuthenticationMethodTable extends Audit {
  id: Id;
  account_id: string;
}

/** A Required Authentication Method: proven at every Authentication. */
export interface RequiredAuthenticationMethodTable extends Audit {
  id: Id;
  authentication_method_id: string;
}

/** An Authentication Method that is one of the account's Contacts. */
export interface ContactAuthenticationMethodTable extends Audit {
  id: Id;
  authentication_method_id: string;
  account_contact_id: string;
}

/** An Authentication Method that is a Device. */
export interface DeviceAuthenticationMethodTable extends Audit {
  id: Id;
  authentication_method_id: string;
}

/** A Device that is an Authenticator Application (TOTP), its secret encrypted with a key outside the database. */
export interface AuthenticatorApplicationTable extends Audit {
  id: Id;
  device_authentication_method_id: string;
  secret_ciphertext: string;
  /** The last 30-second step accepted, so a code can't be replayed (-1 before the first). */
  last_used_step: ColumnType<number, number | undefined, number>;
}

/** An Authentication Code sent to a Contact, stored only as an HMAC. */
export interface AuthenticationCodeTable extends Audit {
  id: Id;
  contact_id: string;
  code_hash: string;
  attempt_count: ColumnType<number, number | undefined, number>;
  expires_at: Date;
}

/** An Access: what a signed-in browser or a key holds (only the token's hash is stored). */
export interface AccessTable extends Audit {
  id: Id;
  account_id: string;
  token_hash: string;
  /** The one Application the Access works for (another Application needs its own Sign In). */
  application_id: string;
  /** Its kind (`access_kind`), fixed when it is made: human, artificial-intelligence or application. */
  access_kind_id: string;
}

/** A kind of Access, by kebab-case identifier: human, artificial-intelligence, application. */
export interface AccessKindTable extends Audit {
  id: Id;
  identifier: string;
}

/** When an Access expires (none: never). */
export interface AccessExpiryTable extends Audit {
  id: Id;
  access_id: string;
  expires_at: Date;
}

/** When an Authentication last completed on an Access (Ways that require Authentication allow 10 minutes). */
export interface AccessAuthenticationTable extends Audit {
  id: Id;
  access_id: string;
  authenticated_at: Date;
}

/** An Application using this Authentication and Authorization system, defined by its owner's account. */
export interface ApplicationTable extends Audit {
  id: Id;
  /** Unique without regard to case; any form its owner picks (the account system's own are kebab-case). */
  identifier: string;
  owner_account_id: string;
}

/** A return address an Application registered for Sign In with… */
export interface ApplicationAddressTable extends Audit {
  id: Id;
  application_id: string;
  address: string;
}

/** An Application's secret, stored only as a hash (applications without one are public: PKCE alone). */
export interface ApplicationSecretTable extends Audit {
  id: Id;
  application_id: string;
  secret_hash: string;
}

/**
 * An Action an Application defines: a thing, by a noun identifier (the words come from internationalization), done
 * in at least one of four ways (`action_create`, `action_read`, `action_write`, `action_delete`).
 */
export interface ActionTable extends Audit {
  id: Id;
  application_id: string;
  identifier: string;
}

/** One way of an Action (each of `action_create`, `action_read`, `action_write`, `action_delete`). */
export interface ActionWayTable extends Audit {
  id: Id;
  action_id: string;
}

/** A way of an Action that requires an Authentication in the last 10 minutes (one table per way). */
export type AuthenticationRequiredActionWayTable<Way extends string> = Audit & { id: Id } & Record<
    `action_${Way}_id`,
    string
  >;

/** A Role of an Application (`index` is its Index Role, `ban` the one the Ban Punishment gives). */
export interface RoleTable extends Audit {
  id: Id;
  application_id: string;
  identifier: string;
}

/** A Role's link to a way of an Action: a Permission or a Prohibition, by the one of its two tables that has it. */
export type RoleActionWayTable<Way extends string> = Audit & { id: Id; role_id: string } & Record<
    `action_${Way}_id`,
    string
  >;

/** The type of a Role's link to a way (`role_action_<way>_permission`, `role_action_<way>_prohibition`). */
export type RoleActionWayTypeTable<Way extends string> = Audit & { id: Id } & Record<`role_action_${Way}_id`, string>;

/** A Role given to an account by hand (the Index Role to everyone using the Application). */
export interface AccountRoleTable extends Audit {
  id: Id;
  account_id: string;
  role_id: string;
}

/** A specific Authorization of an Access (one table per way): with any, the Access may do only these. */
export type AccessActionWayTable<Way extends string> = Audit & { id: Id; access_id: string } & Record<
    `action_${Way}_id`,
    string
  >;

/** A public Rule of an Application. */
export interface RuleTable extends Audit {
  id: Id;
  application_id: string;
  identifier: string;
}

/** A Punishment an Application defines (`ban`), by identifier; what it does is the Roles it gives. */
export interface PunishmentTable extends Audit {
  id: Id;
  application_id: string;
  identifier: string;
}

/** A Role a Punishment gives while it is in force. */
export interface PunishmentRoleTable extends Audit {
  id: Id;
  punishment_id: string;
  role_id: string;
}

/** A Punishment a Rule carries. */
export interface RulePunishmentTable extends Audit {
  id: Id;
  rule_id: string;
  punishment_id: string;
}

/** How long a Punishment a Rule carries lasts (none: permanent). */
export interface RulePunishmentDurationTable extends Audit {
  id: Id;
  rule_punishment_id: string;
  seconds: number;
}

/** A Punishment issued for breaking a Rule, held by an Identifier and Contacts (not by an account). */
export interface IssuedPunishmentTable extends Audit {
  id: Id;
  punishment_id: string;
  rule_id: string;
}

/** When an issued Punishment ends (none: permanent). */
export interface IssuedPunishmentEndTable extends Audit {
  id: Id;
  issued_punishment_id: string;
  ends_at: Date;
}

/** An issued Punishment attached to an Identifier (which can't be deleted while it is). */
export interface IssuedPunishmentIdentifierTable extends Audit {
  id: Id;
  issued_punishment_id: string;
  identifier_id: string;
}

/** An issued Punishment attached to a Contact (which can't be deleted while it is). */
export interface IssuedPunishmentContactTable extends Audit {
  id: Id;
  issued_punishment_id: string;
  contact_id: string;
}

/** A Punishment Review asked for (at most two per issued Punishment). */
export interface PunishmentReviewTable extends Audit {
  id: Id;
  issued_punishment_id: string;
  statement: string;
}

/** An outcome of a Punishment Review (`upheld`; a lifted Punishment is deleted, reviews and all). */
export interface PunishmentReviewOutcomeTable extends Audit {
  id: Id;
  identifier: string;
}

/** The decision on a Punishment Review, with its outcome (decided at `created_at`). */
export interface PunishmentReviewDecisionTable extends Audit {
  id: Id;
  punishment_review_id: string;
  punishment_review_outcome_id: string;
}

/** A single-use authorization code of Sign In with…, stored only as a hash, bound to a PKCE challenge. */
export interface AuthorizationCodeTable extends Audit {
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
export interface CommunicationTable extends Audit {
  id: Id;
  identifier: string;
}

/** A type a Communication is sent on: `application` (the bell, in the Application) and `contact` (each Contact). */
export interface CommunicationTypeTable extends Audit {
  id: Id;
  identifier: string;
}

/** A Communication goes on a type (Authentication Codes only on `contact`). */
export interface CommunicationCommunicationTypeTable extends Audit {
  id: Id;
  communication_id: string;
  communication_type_id: string;
}

/** A Communication that can never be turned off (Authentication Codes). */
export interface RequiredCommunicationTable extends Audit {
  id: Id;
  communication_id: string;
}

/** A Communication sent to an account on the `application` type: an entry in its bell. */
export interface ApplicationCommunicationTable extends Audit {
  id: Id;
  account_id: string;
  /** The Application whose bell it is in (with `account_id`, an Application Account). */
  application_id: string;
  communication_id: string;
}

/** When an entry of the bell was read. */
export interface ApplicationCommunicationReadTable extends Audit {
  id: Id;
  application_communication_id: string;
}

/** A Communication the account turned off in the Application (never a required one). */
export interface ApplicationCommunicationDisabledTable extends Audit {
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
export interface ApplicationAccountTable extends Audit {
  id: Id;
  account_id: string;
  application_id: string;
}

/** A Communication turned off for one Contact of an account (never a required one). */
export interface ContactCommunicationDisabledTable extends Audit {
  id: Id;
  account_contact_id: string;
  communication_id: string;
}

/** A git branch files are stored under (`index`, `development`, `<feature>.development`); it goes after its files. */
export interface BranchTable extends Audit {
  id: Id;
  identifier: string;
}

/** An area of an application files belong to (`account`). */
export interface FileAreaTable extends Audit {
  id: Id;
  identifier: string;
}

/** A thing files are (`avatar`). */
export interface FileThingTable extends Audit {
  id: Id;
  identifier: string;
}

/** A type of file (`png`), with its media type and extension. */
export interface FileTypeTable extends Audit {
  id: Id;
  identifier: string;
  content_type: string;
  extension: string;
}

/** A stored file: the object is in storage, at a key derived from this row and its kinds (see `fileKey`). */
export interface FileTable extends Audit {
  id: Id;
  application_id: string;
  branch_id: string;
  file_area_id: string;
  file_thing_id: string;
  file_type_id: string;
  byte_size: number;
}

/** An account's Avatar. */
export interface AccountAvatarTable extends Audit {
  id: Id;
  account_id: string;
  file_id: string;
}

/** The last day an account was active (its own Sign Ins and the use of its Accesses), kept at most once a day. */
export interface AccountActivityTable extends Audit {
  id: Id;
  account_id: string;
  /** A date (`yyyy-mm-dd`, UTC). */
  active_on: ColumnType<Date, Date | string, Date | string>;
}

/** A stage of inactivity warnings: how many months before the deletion (`six-months`: 6). */
export interface InactivityWarningStageTable extends Audit {
  id: Id;
  identifier: string;
  months_before_deletion: number;
}

/** An inactivity warning sent to an account at a stage, each once per idle period. */
export interface InactivityWarningTable extends Audit {
  id: Id;
  account_id: string;
  inactivity_warning_stage_id: string;
}

/** A language, by its BCP 47 identifier (`en`, `pt`). */
export interface LanguageTable extends Audit {
  id: Id;
  identifier: string;
}

/** A language an Application speaks (English always, as the default). */
export interface ApplicationLanguageTable extends Audit {
  id: Id;
  application_id: string;
  language_id: string;
}

/** The one language an account is written to in (none: English). */
export interface AccountLanguageTable extends Audit {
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
  access_kind: AccessKindTable;
  access_expiry: AccessExpiryTable;
  access_authentication: AccessAuthenticationTable;
  access_action_create: AccessActionWayTable<"create">;
  access_action_read: AccessActionWayTable<"read">;
  access_action_write: AccessActionWayTable<"write">;
  access_action_delete: AccessActionWayTable<"delete">;
  application: ApplicationTable;
  application_account: ApplicationAccountTable;
  application_address: ApplicationAddressTable;
  application_secret: ApplicationSecretTable;
  action: ActionTable;
  action_create: ActionWayTable;
  action_read: ActionWayTable;
  action_write: ActionWayTable;
  action_delete: ActionWayTable;
  authentication_required_action_create: AuthenticationRequiredActionWayTable<"create">;
  authentication_required_action_read: AuthenticationRequiredActionWayTable<"read">;
  authentication_required_action_write: AuthenticationRequiredActionWayTable<"write">;
  authentication_required_action_delete: AuthenticationRequiredActionWayTable<"delete">;
  role: RoleTable;
  account_role: AccountRoleTable;
  role_action_create: RoleActionWayTable<"create">;
  role_action_read: RoleActionWayTable<"read">;
  role_action_write: RoleActionWayTable<"write">;
  role_action_delete: RoleActionWayTable<"delete">;
  role_action_create_permission: RoleActionWayTypeTable<"create">;
  role_action_read_permission: RoleActionWayTypeTable<"read">;
  role_action_write_permission: RoleActionWayTypeTable<"write">;
  role_action_delete_permission: RoleActionWayTypeTable<"delete">;
  role_action_create_prohibition: RoleActionWayTypeTable<"create">;
  role_action_read_prohibition: RoleActionWayTypeTable<"read">;
  role_action_write_prohibition: RoleActionWayTypeTable<"write">;
  role_action_delete_prohibition: RoleActionWayTypeTable<"delete">;
  rule: RuleTable;
  rule_punishment: RulePunishmentTable;
  rule_punishment_duration: RulePunishmentDurationTable;
  punishment_role: PunishmentRoleTable;
  punishment: PunishmentTable;
  issued_punishment: IssuedPunishmentTable;
  issued_punishment_end: IssuedPunishmentEndTable;
  issued_punishment_identifier: IssuedPunishmentIdentifierTable;
  issued_punishment_contact: IssuedPunishmentContactTable;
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
