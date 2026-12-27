import { defineFieldRegistry } from "@sharadox/field-encryption-web-library/field-registry";
import type { FieldRegistry, FieldRegistryEntry } from "@sharadox/field-encryption-web-library/field-registry/type";
import { ACCOUNT_SCHEMA } from "@sharadox/account-web-library/account-system-schema";

/**
 * How each kind of column is protected, and why (the reason is an internationalization key):
 *
 * - `server`: Encrypted on Our Servers (`field-encryption-web-library`), the server opening it to show it;
 * - `server-email`: the same, the Email opened only to send to it;
 * - `server-secret`: an Authenticator Application's secret, encrypted with a key derived from the root secret;
 * - `end-to-end`: Encrypted End to End: wrapped by the person's own keys, which our servers never hold;
 * - the rest Not Encrypted: `link` (ids and the links between rows, which the server follows), `time` (times and
 *   dates it sorts by and checks), `number` (counts it adds up and compares), `hash` (one-way already: tokens, codes,
 *   challenges, rate-limit keys), `setting` (an Application's own settings: identifiers, return addresses),
 *   `public-key` (public by nature), `passkey-identifier` (the identifier the person's device gives its passkey),
 *   `salt` (not secret by design), `record` (the system's own records: migrations, spending caps).
 */
const KINDS = {
  server: { protection: "server", reason: "shown-by-server" },
  "server-email": { protection: "server", reason: "email-opened-to-send" },
  "server-secret": { protection: "server", reason: "secret-opened-to-check" },
  "end-to-end": { protection: "end-to-end" },
  link: { protection: "none", reason: "link-used-by-server" },
  time: { protection: "none", reason: "time-used-by-server" },
  number: { protection: "none", reason: "number-used-by-server" },
  hash: { protection: "none", reason: "hash-one-way" },
  setting: { protection: "none", reason: "application-setting" },
  "public-key": { protection: "none", reason: "public-key" },
  "passkey-identifier": { protection: "none", reason: "passkey-identifier" },
  salt: { protection: "none", reason: "salt-not-secret" },
  record: { protection: "none", reason: "system-record" },
} as const satisfies Record<string, { protection: FieldRegistryEntry["protection"]; reason?: string }>;

/** The columns every table has: its id and the audit columns. */
const EVERY_TABLE = {
  id: "link",
  created_at: "time",
  created_by: "link",
  last_updated_at: "time",
  last_updated_by: "link",
} as const satisfies Record<string, keyof typeof KINDS>;

/**
 * Every table of the account system's schema (the protection library's included) and its own columns' kinds. An
 * encrypted column is listed by its name before encryption (`name`), standing for its `<column>_ciphertext` and
 * `<column>_index`.
 */
const TABLES: Readonly<Record<string, Readonly<Record<string, keyof typeof KINDS>>>> = {
  access: { account_id: "link", token_hash: "hash", application_id: "link" },
  access_action_create: { access_id: "link", action_create_id: "link" },
  access_action_delete: { access_id: "link", action_delete_id: "link" },
  access_action_read: { access_id: "link", action_read_id: "link" },
  access_action_write: { access_id: "link", action_write_id: "link" },
  access_application: { access_id: "link" },
  access_artificial_intelligence: { access_id: "link" },
  access_authentication: { access_id: "link", authenticated_at: "time" },
  access_device_share: { access_id: "link", share_ciphertext: "end-to-end" },
  access_expiry: { access_id: "link", expires_at: "time" },
  access_human: { access_id: "link" },
  access_key: { access_id: "link", encryption_public_key: "public-key", signing_public_key: "public-key" },
  access_no_action: { access_id: "link" },
  account: { name: "server" },
  account_activity: { account_id: "link", active_on: "time" },
  account_avatar: { account_id: "link", file_id: "link" },
  account_contact: { account_id: "link", contact_id: "link" },
  account_identifier: { account_id: "link", identifier_id: "link" },
  account_key: {
    account_id: "link",
    generation: "number",
    encryption_public_key: "public-key",
    signing_public_key: "public-key",
    private_key_ciphertext: "end-to-end",
  },
  account_key_passkey_wrap: { account_key_id: "link", passkey_id: "link", salt: "salt", wrapped_key: "end-to-end" },
  account_key_recovery_wrap: { account_key_id: "link", wrapped_key: "end-to-end" },
  account_language: { account_id: "link", language_id: "link" },
  account_migration: { name: "record", checksum: "record", applied_at: "time" },
  account_role: { account_id: "link", role_id: "link" },
  action: { application_id: "link", identifier: "setting" },
  action_create: { action_id: "link" },
  action_delete: { action_id: "link" },
  action_read: { action_id: "link" },
  action_write: { action_id: "link" },
  application: { identifier: "setting", owner_account_id: "link" },
  application_account: { account_id: "link", application_id: "link" },
  application_address: { application_id: "link", address: "setting" },
  application_closed: { application_id: "link" },
  application_communication: { account_id: "link", communication_id: "link", application_id: "link" },
  application_communication_disabled: { account_id: "link", communication_id: "link", application_id: "link" },
  application_communication_read: { application_communication_id: "link" },
  application_language: { application_id: "link", language_id: "link" },
  application_secret: { application_id: "link", secret_hash: "hash" },
  authentication_code: { contact_id: "link", code_hash: "hash", attempt_count: "number", expires_at: "time" },
  authentication_method: { account_id: "link" },
  authentication_required_action_create: { action_create_id: "link" },
  authentication_required_action_delete: { action_delete_id: "link" },
  authentication_required_action_read: { action_read_id: "link" },
  authentication_required_action_write: { action_write_id: "link" },
  authenticator_application: {
    device_authentication_method_id: "link",
    secret_ciphertext: "server-secret",
    last_used_step: "number",
  },
  authorization_code: {
    application_id: "link",
    account_id: "link",
    code_hash: "hash",
    code_challenge: "hash",
    expires_at: "time",
  },
  branch: { identifier: "setting" },
  communication: { identifier: "setting" },
  communication_application: { communication_id: "link" },
  communication_contact: { communication_id: "link" },
  contact: {},
  contact_authentication_method: { authentication_method_id: "link", account_contact_id: "link" },
  contact_communication_disabled: { account_contact_id: "link", communication_id: "link" },
  declared_communication: { communication_id: "link", application_id: "link" },
  device_authentication_method: { authentication_method_id: "link" },
  email: { contact_id: "link", address: "server-email" },
  file: { application_id: "link", byte_size: "number", branch_id: "link" },
  file_account_avatar: { file_id: "link" },
  file_avif: { file_id: "link" },
  file_gif: { file_id: "link" },
  file_jpeg: { file_id: "link" },
  file_png: { file_id: "link" },
  file_svg: { file_id: "link" },
  file_webp: { file_id: "link" },
  identifier: { value: "server" },
  inactivity_warning_one_month: { account_id: "link" },
  inactivity_warning_six_months: { account_id: "link" },
  inactivity_warning_three_months: { account_id: "link" },
  issued_punishment: { rule_id: "link", punishment_id: "link" },
  issued_punishment_contact: { issued_punishment_id: "link", contact_id: "link" },
  issued_punishment_end: { issued_punishment_id: "link", ends_at: "time" },
  issued_punishment_identifier: { issued_punishment_id: "link", identifier_id: "link" },
  language: { identifier: "setting" },
  passkey: {
    device_authentication_method_id: "link",
    credential_identifier: "passkey-identifier",
    public_key: "public-key",
    sign_count: "number",
  },
  passkey_challenge: { challenge_hash: "hash", expires_at: "time" },
  passkey_challenge_account: { passkey_challenge_id: "link", account_id: "link" },
  passkey_prf: { passkey_id: "link" },
  passkey_transport_ble: { passkey_id: "link" },
  passkey_transport_cable: { passkey_id: "link" },
  passkey_transport_hybrid: { passkey_id: "link" },
  passkey_transport_internal: { passkey_id: "link" },
  passkey_transport_nfc: { passkey_id: "link" },
  passkey_transport_smart_card: { passkey_id: "link" },
  passkey_transport_usb: { passkey_id: "link" },
  protection_migration: { name: "record", checksum: "record", applied_at: "time" },
  punishment: { application_id: "link", identifier: "setting" },
  punishment_review: { issued_punishment_id: "link", statement: "server" },
  punishment_review_decision: { punishment_review_id: "link" },
  punishment_review_decision_upheld: { punishment_review_decision_id: "link" },
  punishment_role: { punishment_id: "link", role_id: "link" },
  rate_limit_bucket: { key: "hash", tokens: "number", updated_at: "time" },
  required_authentication_method: { authentication_method_id: "link" },
  required_communication: { communication_id: "link" },
  role: { application_id: "link", identifier: "setting" },
  role_action_create: { role_id: "link", action_create_id: "link" },
  role_action_create_permission: { role_action_create_id: "link" },
  role_action_create_prohibition: { role_action_create_id: "link" },
  role_action_delete: { role_id: "link", action_delete_id: "link" },
  role_action_delete_permission: { role_action_delete_id: "link" },
  role_action_delete_prohibition: { role_action_delete_id: "link" },
  role_action_read: { role_id: "link", action_read_id: "link" },
  role_action_read_permission: { role_action_read_id: "link" },
  role_action_read_prohibition: { role_action_read_id: "link" },
  role_action_write: { role_id: "link", action_write_id: "link" },
  role_action_write_permission: { role_action_write_id: "link" },
  role_action_write_prohibition: { role_action_write_id: "link" },
  role_entry: { role_id: "link", application_id: "link" },
  role_index: { role_id: "link", application_id: "link" },
  rule: { application_id: "link", identifier: "setting" },
  rule_punishment: { rule_id: "link", punishment_id: "link" },
  rule_punishment_duration: { rule_punishment_id: "link", seconds: "number" },
  spending_cap_usage: { name: "record", period_start: "time", used: "number" },
  sub_application: { application_id: "link", parent_application_id: "link" },
  used_challenge: { expires_at: "time" },
};

/**
 * How every column the account system stores is protected (Encrypted on Our Servers, Encrypted End to End, or Not
 * Encrypted with the reason), for an application's Encryption area and privacy policy: `field-encryption-web-library`'s
 * registry of the `account` schema. A test checks it lists every column the migrations make, and nothing else.
 *
 * @example
 * import { fieldProtection } from "@sharadox/field-encryption-web-library/field-registry";
 * fieldProtection(ACCOUNT_FIELD_REGISTRY, "account.email.address"); // "server"
 */
export const ACCOUNT_FIELD_REGISTRY: FieldRegistry = defineFieldRegistry(
  Object.entries(TABLES).flatMap(([table, columns]) =>
    Object.entries({ ...EVERY_TABLE, ...columns }).map(([column, kind]): FieldRegistryEntry => ({
      schema: ACCOUNT_SCHEMA,
      table,
      column,
      ...KINDS[kind],
    })),
  ),
);
