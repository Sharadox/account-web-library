import { expect, test } from "vitest";
import { fieldProtection } from "@sharadox/field-encryption-web-library/field-registry";
import { ACCOUNT_FIELD_REGISTRY } from "@sharadox/account-web-library/account-field-registry";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { sql } from "kysely";

test("the four personal columns are Encrypted on Our Servers, the Email opened only to send to it", () => {
  expect(fieldProtection(ACCOUNT_FIELD_REGISTRY, "account.account.name")).toBe("server");
  expect(fieldProtection(ACCOUNT_FIELD_REGISTRY, "account.identifier.value")).toBe("server");
  expect(fieldProtection(ACCOUNT_FIELD_REGISTRY, "account.email.address")).toBe("server");
  expect(fieldProtection(ACCOUNT_FIELD_REGISTRY, "account.punishment_review.statement")).toBe("server");
  expect(ACCOUNT_FIELD_REGISTRY.entry("account.email.address")?.reason).toBe("email-opened-to-send");
  expect(fieldProtection(ACCOUNT_FIELD_REGISTRY, "account.authenticator_application.secret_ciphertext")).toBe("server");
  expect(fieldProtection(ACCOUNT_FIELD_REGISTRY, "account.account.created_at")).toBe("none");
  expect(ACCOUNT_FIELD_REGISTRY.entry("account.account.created_at")?.reason).toBe("time-used-by-server");
});

test("every column of the account system's schema is in the registry, with a reason when it isn't encrypted", async () => {
  const memory = await createTestAccountDatabase();
  try {
    const { rows } = await sql<{ table_name: string; column_name: string }>`
      select table_name, column_name from information_schema.columns
      where table_schema = 'account' and table_name in (select tablename from pg_tables where schemaname = 'account')
      order by table_name, column_name`.execute(memory.database);
    const listed = ACCOUNT_FIELD_REGISTRY.entries.map(({ schema, table, column }) => `${schema}.${table}.${column}`);
    // An encrypted column is listed by its name before encryption, standing for its ciphertext and blind index.
    const logical = (column: string) => (listed.includes(column) ? column : column.replace(/_(ciphertext|index)$/, ""));
    const stored = [
      ...new Set(rows.map(({ table_name, column_name }) => logical(`account.${table_name}.${column_name}`))),
    ];
    expect(stored).toContain("account.email.address");
    expect(listed.filter((column) => !stored.includes(column))).toEqual([]);
    expect(stored.filter((column) => !listed.includes(column))).toEqual([]);
    for (const entry of ACCOUNT_FIELD_REGISTRY.entries)
      if (entry.protection === "none") expect(entry.reason).toMatch(/^[a-z]+(-[a-z]+)*$/);
  } finally {
    await memory.close();
  }
});

test("every reason in the registry has its words in English and Portuguese, a full sentence each", async () => {
  const { ACCOUNT_WORDS } = await import("@sharadox/account-web-library/account-words");
  const reasons = [...new Set(ACCOUNT_FIELD_REGISTRY.entries.flatMap(({ reason }) => (reason ? [reason] : [])))];
  expect(reasons.length).toBeGreaterThan(0);
  const words: Record<string, { en: string; pt: string } | undefined> = ACCOUNT_WORDS.fieldReason;
  for (const reason of reasons) {
    expect(words[reason], reason).toBeDefined();
    expect(words[reason]!.en).toMatch(/^[A-Z].*\.$/);
    expect(words[reason]!.pt).toMatch(/^[A-ZÀ-Ú].*\.$/);
  }
  expect(Object.keys(words).sort()).toEqual(reasons.sort());
});
