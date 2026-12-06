import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountExport } from "@sharadox/account-web-library/account-export/type";
import { activePenalties } from "@sharadox/account-web-library/penalty-list";

const iso = (date: Date) => date.toISOString();
const isoOrNull = (date: Date | null) => (date === null ? null : date.toISOString());

/**
 * Everything the account model keeps about an account, for downloading one's own data (GDPR articles 15 and 20):
 * its Name, Identifier, Emails, Authentication Methods, Accesses, Authorization Groups, Applications owned,
 * Notifications, disabled Communications, Avatar and the Penalties in force with their Reviews. Never a secret, a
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
    .select([
      "authentication_method.required",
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
    .leftJoin("access_application", "access_application.access_id", "access.id")
    .leftJoin("application", "application.id", "access_application.application_id")
    .select(["access.id", "access.created_at", "access.expires_at", "access.authenticated_at", "application.key"])
    .where("access.account_id", "=", accountId)
    .orderBy("access.created_at")
    .orderBy("access.id")
    .execute();
  const accessActions = await database
    .selectFrom("access_action")
    .innerJoin("access", "access.id", "access_action.access_id")
    .innerJoin("action", "action.id", "access_action.action_id")
    .innerJoin("application", "application.id", "action.application_id")
    .select(["access_action.access_id", "application.key as application_key", "action.key as action_key"])
    .where("access.account_id", "=", accountId)
    .orderBy("application.key")
    .orderBy("action.key")
    .execute();
  const groups = await database
    .selectFrom("account_authorization_group")
    .innerJoin("authorization_group", "authorization_group.id", "account_authorization_group.authorization_group_id")
    .innerJoin("application", "application.id", "authorization_group.application_id")
    .select(["application.key as application_key", "authorization_group.key as group_key"])
    .where("account_authorization_group.account_id", "=", accountId)
    .orderBy("application.key")
    .orderBy("authorization_group.key")
    .execute();
  const applications = await database
    .selectFrom("application")
    .select(["key", "created_at"])
    .where("owner_account_id", "=", accountId)
    .orderBy("key")
    .execute();
  const notifications = await database
    .selectFrom("notification")
    .leftJoin("notification_read", "notification_read.notification_id", "notification.id")
    .select(["notification.key", "notification.created_at", "notification_read.read_at"])
    .where("notification.account_id", "=", accountId)
    .orderBy("notification.created_at")
    .orderBy("notification.id")
    .execute();
  const disabled = await database
    .selectFrom("communication_disabled")
    .select("key")
    .where("account_id", "=", accountId)
    .orderBy("key")
    .execute();
  const avatar = await database
    .selectFrom("account_avatar")
    .innerJoin("file", "file.id", "account_avatar.file_id")
    .select(["file.content_type", "file.byte_size", "file.created_at"])
    .where("account_avatar.account_id", "=", accountId)
    .executeTakeFirst();
  const penalties = await activePenalties(database, { accountId, now });
  const reviews =
    penalties.length === 0
      ? []
      : await database
          .selectFrom("penalty_review")
          .leftJoin("penalty_review_decision", "penalty_review_decision.penalty_review_id", "penalty_review.id")
          .select([
            "penalty_review.penalty_id",
            "penalty_review.statement",
            "penalty_review.created_at",
            "penalty_review_decision.outcome",
            "penalty_review_decision.decided_at",
          ])
          .where(
            "penalty_review.penalty_id",
            "in",
            penalties.map(({ penaltyId }) => penaltyId),
          )
          .orderBy("penalty_review.created_at")
          .orderBy("penalty_review.id")
          .execute();
  return {
    exportedAt: iso(new Date(now)),
    account: { name: account.name, createdAt: iso(account.created_at) },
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
      applicationKey: access.key,
      actions: accessActions
        .filter(({ access_id }) => access_id === access.id)
        .map((action) => ({ applicationKey: action.application_key, actionKey: action.action_key })),
    })),
    authorizationGroups: groups.map((group) => ({ applicationKey: group.application_key, groupKey: group.group_key })),
    applications: applications.map((application) => ({ key: application.key, createdAt: iso(application.created_at) })),
    notifications: notifications.map((notification) => ({
      key: notification.key,
      createdAt: iso(notification.created_at),
      readAt: isoOrNull(notification.read_at),
    })),
    disabledCommunications: disabled.map(({ key }) => key),
    avatar: avatar
      ? { contentType: avatar.content_type, byteSize: avatar.byte_size, createdAt: iso(avatar.created_at) }
      : null,
    penalties: penalties.map((penalty) => ({
      applicationKey: penalty.applicationKey,
      ruleKey: penalty.ruleKey,
      ban: penalty.ban,
      createdAt: iso(penalty.createdAt),
      endsAt: isoOrNull(penalty.endsAt),
      reviews: reviews
        .filter(({ penalty_id }) => penalty_id === penalty.penaltyId)
        .map((review) => ({
          statement: review.statement,
          createdAt: iso(review.created_at),
          decision: review.outcome === null ? null : { outcome: review.outcome, decidedAt: iso(review.decided_at!) },
        })),
    })),
  };
}
