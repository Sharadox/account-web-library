import { expect, test } from "vitest";
import type { EmailMessage } from "@sharadox/email-web-library/email-message/type";
import type { EmailSender } from "@sharadox/email-web-library/email-sender/type";
import { createEmailChannel } from "@sharadox/account-web-library/email-channel";
import { declaredCommunicationContent } from "@sharadox/account-web-library/declared-communication";
import { TEST_EVENT_REMINDER } from "@sharadox/account-web-library/test-communication";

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
  from: { name: "Luis Pires Decor", address: "communications@web.luispiresdecor.com" },
  design: { name: "Luis Pires Decor", signature: [{ text: "luispiresdecor.com", href: "https://luispiresdecor.com" }] },
  siteAddress: "https://account.luispiresdecor.com",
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
    from: { name: "Luis Pires Decor", address: "communications@web.luispiresdecor.com" },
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
  expect(sent[0]!.html).toContain('lang="pt"');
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
    from: "communications@web.example.com",
    design: { name: "Example", logo: { width: 30, height: 30 } },
    siteAddress: "https://account.example.com",
    logos: [logo],
  });
  await withLogo.send(delivery({ expiresAt: new Date(Date.now() + 600_000) }));
  expect(sent[0]!.inlineImages).toEqual([logo]);
  expect(sent[0]!.html).toContain("cid:logo");
  expect(sent[0]!.text).toContain("10 minutes");
  await withLogo.communicate({
    address: "a@example.com",
    language: "en",
    content: { type: "contact-added", address: "b@example.com" },
  });
  expect(sent[1]!.inlineImages).toHaveLength(1);
});

test("tells the account's Contacts that an Email was added, in both languages", async () => {
  sent.length = 0;
  await channel.communicate({
    address: "ana@example.com",
    language: "en",
    content: { type: "contact-added", address: "new@example.com" },
  });
  expect(sent[0]).toMatchObject({ to: "ana@example.com", subject: "Account · Email Added" });
  expect(sent[0]!.text!.split("\n")[0]).toBe("An Email Was Added");
  expect(sent[0]!.text).toContain("new@example.com can now be used to sign in to your account.");
  expect(sent[0]!.html).toContain("<html");
  expect(sent[0]!.headers).toBeUndefined();
  await channel.communicate({
    address: "ana@example.com",
    language: "pt",
    content: { type: "contact-added", address: "b@example.com" },
  });
  expect(sent[1]!.subject).toBe("Conta · Email Adicionado");
  expect(sent[1]!.text).toContain("b@example.com pode agora ser usado para entrar na sua conta.");
});

test("warns that an inactive account will be deleted, with a link that turns these warnings off for this Contact", async () => {
  sent.length = 0;
  await channel.communicate({
    address: "ana@example.com",
    language: "en",
    content: { type: "inactivity-warning", monthsLeft: 6, deletionOn: "2027-06-06" },
    disablingTicket: "t+1",
  });
  const link = "https://account.luispiresdecor.com/communication/disable?ticket=t%2B1";
  expect(sent[0]).toMatchObject({ to: "ana@example.com", subject: "Account · Inactivity Warning" });
  expect(sent[0]!.text!.split("\n")[0]).toBe("Your Account Will Be Deleted");
  expect(sent[0]!.text).toContain("in 6 months, on June 6, 2027");
  expect(sent[0]!.text).toContain("sign in before then");
  expect(sent[0]!.text).toContain(`Turn Off Inactivity Warnings: ${link}`);
  expect(sent[0]!.html).toContain(`href="${link}"`);
  // RFC 8058: mail apps offer a one-click unsubscribe that POSTs to the same link.
  expect(sent[0]!.headers).toEqual({
    "List-Unsubscribe": `<${link}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  });
  await channel.communicate({
    address: "ana@example.com",
    language: "pt",
    content: { type: "inactivity-warning", monthsLeft: 1, deletionOn: "2027-01-31" },
    disablingTicket: "t",
  });
  expect(sent[1]!.subject).toBe("Conta · Aviso de Inatividade");
  expect(sent[1]!.text!.split("\n")[0]).toBe("A Sua Conta Vai Ser Eliminada");
  expect(sent[1]!.text).toContain("dentro de 1 mês, a 31 de janeiro de 2027");
  expect(sent[1]!.text).toContain("Desligar os Avisos de Inatividade: https://account.luispiresdecor.com/");
  await channel.communicate({
    address: "ana@example.com",
    language: "en",
    content: { type: "inactivity-warning", monthsLeft: 1, deletionOn: "2027-01-31" },
    disablingTicket: "t",
  });
  expect(sent[2]!.text).toContain("in 1 month, on January 31, 2027");
  await channel.communicate({
    address: "ana@example.com",
    language: "pt",
    content: { type: "inactivity-warning", monthsLeft: 3, deletionOn: "2027-03-01" },
    disablingTicket: "t",
  });
  expect(sent[3]!.text).toContain("dentro de 3 meses, a 1 de março de 2027");
});

test("tells of a Punishment and of a Punishment Review decided, each with its link when it can be turned off", async () => {
  sent.length = 0;
  await channel.communicate({
    address: "ana@example.com",
    language: "en",
    content: { type: "punishment-issued", application: "shop", rule: "spam", endsOn: "2027-01-31" },
    disablingTicket: "p",
  });
  expect(sent[0]!.subject).toBe("Account · Punishment");
  expect(sent[0]!.text).toContain("shop gave your account a Ban for breaking its Rule spam, until January 31, 2027.");
  expect(sent[0]!.text).toContain(
    "Turn Off These Emails: https://account.luispiresdecor.com/communication/disable?ticket=p",
  );
  await channel.communicate({
    address: "ana@example.com",
    language: "pt",
    content: { type: "punishment-issued", application: "shop", rule: "spam", endsOn: null },
  });
  expect(sent[1]!.subject).toBe("Conta · Punição");
  expect(sent[1]!.text).toContain("shop deu à sua conta um Banimento permanente por quebrar a sua Regra spam.");
  expect(sent[1]!.text).not.toContain("Desligar");
  expect(sent[1]!.headers).toBeUndefined();
  await channel.communicate({
    address: "ana@example.com",
    language: "en",
    content: { type: "punishment-review-decided", application: "shop", outcome: "lifted" },
  });
  expect(sent[2]!.subject).toBe("Account · Punishment Review");
  expect(sent[2]!.text).toContain("shop reviewed your Punishment and lifted it.");
  await channel.communicate({
    address: "ana@example.com",
    language: "en",
    content: { type: "punishment-review-decided", application: "shop", outcome: "upheld" },
  });
  expect(sent[3]!.text).toContain("shop reviewed your Punishment and upheld it.");
  await channel.communicate({
    address: "ana@example.com",
    language: "pt",
    content: { type: "punishment-review-decided", application: "shop", outcome: "lifted" },
  });
  expect(sent[4]!.subject).toBe("Conta · Revisão de Punição");
  expect(sent[4]!.text).toContain("shop reviu a sua Punição e levantou-a.");
  await channel.communicate({
    address: "ana@example.com",
    language: "pt",
    content: { type: "punishment-review-decided", application: "shop", outcome: "upheld" },
  });
  expect(sent[5]!.text).toContain("shop reviu a sua Punição e manteve-a.");
  await channel.communicate({
    address: "ana@example.com",
    language: "en",
    content: { type: "punishment-issued", application: "shop", rule: "spam", endsOn: null },
  });
  expect(sent[6]!.text).toContain("a permanent Ban for breaking its Rule spam.");
  await channel.communicate({
    address: "ana@example.com",
    language: "pt",
    content: { type: "punishment-issued", application: "shop", rule: "spam", endsOn: "2027-01-31" },
  });
  expect(sent[7]!.text).toContain("um Banimento por quebrar a sua Regra spam, até 31 de janeiro de 2027.");
  for (const [language, subject, line] of [
    ["en", "Account · Punishment Lifted", "shop lifted your Punishment."],
    ["pt", "Conta · Punição Levantada", "shop levantou a sua Punição."],
  ] as const) {
    await channel.communicate({
      address: "ana@example.com",
      language,
      content: { type: "punishment-lifted", application: "shop" },
    });
    expect(sent.at(-1)!.subject).toBe(subject);
    expect(sent.at(-1)!.text).toContain(line);
  }
});

test("words a declared Communication by its own message in the reader's language, with its button and the link that turns it off", async () => {
  sent.length = 0;
  const address = "https://calendar.sharadox.com/pt/calendar/day";
  const content = declaredCommunicationContent(TEST_EVENT_REMINDER, {
    startsAt: "2027-01-04T14:00:00Z",
    timeZone: "UTC",
    allDay: false,
    address,
  });
  await channel.communicate({ address: "ana@example.com", language: "pt", content, disablingTicket: "t" });
  const link = "https://account.luispiresdecor.com/communication/disable?ticket=t";
  expect(sent[0]).toMatchObject({ to: "ana@example.com", subject: "Tem um Evento às 14:00" });
  expect(sent[0]!.text!.split("\n")).toEqual([
    "Tem um Evento às 14:00",
    "",
    "Tem um evento às 14:00",
    "",
    `Abrir o Seu Calendário: ${address}`,
    "",
    `Desligar Estes Emails: ${link}`,
    "",
    "Com os melhores cumprimentos,",
    "Luis Pires Decor",
  ]);
  expect(sent[0]!.html).toContain(`href="${address}"`);
  expect(sent[0]!.html).toContain(`href="${link}"`);
  expect(sent[0]!.headers).toEqual({
    "List-Unsubscribe": `<${link}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  });
  // Without a button nor a ticket: the sentence alone.
  sent.length = 0;
  await channel.communicate({
    address: "ana@example.com",
    language: "en",
    content: { type: "greeting-sent", message: () => ({ subject: "Hello There", text: "Hello there" }) },
  });
  expect(sent[0]!.text!.split("\n").slice(0, 3)).toEqual(["Hello There", "", "Hello there"]);
  expect(sent[0]!.headers).toBeUndefined();
});
