import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { HeldRole } from "@sharadox/account-web-library/account-role/type";
import { heldByAccount } from "@sharadox/account-web-library/punishment-list";

/**
 * The Roles an account has in an Application now, each once: those given by hand (`account_role`, the Index Role
 * among them) and those its issued Punishments in force give (held by its Identifier or Contacts).
 *
 * @example
 * const roles = await accountRoles(database, { accountId, applicationId }); // [{ id, identifier: "index" }]
 */
export async function accountRoles(
  database: Kysely<AccountDatabase>,
  { accountId, applicationId, now = Date.now() }: { accountId: string; applicationId: string; now?: number },
): Promise<HeldRole[]> {
  const rows = await database
    .selectFrom("role")
    .select(["role.id", "role.identifier"])
    .where("role.application_id", "=", applicationId)
    .where((expression) =>
      expression.or([
        expression(
          "role.id",
          "in",
          expression
            .selectFrom("account_role")
            .select("account_role.role_id")
            .where("account_role.account_id", "=", accountId),
        ),
        expression(
          "role.id",
          "in",
          expression
            .selectFrom("issued_punishment")
            .innerJoin("punishment_role", "punishment_role.punishment_id", "issued_punishment.punishment_id")
            .select("punishment_role.role_id")
            .where((held) => heldByAccount(held, { accountId, now })),
        ),
      ]),
    )
    .orderBy((expression) => expression.fn("lower", ["role.identifier"]))
    .execute();
  return rows;
}
