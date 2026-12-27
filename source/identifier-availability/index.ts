import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { checkIdentifier } from "@sharadox/account-web-library/identifier";
import { identifierValueIndex } from "@sharadox/account-web-library/identifier-value-field";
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
 * const holder = await identifierStatus(transaction, { keyring, value: "ana", contactIds: [contactId], lock: true });
 */
export async function identifierStatus(
  database: Kysely<AccountDatabase>,
  { keyring, value, accountId, contactIds = [], now = Date.now(), lock = false }: IdentifierAsker & { lock?: boolean },
): Promise<IdentifierStatus> {
  const check = checkIdentifier(value);
  if (!check.valid) return { status: "invalid" };
  const query = database
    .selectFrom("identifier")
    .leftJoin("account_identifier", "account_identifier.identifier_id", "identifier.id")
    .select(["identifier.id", "account_identifier.account_id"])
    .where("identifier.value_index", "=", await identifierValueIndex(keyring, check.key));
  const row = await (lock ? query.forUpdate("identifier") : query).executeTakeFirst();
  if (!row) return { status: "free" };
  if (row.account_id !== null)
    return row.account_id === accountId ? { status: "own", identifierId: row.id } : { status: "taken" };
  const unshared = await database
    .selectFrom("issued_punishment_identifier")
    .innerJoin("issued_punishment", "issued_punishment.id", "issued_punishment_identifier.issued_punishment_id")
    .leftJoin("issued_punishment_end", "issued_punishment_end.issued_punishment_id", "issued_punishment.id")
    .select("issued_punishment.id")
    .where("issued_punishment_identifier.identifier_id", "=", row.id)
    .where((expression) =>
      expression.or([
        expression("issued_punishment_end.ends_at", "is", null),
        expression("issued_punishment_end.ends_at", ">", new Date(now)),
      ]),
    )
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("issued_punishment_contact")
            .select("issued_punishment_contact.id")
            .whereRef("issued_punishment_contact.issued_punishment_id", "=", "issued_punishment.id")
            .where((expression) =>
              expression.or([
                expression("issued_punishment_contact.contact_id", "in", [
                  ...contactIds,
                  "00000000-0000-7000-8000-000000000000",
                ]),
                expression(
                  "issued_punishment_contact.contact_id",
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
 * await identifierAvailability(database, { keyring, value: "ana", accountId }); // { available: false, reason: "taken" }
 */
export async function identifierAvailability(
  database: Kysely<AccountDatabase>,
  asker: IdentifierAsker,
): Promise<IdentifierAvailability> {
  const { status } = await identifierStatus(database, asker);
  if (status === "free" || status === "orphan" || status === "own") return { available: true };
  return { available: false, reason: status };
}
