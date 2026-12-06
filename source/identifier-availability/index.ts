import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { checkIdentifier } from "@sharadox/account-web-library/identifier";
import type {
  IdentifierAsker,
  IdentifierAvailability,
  IdentifierStatus,
} from "@sharadox/account-web-library/identifier-availability/type";

/**
 * Who holds an Identifier: nobody, the asking account, another account, or nobody but a Punishment. An Identifier left
 * without an account may be taken by anyone, unless an active Punishment holds it: then only by the person it belongs
 * to, recognized by one of their Contacts carrying the same Punishment (deleting an account doesn't escape a Punishment,
 * and nobody else inherits it). `lock` locks the Identifier's row until the transaction ends.
 *
 * @example
 * const holder = await identifierStatus(transaction, { value: "ana", contactIds: [contactId], lock: true });
 */
export async function identifierStatus(
  database: Kysely<AccountDatabase>,
  { value, accountId, contactIds = [], now = Date.now(), lock = false }: IdentifierAsker & { lock?: boolean },
): Promise<IdentifierStatus> {
  const check = checkIdentifier(value);
  if (!check.valid) return { status: "invalid" };
  const query = database
    .selectFrom("identifier")
    .leftJoin("account_identifier", "account_identifier.identifier_id", "identifier.id")
    .select(["identifier.id", "account_identifier.account_id"])
    .where((expression) => expression(expression.fn("lower", ["identifier.value"]), "=", check.key));
  const row = await (lock ? query.forUpdate("identifier") : query).executeTakeFirst();
  if (!row) return { status: "free" };
  if (row.account_id !== null)
    return row.account_id === accountId ? { status: "own", identifierId: row.id } : { status: "taken" };
  const unshared = await database
    .selectFrom("punishment_identifier")
    .innerJoin("punishment", "punishment.id", "punishment_identifier.punishment_id")
    .select("punishment.id")
    .where("punishment_identifier.identifier_id", "=", row.id)
    .where((expression) =>
      expression.or([
        expression("punishment.ends_at", "is", null),
        expression("punishment.ends_at", ">", new Date(now)),
      ]),
    )
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("punishment_contact")
            .select("punishment_contact.id")
            .whereRef("punishment_contact.punishment_id", "=", "punishment.id")
            .where((expression) =>
              expression.or([
                expression("punishment_contact.contact_id", "in", [
                  ...contactIds,
                  "00000000-0000-7000-8000-000000000000",
                ]),
                expression(
                  "punishment_contact.contact_id",
                  "in",
                  expression
                    .selectFrom("account_contact")
                    .select("account_contact.contact_id")
                    .where("account_contact.account_id", "=", accountId ?? "00000000-0000-7000-8000-000000000000"),
                ),
              ]),
            ),
        ),
      ),
    )
    .executeTakeFirst();
  return unshared ? { status: "punishment" } : { status: "orphan", identifierId: row.id };
}

/**
 * Whether an Identifier can be taken by the asker (an account changing its Identifier, or a person creating an
 * account with the Contacts they proved), for the form's live answer. See `identifierStatus` for the rules.
 *
 * @example
 * await identifierAvailability(database, { value: "ana", accountId }); // { available: false, reason: "taken" }
 */
export async function identifierAvailability(
  database: Kysely<AccountDatabase>,
  asker: IdentifierAsker,
): Promise<IdentifierAvailability> {
  const { status } = await identifierStatus(database, asker);
  if (status === "free" || status === "orphan" || status === "own") return { available: true };
  return { available: false, reason: status };
}
