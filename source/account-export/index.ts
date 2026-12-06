import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountExport } from "@sharadox/account-web-library/account-export/type";
import { readLastActiveDay } from "@sharadox/account-web-library/account-activity";
import { activePunishments } from "@sharadox/account-web-library/punishment-list";

const iso = (date: Date) => date.toISOString();
const isoOrNull = (date: Date | null) => (date === null ? null : date.toISOString());

/**
 * Everything the account model keeps about an account, for downloading one's own data (GDPR articles 15 and 20):
 * its Name, creation and last active day, Identifier, Emails, Authentication Methods, Accesses, Authorization Groups, Applications owned,
 * Notifications, disabled Communications, Avatar and the Punishments in force with their Reviews. Never a secret, a
 * token or a hash. Undefined for an account that doesn't exist.
 *
 * @example
 * const data = await exportAccount(database, { accountId });
 * return Response.json(data, { headers: { "Content-Disposition": 'attachment; filename="account.json"' } });
 */
export async function exportAccount(
  database: Kysely<AccountDatabase>,
  { accountId, now = Date.now() }: { accountId: string; now?: number },
): Promise<AccountExport | undefined> {
  const account = await database
    .selectFrom("account")
    .innerJoin("account_identifier", "account_identifier.account_id", "account.id")
    .innerJoin("identifier", "identifier.id", "account_identifier.identifier_id")
    .select(["account.name", "account.created_at", "identifier.value"])
    .where("account.id", "=", accountId)
    .executeTakeFirst();
  if (!account) return undefined;
  const lastActiveOn = (await readLastActiveDay(database, { accountId }))!;
  const methods = await database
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
      "required_authentication_method",
      "required_authentication_method.authentication_method_id",
      "authentication_method.id",
    )
    .select((expression) => [
      expression("required_authentication_method.id", "is not", null).$castTo<boolean>().as("required"),
      "authentication_method.created_at",
      "email.address",
      "contact.created_at as contact_created_at",
    ])
    .where("authentication_method.account_id", "=", accountId)
    .orderBy("authentication_method.created_at")
    .orderBy("authentication_method.id")
    .execute();
  const accesses = await database
    .selectFrom("access")
    .innerJoin("application", "application.id", "access.application_id")
    .select([
      "access.id",
      "access.created_at",
      "access.expires_at",
      "access.authenticated_at",
      "application.identifier",
    ])
    .where("access.account_id", "=", accountId)
    .orderBy("access.created_at")
    .orderBy("access.id")
    .execute();
  const accessActions = await database
    .selectFrom("access_action")
    .innerJoin("access", "access.id", "access_action.access_id")
    .innerJoin("action", "action.id", "access_action.action_id")
    .innerJoin("application", "application.id", "action.application_id")
    .select([
      "access_action.access_id",
      "application.identifier as application_identifier",
      "action.identifier as action_identifier",
    ])
    .where("access.account_id", "=", accountId)
    .orderBy("application.identifier")
    .orderBy("action.identifier")
    .execute();
  const groups = await database
    .selectFrom("account_authorization_group")
    .innerJoin("authorization_group", "authorization_group.id", "account_authorization_group.authorization_group_id")
    .innerJoin("application", "application.id", "authorization_group.application_id")
    .select(["application.identifier as application_identifier", "authorization_group.identifier as group_identifier"])
    .where("account_authorization_group.account_id", "=", accountId)
    .orderBy("application.identifier")
    .orderBy("authorization_group.identifier")
    .execute();
  const applications = await database
    .selectFrom("application")
    .select(["identifier", "created_at"])
    .where("owner_account_id", "=", accountId)
    .orderBy("identifier")
    .execute();
  const notifications = await database
    .selectFrom("notification")
    .innerJoin("notification_type", "notification_type.id", "notification.notification_type_id")
    .leftJoin("notification_read", "notification_read.notification_id", "notification.id")
    .select(["notification_type.identifier", "notification.created_at", "notification_read.read_at"])
    .where("notification.account_id", "=", accountId)
    .orderBy("notification.created_at")
    .orderBy("notification.id")
    .execute();
  const disabled = await database
    .selectFrom("communication_disabled")
    .innerJoin("communication", "communication.id", "communication_disabled.communication_id")
    .select("communication.identifier")
    .where("communication_disabled.account_id", "=", accountId)
    .orderBy("communication.identifier")
    .execute();
  const language = await database
    .selectFrom("account_language")
    .innerJoin("language", "language.id", "account_language.language_id")
    .select("language.identifier")
    .where("account_language.account_id", "=", accountId)
    .executeTakeFirst();
  const avatar = await database
    .selectFrom("account_avatar")
    .innerJoin("file", "file.id", "account_avatar.file_id")
    .innerJoin("file_type", "file_type.id", "file.file_type_id")
    .select(["file_type.content_type", "file.byte_size", "file.created_at"])
    .where("account_avatar.account_id", "=", accountId)
    .executeTakeFirst();
  const punishments = await activePunishments(database, { accountId, now });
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
            "punishment_review_outcome",
            "punishment_review_outcome.id",
            "punishment_review_decision.punishment_review_outcome_id",
          )
          .select([
            "punishment_review.punishment_id",
            "punishment_review.statement",
            "punishment_review.created_at",
            "punishment_review_outcome.identifier as outcome",
            "punishment_review_decision.decided_at",
          ])
          .where(
            "punishment_review.punishment_id",
            "in",
            punishments.map(({ punishmentId }) => punishmentId),
          )
          .orderBy("punishment_review.created_at")
          .orderBy("punishment_review.id")
          .execute();
  return {
    exportedAt: iso(new Date(now)),
    account: { name: account.name, createdAt: iso(account.created_at), lastActiveOn },
    identifier: account.value,
    emails: methods
      .filter((method) => method.address !== null)
      .map((method) => ({
        address: method.address!,
        required: method.required,
        createdAt: iso(method.contact_created_at!),
      })),
    authenticationMethods: methods.map((method) => ({
      kind: method.address === null ? "authenticator-application" : "email",
      required: method.required,
      createdAt: iso(method.created_at),
    })),
    accesses: accesses.map((access) => ({
      createdAt: iso(access.created_at),
      expiresAt: isoOrNull(access.expires_at),
      authenticatedAt: isoOrNull(access.authenticated_at),
      applicationIdentifier: access.identifier,
      actions: accessActions
        .filter(({ access_id }) => access_id === access.id)
        .map((action) => ({
          applicationIdentifier: action.application_identifier,
          actionIdentifier: action.action_identifier,
        })),
    })),
    authorizationGroups: groups.map((group) => ({
      applicationIdentifier: group.application_identifier,
      groupIdentifier: group.group_identifier,
    })),
    applications: applications.map((application) => ({
      identifier: application.identifier,
      createdAt: iso(application.created_at),
    })),
    notifications: notifications.map((notification) => ({
      identifier: notification.identifier,
      createdAt: iso(notification.created_at),
      readAt: isoOrNull(notification.read_at),
    })),
    disabledCommunications: disabled.map(({ identifier }) => identifier),
    language: language?.identifier ?? null,
    avatar: avatar
      ? { contentType: avatar.content_type, byteSize: avatar.byte_size, createdAt: iso(avatar.created_at) }
      : null,
    punishments: punishments.map((punishment) => ({
      applicationIdentifier: punishment.applicationIdentifier,
      ruleIdentifier: punishment.ruleIdentifier,
      type: punishment.type,
      createdAt: iso(punishment.createdAt),
      endsAt: isoOrNull(punishment.endsAt),
      reviews: reviews
        .filter(({ punishment_id }) => punishment_id === punishment.punishmentId)
        .map((review) => ({
          statement: review.statement,
          createdAt: iso(review.created_at),
          decision:
            review.outcome === null
              ? null
              : { outcome: review.outcome as "upheld", decidedAt: iso(review.decided_at!) },
        })),
    })),
  };
}
