import { expect, test } from "vitest";
import type { EmailMessage } from "@sharadox/email-web-library/email-message/type";
import type { EmailSender } from "@sharadox/email-web-library/email-sender/type";
import { createEmailChannel } from "@sharadox/account-web-library/email-channel";

const sent: EmailMessage[] = [];
const sender: EmailSender = {
  send: async (message) => {
    sent.push(message);
    return { messageId: "id", accepted: [], rejected: [] };
  },
  verify: async () => {},
};
const channel = createEmailChannel({
  sender,
  from: { name: "Luis Pires Decor", address: "notifications@web.luispiresdecor.com" },
  design: { name: "Luis Pires Decor", signature: [{ text: "luispiresdecor.com", href: "https://luispiresdecor.com" }] },
  now: () => 0,
});

const delivery = (overrides: Partial<Parameters<typeof channel.send>[0]> = {}) => ({
  address: "ana@example.com",
  code: "123456",
  language: "en",
  expiresAt: new Date(600_000),
  ...overrides,
});

test("sends the code to the address, in the company's layout and as plain text, without the code in the subject", async () => {
  sent.length = 0;
  await channel.send(delivery());
  const [message] = sent;
  expect(message).toMatchObject({
    from: { name: "Luis Pires Decor", address: "notifications@web.luispiresdecor.com" },
    to: "ana@example.com",
    subject: "Account · Authentication Code",
  });
  expect(message!.subject).not.toContain("123");
  expect(String(message!.html).match(/class="code-box/g)).toHaveLength(6);
  expect(message!.html).toContain('aria-label="Code: 1 2 3 4 5 6"');
  expect(message!.html).toContain('lang="en"');
  expect(message!.text).toContain("123 456");
  expect(message!.text).toContain("10 minutes");
  expect(message!.text).toContain("We will never ask you for this code.");
});

test("speaks European Portuguese for any Portuguese reader", async () => {
  sent.length = 0;
  await channel.send(delivery({ language: "pt-BR" }));
  expect(sent[0]!.subject).toBe("Conta · Código de Autenticação");
  expect(sent[0]!.text).toContain("durante 10 minutos");
  expect(sent[0]!.html).toContain('lang="pt-PT"');
  sent.length = 0;
  await channel.send(delivery({ language: "pt", expiresAt: new Date(60_000) }));
  expect(sent[0]!.text).toContain("1 minuto.");
});

test("falls back to English", async () => {
  sent.length = 0;
  await channel.send(delivery({ language: "de", expiresAt: new Date(60_000) }));
  expect(sent[0]!.subject).toBe("Account · Authentication Code");
  expect(sent[0]!.text).toContain("1 minute.");
});

test("uses the clock by default and carries the logos when given", async () => {
  sent.length = 0;
  const logo = { id: "logo", filename: "logo.png", contentType: "image/png", content: new Uint8Array([1]) };
  const withLogo = createEmailChannel({
    sender,
    from: "notifications@web.example.com",
    design: { name: "Example", logo: { width: 30, height: 30 } },
    logos: [logo],
  });
  await withLogo.send(delivery({ expiresAt: new Date(Date.now() + 600_000) }));
  expect(sent[0]!.inlineImages).toEqual([logo]);
  expect(sent[0]!.html).toContain("cid:logo");
  expect(sent[0]!.text).toContain("10 minutes");
  await withLogo.notify({
    address: "a@example.com",
    language: "en",
    notice: { kind: "contact-added", address: "b@example.com" },
  });
  expect(sent[1]!.inlineImages).toHaveLength(1);
});

test("tells the account's Contacts that an Email was added, in both languages", async () => {
  sent.length = 0;
  await channel.notify({
    address: "ana@example.com",
    language: "en",
    notice: { kind: "contact-added", address: "new@example.com" },
  });
  expect(sent[0]).toMatchObject({ to: "ana@example.com", subject: "Account · Email Added" });
  expect(sent[0]!.text!.split("\n")[0]).toBe("An Email Was Added");
  expect(sent[0]!.text).toContain("new@example.com can now be used to sign in to your account.");
  expect(sent[0]!.html).toContain("<html");
  await channel.notify({
    address: "ana@example.com",
    language: "pt",
    notice: { kind: "contact-added", address: "b@example.com" },
  });
  expect(sent[1]!.subject).toBe("Conta · Email Adicionado");
  expect(sent[1]!.text).toContain("b@example.com pode agora ser usado para entrar na sua conta.");
});
