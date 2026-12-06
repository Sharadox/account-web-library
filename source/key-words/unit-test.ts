import { expect, test } from "vitest";
import { accountKeyWords, keyWord } from "@sharadox/account-web-library/key-words";

test("a key's words: the Application's own first, then the key's alone, else the key itself", () => {
  const words = { "shop.order-refund": "Refund an Order", spam: "No Spam" };
  expect(keyWord(words, "order-refund", "shop")).toBe("Refund an Order");
  expect(keyWord(words, "spam", "shop")).toBe("No Spam");
  expect(keyWord(words, "spam")).toBe("No Spam");
  expect(keyWord(words, "unknown-key", "shop")).toBe("unknown-key");
});

test("the account system's own keys: its Actions and Communications, in the reader's language", () => {
  const words = accountKeyWords("pt");
  expect(words["account-deletion"]).toBe("Eliminar a Conta");
  expect(words["authentication-code"]).toBe("Códigos de Autenticação");
  expect(accountKeyWords("en", "luis-pires-decor")["luis-pires-decor.sign-out"]).toBe("Sign Out");
});
