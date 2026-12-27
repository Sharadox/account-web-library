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
  /**
   * The Name (any display name, 1 to 50 characters), encrypted on our servers (`account-name-field`): read and
   * written only through `decryptAccountName` and `encryptAccountName`.
   */
  name_ciphertext: string;
}

/** An Identifier (`luis-pires`): unique without regard to case, kept after its account goes while a Punishment holds it. */
export interface IdentifierTable extends Audit {
  id: Id;
  /** The Identifier as written, encrypted on our servers (`identifier-value-field`). */
  value_ciphertext: string;
  /** Its blind index (lowercase), unique: how it is looked up and kept unique without regard to case. */
  value_index: string;
}

/** Links an account to its one Identifier. */
export interface AccountIdentifierTable extends Audit {
  id: Id;
  account_id: string;
  identifier_id: string;
}

/** A Contact: anything the system can send a Communication to; exactly one type row (only `email` now), checked at commit. */
export interface ContactTable extends Audit {
  id: Id;
}

/** The Email of a Contact: lowercase, unique. */
export interface EmailTable extends Audit {
  id: Id;
  contact_id: string;
  /** The address, lowercase, encrypted on our servers (`email-address-field`); opened only to send to it. */
  address_ciphertext: string;
  /** Its blind index (lowercase), unique: how it is looked up. */
  address_index: string;
}

/** Links an account to one of its Contacts (a Contact belongs to one account at most). */
export interface AccountContactTable extends Audit {
  id: Id;
  account_id: string;
  contact_id: string;
}

/**
 * An Authentication Method: exactly one of `contact_authentication_method` and `device_authentication_method`, checked
 * at commit (Required when it has a `required_authentication_method` row).
 */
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

/**
 * A passkey: a Device that is a WebAuthn credential (since 0019; a Device is exactly one of `authenticator_application`
 * and `passkey`). Its transports are presence tables (`passkey_transport_<transport>`), and `passkey_prf` says its
 * authenticator gives the PRF extension.
 */
export interface PasskeyTable extends Audit {
  id: Id;
  device_authentication_method_id: string;
  /** The credential's id, base64url, as the authenticator gave it. */
  credential_identifier: string;
  /** The credential's COSE public key. */
  public_key: Uint8Array;
  /** The authenticator's signature counter as last seen (0: the authenticator keeps none). */
  sign_count: ColumnType<string | number, number | bigint, number | bigint>;
}

/**
 * One generation of an account's end-to-end keys (the newest is current): the public keys (X25519 for encryption,
 * Ed25519 for signing, base64url) and the private keys, encrypted in the account's client under the account key
 * (`e2e1.…`). The server never sees the account key or the private keys.
 */
export interface AccountKeyTable extends Audit {
  id: Id;
  account_id: string;
  generation: number;
  encryption_public_key: string;
  signing_public_key: string;
  private_key_ciphertext: string;
}

/** The account key wrapped by a passkey's PRF output (HKDF with `salt`), one per passkey of the same account. */
export interface AccountKeyPasskeyWrapTable extends Audit {
  id: Id;
  account_key_id: string;
  passkey_id: string;
  salt: string;
  wrapped_key: string;
}

/** The account key wrapped by the recovery phrase: a row means the phrase is set up. */
export interface AccountKeyRecoveryWrapTable extends Audit {
  id: Id;
  account_key_id: string;
  wrapped_key: string;
}

/** An Access's device share (half of what opens the account key on that device), encrypted with the server's key. */
export interface AccessDeviceShareTable extends Audit {
  id: Id;
  access_id: string;
  share_ciphertext: string;
}

/** An artificial-intelligence Access's own public keys (base64url), which folders are shared to. */
export interface AccessKeyTable extends Audit {
  id: Id;
  access_id: string;
  encryption_public_key: string;
  signing_public_key: string;
}

/** A WebAuthn challenge, by its hash, used once within 5 minutes; a registration's names its account. */
export interface PasskeyChallengeTable extends Audit {
  id: Id;
  challenge_hash: string;
  expires_at: Date;
}

/** The account a registration's challenge is for (presence: an authentication's names none). */
export interface PasskeyChallengeAccountTable extends Audit {
  id: Id;
  passkey_challenge_id: string;
  account_id: string;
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
}

/**
 * A row giving a thing one of its type values: each value is a table of its own (`access_human`, `file_png`), never a
 * table of type identifiers with a type id column. `Column` names the thing (`access_id`), unique in the table.
 */
export type TypeRowTable<Column extends string> = Audit & { id: Id } & { [Name in Column]: string };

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

/** An Application's Index Role (a type of Role: one per Application), which every account using it is given. */
export interface RoleIndexTable extends Audit {
  id: Id;
  role_id: string;
  application_id: string;
}

/** An Application's entry Role (0022, a type of Role: one per Application): the accounts let in while it is closed. */
export interface RoleEntryTable extends Audit {
  id: Id;
  role_id: string;
  application_id: string;
}

/** An Application not open yet (0022, a presence table): only its entry Role's accounts get in. */
export interface ApplicationClosedTable extends Audit {
  id: Id;
  application_id: string;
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
  /** What the person wrote, 1 to 2,000 characters, encrypted on our servers (`punishment-review-statement-field`). */
  statement_ciphertext: string;
}

/**
 * The decision on a Punishment Review (decided at `created_at`), with exactly one outcome table row
 * (`punishment_review_decision_upheld`; a lifted Punishment is deleted, reviews and all).
 */
export interface PunishmentReviewDecisionTable extends Audit {
  id: Id;
  punishment_review_id: string;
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

/** A Communication that can never be turned off (Authentication Codes). */
export interface RequiredCommunicationTable extends Audit {
  id: Id;
  communication_id: string;
}

/** An Access that may do no Action at all (0021): an Application's own, from `client_credentials`. */
export interface AccessNoActionTable extends Audit {
  id: Id;
  access_id: string;
}

/** A Communication an Application declares (0021): the one Application that may send it through the account site. */
export interface DeclaredCommunicationTable extends Audit {
  id: Id;
  communication_id: string;
  application_id: string;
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

/**
 * A stored file: the object is in storage, at a key derived from this row, its branch, its use (`file_account_avatar`)
 * and its type (`file_png`), one row of each (see `fileKey`).
 */
export interface FileTable extends Audit {
  id: Id;
  application_id: string;
  branch_id: string;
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

/** A language, by its BCP 47 identifier in lowercase (`en`, `pt`): a record any Application may speak. */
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

/** The one language an account is written to in (English from its creation until it chooses another). */
export interface AccountLanguageTable extends Audit {
  id: Id;
  account_id: string;
  language_id: string;
}

/**
 * An Application that is a sub-Application of another (its parent), one level deep: a person's sign-in Access of the
 * parent works for its Actions, and the parent's Punishments may give its Roles.
 */
export interface SubApplicationTable extends Audit {
  id: Id;
  /** The sub-Application (at most one parent). */
  application_id: string;
  parent_application_id: string;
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
  access_human: TypeRowTable<"access_id">;
  access_artificial_intelligence: TypeRowTable<"access_id">;
  access_application: TypeRowTable<"access_id">;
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
  punishment_review_decision_upheld: TypeRowTable<"punishment_review_decision_id">;
  authorization_code: AuthorizationCodeTable;
  application_communication: ApplicationCommunicationTable;
  application_communication_read: ApplicationCommunicationReadTable;
  application_communication_disabled: ApplicationCommunicationDisabledTable;
  contact_communication_disabled: ContactCommunicationDisabledTable;
  file: FileTable;
  account_avatar: AccountAvatarTable;
  account_activity: AccountActivityTable;
  inactivity_warning_six_months: TypeRowTable<"account_id">;
  inactivity_warning_three_months: TypeRowTable<"account_id">;
  inactivity_warning_one_month: TypeRowTable<"account_id">;
  required_authentication_method: RequiredAuthenticationMethodTable;
  communication: CommunicationTable;
  communication_application: TypeRowTable<"communication_id">;
  communication_contact: TypeRowTable<"communication_id">;
  required_communication: RequiredCommunicationTable;
  declared_communication: DeclaredCommunicationTable;
  access_no_action: AccessNoActionTable;
  branch: BranchTable;
  file_account_avatar: TypeRowTable<"file_id">;
  file_png: TypeRowTable<"file_id">;
  file_jpeg: TypeRowTable<"file_id">;
  file_gif: TypeRowTable<"file_id">;
  file_webp: TypeRowTable<"file_id">;
  file_avif: TypeRowTable<"file_id">;
  file_svg: TypeRowTable<"file_id">;
  language: LanguageTable;
  application_language: ApplicationLanguageTable;
  account_language: AccountLanguageTable;
  sub_application: SubApplicationTable;
  role_index: RoleIndexTable;
  role_entry: RoleEntryTable;
  application_closed: ApplicationClosedTable;
  passkey: PasskeyTable;
  passkey_prf: TypeRowTable<"passkey_id">;
  passkey_transport_ble: TypeRowTable<"passkey_id">;
  passkey_transport_cable: TypeRowTable<"passkey_id">;
  passkey_transport_hybrid: TypeRowTable<"passkey_id">;
  passkey_transport_internal: TypeRowTable<"passkey_id">;
  passkey_transport_nfc: TypeRowTable<"passkey_id">;
  passkey_transport_smart_card: TypeRowTable<"passkey_id">;
  passkey_transport_usb: TypeRowTable<"passkey_id">;
  passkey_challenge: PasskeyChallengeTable;
  passkey_challenge_account: PasskeyChallengeAccountTable;
  account_key: AccountKeyTable;
  account_key_passkey_wrap: AccountKeyPasskeyWrapTable;
  account_key_recovery_wrap: AccountKeyRecoveryWrapTable;
  access_device_share: AccessDeviceShareTable;
  access_key: AccessKeyTable;
}

/** The account tables and protection-web-library's, as one server database has them. */
export type AccountServerDatabase = AccountDatabase & ProtectionDatabase;
