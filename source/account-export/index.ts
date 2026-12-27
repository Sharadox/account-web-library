import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import { decryptAccountName } from "@sharadox/account-web-library/account-name-field";
import { decryptEmailAddress } from "@sharadox/account-web-library/email-address-field";
import { decryptIdentifierValue } from "@sharadox/account-web-library/identifier-value-field";
import { decryptPunishmentReviewStatement } from "@sharadox/account-web-library/punishment-review-statement-field";
import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountExport, AccountExportContribution } from "@sharadox/account-web-library/account-export/type";
import { readLastActiveDay } from "@sharadox/account-web-library/account-activity";
import { readCurrentAccountKey } from "@sharadox/account-web-library/account-key-read";
import { listAccesses } from "@sharadox/account-web-library/access-list";
import { readEveryPage } from "@sharadox/account-web-library/page";
import { activeIssuedPunishments } from "@sharadox/account-web-library/punishment-list";
import { listAccountRoles } from "@sharadox/account-web-library/role";
import { readFiles } from "@sharadox/account-web-library/file-record";

const iso = (date: Date) => date.toISOString();
const isoOrNull = (date: Date | null) => (date === null ? null : date.toISOString());

/**
 * Everything the account model keeps about an account, for downloading one's own data (GDPR articles 15 and 20):
 * its Name, creation and last active day, Identifier, Emails, Authentication Methods, Accesses with their specific Authorizations, Roles given
 * by hand (the Index Role included), Applications owned,
 * the Communications in its bell, those it turned off, Avatar and the issued Punishments in force (with the Roles they give) and their
 * Reviews; and what other Applications keep about it (`contributions`, a sub-Application's data, each read with the
 * account's id and `now`, under its Application's identifier: everything one download, GDPR article 15). Never a
 * secret, a token or a hash. Undefined for an account that doesn't exist (no contribution is asked); a contribution
 * that fails fails the download. The Name, Identifier, Emails and Punishment Review statements are opened with the
 * server's field keyring: the download holds them in plain text.
 *
 * @example
 * const data = await exportAccount(database, { keyring, accountId, contributions: [{ applicationIdentifier: "platform", read: exportPlatformData }] });
 * return Response.json(data, { headers: { "Content-Disposition": 'attachment; filename="account.json"' } });
 */
export async function exportAccount(
  database: Kysely<AccountDatabase>,
  {
    keyring,
    accountId,
    now = Date.now(),
    contributions = [],
  }: {
    keyring: FieldKeyring;
    accountId: string;
    now?: number;
    contributions?: readonly AccountExportContribution[];
  },
): Promise<AccountExport | undefined> {
  const account = await database
    .selectFrom("account")
    .innerJoin("account_identifier", "account_identifier.account_id", "account.id")
    .innerJoin("identifier", "identifier.id", "account_identifier.identifier_id")
    .select(["account.name_ciphertext", "account.created_at", "identifier.value_ciphertext"])
    .where("account.id", "=", accountId)
    .executeTakeFirst();
  if (!account) return undefined;
  const lastActiveOn = (await readLastActiveDay(database, { accountId }))!;
  const methodRows = await database
    .selectFrom("authentication_method")
    .leftJoin(
      "contact_authentication_method",
      "contact_authentication_method.authentication_method_id",
      "authentication_method.id",
    )
    .leftJoin("account_contact", "account_contact.id", "contact_authentication_method.account_contact_id")
    .leftJoin("email", "email.contact_id", "account_contact.contact_id")
    .leftJoin("contact", "contact.id", "account_contact.contact_id")
    .leftJoin(
      "device_authentication_method",
      "device_authentication_method.authentication_method_id",
      "authentication_method.id",
    )
    .leftJoin("passkey", "passkey.device_authentication_method_id", "device_authentication_method.id")
    .leftJoin(
      "required_authentication_method",
      "required_authentication_method.authentication_method_id",
      "authentication_method.id",
    )
    .select((expression) => [
      expression("required_authentication_method.id", "is not", null).$castTo<boolean>().as("required"),
      "authentication_method.created_at",
      "email.address_ciphertext",
      "contact.created_at as contact_created_at",
      "passkey.id as passkey_id",
    ])
    .where("authentication_method.account_id", "=", accountId)
    .orderBy("authentication_method.created_at")
    .orderBy("authentication_method.id")
    .execute();
  const methods = await Promise.all(
    methodRows.map(async ({ address_ciphertext, ...method }) => ({
      ...method,
      address: address_ciphertext === null ? null : await decryptEmailAddress(keyring, address_ciphertext),
    })),
  );
  // Whether end-to-end encryption is set up: never its keys or wraps, which only the person's devices open.
  const current = await readCurrentAccountKey(database, { accountId });
  // Every Access kept, expired ones too until the daily cleanup, oldest first.
  const accesses = (await readEveryPage((page) => listAccesses(database, { accountId, now: 0, ...page }))).reverse();
  const authenticated = await database
    .selectFrom("access_authentication")
    .innerJoin("access", "access.id", "access_authentication.access_id")
    .select(["access_authentication.access_id", "access_authentication.authenticated_at"])
    .where("access.account_id", "=", accountId)
    .execute();
  const roles = await readEveryPage((page) => listAccountRoles(database, { accountId, includeIndex: true, ...page }));
  const applications = await database
    .selectFrom("application")
    .select(["identifier", "created_at"])
    .where("owner_account_id", "=", accountId)
    .orderBy("identifier")
    .execute();
  const applicationAccounts = await database
    .selectFrom("application_account")
    .innerJoin("application", "application.id", "application_account.application_id")
    .select(["application.identifier", "application_account.created_at"])
    .where("application_account.account_id", "=", accountId)
    .orderBy("application.identifier")
    .execute();
  const communications = await database
    .selectFrom("application_communication")
    .innerJoin("communication", "communication.id", "application_communication.communication_id")
    .innerJoin("application", "application.id", "application_communication.application_id")
    .leftJoin(
      "application_communication_read",
      "application_communication_read.application_communication_id",
      "application_communication.id",
    )
    .select([
      "application.identifier as application_identifier",
      "communication.identifier",
      "application_communication.created_at",
      "application_communication_read.created_at as read_at",
    ])
    .where("application_communication.account_id", "=", accountId)
    .orderBy("application_communication.created_at")
    .orderBy("application_communication.id")
    .execute();
  const disabledInApplication = await database
    .selectFrom("application_communication_disabled")
    .innerJoin("communication", "communication.id", "application_communication_disabled.communication_id")
    .innerJoin("application", "application.id", "application_communication_disabled.application_id")
    .select(["communication.identifier", "application.identifier as application_identifier"])
    .where("application_communication_disabled.account_id", "=", accountId)
    .execute();
  const disabledForContactRows = await database
    .selectFrom("contact_communication_disabled")
    .innerJoin("communication", "communication.id", "contact_communication_disabled.communication_id")
    .innerJoin("account_contact", "account_contact.id", "contact_communication_disabled.account_contact_id")
    .innerJoin("email", "email.contact_id", "account_contact.contact_id")
    .select(["communication.identifier", "email.address_ciphertext"])
    .where("account_contact.account_id", "=", accountId)
    .execute();
  const disabledForContacts = await Promise.all(
    disabledForContactRows.map(async ({ identifier, address_ciphertext }) => ({
      identifier,
      address: await decryptEmailAddress(keyring, address_ciphertext),
    })),
  );
  const disabled = [
    ...disabledInApplication.map(({ identifier, application_identifier }) => ({
      identifier,
      type: "application" as const,
      applicationIdentifier: application_identifier,
      address: null,
    })),
    ...disabledForContacts.map(({ identifier, address }) => ({
      identifier,
      type: "contact" as const,
      applicationIdentifier: null,
      address,
    })),
  ].sort((one, other) =>
    `${one.identifier} ${one.type} ${one.applicationIdentifier ?? one.address}`.localeCompare(
      `${other.identifier} ${other.type} ${other.applicationIdentifier ?? other.address}`,
    ),
  );
  const languageRow = await database
    .selectFrom("account_language")
    .innerJoin("language", "language.id", "account_language.language_id")
    .select("language.identifier")
    .where("account_language.account_id", "=", accountId)
    .executeTakeFirstOrThrow();
  const avatarRow = await database
    .selectFrom("account_avatar")
    .select("file_id")
    .where("account_avatar.account_id", "=", accountId)
    .executeTakeFirst();
  const [avatar] = avatarRow ? await readFiles(database, { fileIds: [avatarRow.file_id] }) : [];
  const punishments = await activeIssuedPunishments(database, { accountId, now });
  const reviews =
    punishments.length === 0
      ? []
      : await database
          .selectFrom("punishment_review")
          .leftJoin(
            "punishment_review_decision",
            "punishment_review_decision.punishment_review_id",
            "punishment_review.id",
          )
          .leftJoin(
            "punishment_review_decision_upheld",
            "punishment_review_decision_upheld.punishment_review_decision_id",
            "punishment_review_decision.id",
          )
          .select([
            "punishment_review.issued_punishment_id",
            "punishment_review.statement_ciphertext",
            "punishment_review.created_at",
            "punishment_review_decision_upheld.id as upheld",
            "punishment_review_decision.created_at as decided_at",
          ])
          .where(
            "punishment_review.issued_punishment_id",
            "in",
            punishments.map(({ issuedPunishmentId }) => issuedPunishmentId),
          )
          .orderBy("punishment_review.created_at")
          .orderBy("punishment_review.id")
          .execute();
  const contributed = [];
  for (const { applicationIdentifier, read } of contributions)
    contributed.push({ applicationIdentifier, data: await read({ accountId, now }) });
  return {
    exportedAt: iso(new Date(now)),
    account: {
      name: await decryptAccountName(keyring, account.name_ciphertext),
      createdAt: iso(account.created_at),
      lastActiveOn,
    },
    identifier: await decryptIdentifierValue(keyring, account.value_ciphertext),
    emails: methods
      .filter((method) => method.address !== null)
      .map((method) => ({
        address: method.address!,
        required: method.required,
        createdAt: iso(method.contact_created_at!),
      })),
    authenticationMethods: methods.map((method) => ({
      type: method.address !== null ? "email" : method.passkey_id !== null ? "passkey" : "authenticator-application",
      required: method.required,
      createdAt: iso(method.created_at),
    })),
    accesses: accesses.map((access) => ({
      createdAt: iso(access.createdAt),
      expiresAt: isoOrNull(access.expiresAt),
      authenticatedAt: isoOrNull(
        authenticated.find(({ access_id }) => access_id === access.id)?.authenticated_at ?? null,
      ),
      type: access.type,
      applicationIdentifier: access.applicationIdentifier,
      authorizations: access.actions,
    })),
    roles,
    applications: applications.map((application) => ({
      identifier: application.identifier,
      createdAt: iso(application.created_at),
    })),
    applicationAccounts: applicationAccounts.map((applicationAccount) => ({
      applicationIdentifier: applicationAccount.identifier,
      createdAt: iso(applicationAccount.created_at),
    })),
    communications: communications.map((communication) => ({
      applicationIdentifier: communication.application_identifier,
      identifier: communication.identifier,
      createdAt: iso(communication.created_at),
      readAt: isoOrNull(communication.read_at),
    })),
    disabledCommunications: disabled,
    language: languageRow.identifier,
    avatar: avatar
      ? { contentType: avatar.contentType, byteSize: avatar.byteSize, createdAt: iso(avatar.createdAt) }
      : null,
    issuedPunishments: await Promise.all(
      punishments.map(async (punishment) => ({
        applicationIdentifier: punishment.applicationIdentifier,
        punishmentIdentifier: punishment.punishmentIdentifier,
        ruleIdentifier: punishment.ruleIdentifier,
        roleIdentifiers: punishment.roleIdentifiers,
        createdAt: iso(punishment.createdAt),
        endsAt: isoOrNull(punishment.endsAt),
        reviews: await Promise.all(
          reviews
            .filter(({ issued_punishment_id }) => issued_punishment_id === punishment.issuedPunishmentId)
            .map(async (review) => ({
              statement: await decryptPunishmentReviewStatement(keyring, review.statement_ciphertext),
              createdAt: iso(review.created_at),
              decision:
                review.upheld === null ? null : { outcome: "upheld" as const, decidedAt: iso(review.decided_at!) },
            })),
        ),
      })),
    ),
    encryption: { setUp: current !== undefined, generation: current?.generation ?? null },
    contributions: contributed,
  };
}
