import { expect, test } from "vitest";
import { accountIdentifierWords, identifierWord } from "@sharadox/account-web-library/identifier-words";

test("an identifier's words: the Application's own first, then the identifier's alone, else the identifier itself", () => {
  const words = { "shop.order-refund": "Refund an Order", spam: "No Spam", "Shop.Write Posts": "Write Posts" };
  expect(identifierWord(words, "order-refund", "shop")).toBe("Refund an Order");
  expect(identifierWord(words, "spam", "shop")).toBe("No Spam");
  expect(identifierWord(words, "spam")).toBe("No Spam");
  expect(identifierWord(words, "unknown-identifier", "shop")).toBe("unknown-identifier");
});

test("identifiers match their words without regard to case, as they are unique", () => {
  const words = { "Shop.Write Posts": "Write a Post", SPAM: "No Spam" };
  expect(identifierWord(words, "write posts", "shop")).toBe("Write a Post");
  expect(identifierWord(words, "Spam")).toBe("No Spam");
});

test("the account system's own identifiers: Actions, Communications and Punishments, in the reader's language", () => {
  const words = accountIdentifierWords("pt");
  expect(words.account).toBe("A Conta");
  expect(words.role).toBe("Funções");
  expect(words["authentication-code"]).toBe("Códigos de Autenticação");
  expect(words.ban).toBe("Banimento");
  expect(accountIdentifierWords("en", "luis-pires-decor")["luis-pires-decor.sign-in"]).toBe("Signing In");
  expect(accountIdentifierWords("en").ban).toBe("Ban");
  expect(accountIdentifierWords("en")["inactivity-warning"]).toBe("Inactivity Warnings");
  expect(accountIdentifierWords("pt")["inactivity-warning"]).toBe("Avisos de Inatividade");
});
