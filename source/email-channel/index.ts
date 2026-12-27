import { formattingLocale } from "@sharadox/account-web-library/language";
import { emailLayout } from "@sharadox/email-web-library/email-layout";
import { communicationDisableLink } from "@sharadox/account-web-library/communication-disable-link";
import type {
  CodeDelivery,
  CommunicationContent,
  CommunicationDelivery,
  ContactChannel,
} from "@sharadox/account-web-library/contact-channel/type";
import type { EmailChannelOptions } from "@sharadox/account-web-library/email-channel/type";
import type { EmailRow } from "@sharadox/email-web-library/email-layout/type";

type ContentOf<Type extends CommunicationContent["type"]> = Extract<CommunicationContent, { type: Type }>;

/** The words of one Communication; `link` names the link that turns it off for this Contact (sent with a ticket). */
interface CommunicationWords<Type extends CommunicationContent["type"]> {
  subject: string;
  heading: string;
  body: (content: ContentOf<Type>) => string[];
  link: string;
}

/** The day a Communication names (`yyyy-mm-dd`), written out in the reader's language. */
const longDate = (day: string, language: string) =>
  new Intl.DateTimeFormat(formattingLocale(language), { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00Z`),
  );

interface Words {
  language: string;
  /** Every code comes in the same email, whatever it is for. */
  subject: string;
  eyebrow: string;
  heading: string;
  label: string;
  lifetime: (minutes: number) => string;
  ignore: string;
  never: string;
  closing: string;
  /** The link that turns a declared Communication off for this Contact. */
  turnOff: string;
  communication: { [Type in CommunicationContent["type"]]: CommunicationWords<Type> };
}

const ENGLISH: Words = {
  language: "en",
  subject: "Account · Authentication Code",
  eyebrow: "Authentication",
  heading: "Your Authentication Code",
  label: "Code",
  lifetime: (minutes) => `It works once, for ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
  ignore: "If you didn't ask for it, you can ignore this email: without the code, nothing happens.",
  never: "We will never ask you for this code.",
  closing: "Best regards,",
  turnOff: "Turn Off These Emails",
  communication: {
    "contact-added": {
      subject: "Account · Email Added",
      heading: "An Email Was Added",
      body: (content) => [
        `${content.address} can now be used to sign in to your account.`,
        "If it wasn't you, sign in, remove it, and delete the Accesses you don't recognize.",
      ],
      link: "Turn Off These Emails",
    },
    "inactivity-warning": {
      subject: "Account · Inactivity Warning",
      heading: "Your Account Will Be Deleted",
      body: (content) => [
        `Your account hasn't been used for a long time, so it will be deleted in ${content.monthsLeft} ${content.monthsLeft === 1 ? "month" : "months"}, on ${longDate(content.deletionOn, "en")}, with everything in it.`,
        "To keep it, sign in before then: an account is deleted only after two years without being used.",
      ],
      link: "Turn Off Inactivity Warnings",
    },
    "punishment-issued": {
      subject: "Account · Punishment",
      heading: "Your Account Was Punished",
      body: (content) => [
        content.endsOn === null
          ? `${content.application} gave your account a permanent Ban for breaking its Rule ${content.rule}.`
          : `${content.application} gave your account a Ban for breaking its Rule ${content.rule}, until ${longDate(content.endsOn, "en")}.`,
        "If you think it is a mistake, sign in and ask for a Punishment Review.",
      ],
      link: "Turn Off These Emails",
    },
    "punishment-review-decided": {
      subject: "Account · Punishment Review",
      heading: "Your Punishment Review Was Decided",
      body: (content) => [`${content.application} reviewed your Punishment and ${content.outcome} it.`],
      link: "Turn Off These Emails",
    },
    "punishment-lifted": {
      subject: "Account · Punishment Lifted",
      heading: "Your Punishment Was Lifted",
      body: (content) => [`${content.application} lifted your Punishment.`],
      link: "Turn Off These Emails",
    },
  },
};

const PORTUGUESE: Words = {
  language: "pt",
  subject: "Conta · Código de Autenticação",
  eyebrow: "Autenticação",
  heading: "O Seu Código de Autenticação",
  label: "Código",
  lifetime: (minutes) => `Funciona uma vez, durante ${minutes} ${minutes === 1 ? "minuto" : "minutos"}.`,
  ignore: "Se não o pediu, pode ignorar este email: sem o código, nada acontece.",
  never: "Nunca lhe pediremos este código.",
  closing: "Com os melhores cumprimentos,",
  turnOff: "Desligar Estes Emails",
  communication: {
    "contact-added": {
      subject: "Conta · Email Adicionado",
      heading: "Foi Adicionado um Email",
      body: (content) => [
        `${content.address} pode agora ser usado para entrar na sua conta.`,
        "Se não foi você, entre, remova-o e elimine os Acessos que não reconhece.",
      ],
      link: "Desligar Estes Emails",
    },
    "inactivity-warning": {
      subject: "Conta · Aviso de Inatividade",
      heading: "A Sua Conta Vai Ser Eliminada",
      body: (content) => [
        `A sua conta não é usada há muito tempo, por isso será eliminada dentro de ${content.monthsLeft} ${content.monthsLeft === 1 ? "mês" : "meses"}, a ${longDate(content.deletionOn, "pt")}, com tudo o que contém.`,
        "Para a manter, entre antes dessa data: uma conta só é eliminada após dois anos sem ser usada.",
      ],
      link: "Desligar os Avisos de Inatividade",
    },
    "punishment-issued": {
      subject: "Conta · Punição",
      heading: "A Sua Conta Foi Punida",
      body: (content) => [
        content.endsOn === null
          ? `${content.application} deu à sua conta um Banimento permanente por quebrar a sua Regra ${content.rule}.`
          : `${content.application} deu à sua conta um Banimento por quebrar a sua Regra ${content.rule}, até ${longDate(content.endsOn, "pt")}.`,
        "Se acha que é um erro, entre e peça uma Revisão da Punição.",
      ],
      link: "Desligar Estes Emails",
    },
    "punishment-review-decided": {
      subject: "Conta · Revisão de Punição",
      heading: "A Sua Revisão de Punição Foi Decidida",
      body: (content) => [
        `${content.application} reviu a sua Punição e ${content.outcome === "lifted" ? "levantou-a" : "manteve-a"}.`,
      ],
      link: "Desligar Estes Emails",
    },
    "punishment-lifted": {
      subject: "Conta · Punição Levantada",
      heading: "A Sua Punição Foi Levantada",
      body: (content) => [`${content.application} levantou a sua Punição.`],
      link: "Desligar Estes Emails",
    },
  },
};

/**
 * Sends Authentication Codes and Communications by email, in the shared Sharadox email layout (email-web-library), in
 * English or European Portuguese (any `pt` reader). Every code comes in one and the same email, "Account ·
 * Authentication Code"; every subject starts with "Account · " ("Conta · ") and the sender's name says whose. The
 * code is in the body only, one box per digit, never the subject (lock screens show subjects), with no link to click:
 * nothing to imitate in a phishing email. A Communication sent with a ticket carries one link, to `siteAddress`'s
 * `COMMUNICATION_DISABLE_PATH`, that turns it off for that Contact without a Sign In (a declared Communication, from
 * `answerCommunicationSend`, is worded by its own `message` in the reader's language, its subject as the heading and
 * its button as a link above that one), and the same link as RFC 8058's
 * one-click unsubscribe (`List-Unsubscribe` and `List-Unsubscribe-Post`) for mail apps' own button.
 *
 * @example
 * const channel = createEmailChannel({ sender: createAmazonSesSender(configuration), from, design });
 * await channel.send({ address, code, language: "pt", expiresAt });
 */
export function createEmailChannel({
  sender,
  from,
  design,
  siteAddress,
  logos = [],
  now = Date.now,
}: EmailChannelOptions): ContactChannel {
  const carried = { light: logos.some(({ id }) => id === "logo"), dark: logos.some(({ id }) => id === "logo-dark") };
  const images = logos.length > 0 ? { inlineImages: logos } : {};
  const wordsFor = (language: string) => (language.toLowerCase().startsWith("pt") ? PORTUGUESE : ENGLISH);
  return {
    async send({ address, code, language, expiresAt }: CodeDelivery) {
      const words = wordsFor(language);
      const shown = code.replace(/(.{3})(?=.)/g, "$1 ");
      const minutes = Math.max(1, Math.ceil((expiresAt.getTime() - now()) / 60_000));
      const paragraphs = [words.lifetime(minutes), words.ignore, words.never];
      const html = emailLayout(
        {
          language: words.language,
          preview: words.heading,
          eyebrow: words.eyebrow,
          heading: words.heading,
          code: { label: words.label, value: code },
          paragraphs,
          closing: words.closing,
        },
        design,
        carried,
      );
      const text = [
        words.heading,
        "",
        `${words.label}: ${shown}`,
        "",
        ...paragraphs,
        "",
        words.closing,
        design.name,
      ].join("\n");
      await sender.send({ from, to: address, subject: words.subject, html, text, ...images });
    },
    async communicate({ address, language, content, disablingTicket }: CommunicationDelivery) {
      const words = wordsFor(language);
      // A declared Communication brings its own words (in the reader's language), the button its address.
      const message: { subject: string; heading: string; paragraphs: string[]; link: string; button: EmailRow[] } =
        "message" in content
          ? (({ subject, text, button }) => ({
              subject,
              heading: subject,
              paragraphs: [text],
              link: words.turnOff,
              button: button ? [{ label: button.label, value: button.label, href: button.address }] : [],
            }))(content.message(language))
          : (({ subject, heading, body, link }) => ({
              subject,
              heading,
              paragraphs: body(content as never),
              link,
              button: [],
            }))(words.communication[content.type] as CommunicationWords<CommunicationContent["type"]>);
      const { paragraphs } = message;
      const href = disablingTicket === undefined ? "" : communicationDisableLink(siteAddress, disablingTicket);
      const link = [...message.button, ...(href ? [{ label: message.link, value: message.link, href }] : [])];
      const html = emailLayout(
        {
          language: words.language,
          preview: message.heading,
          eyebrow: design.name,
          heading: message.heading,
          rows: link,
          paragraphs,
          closing: words.closing,
        },
        design,
        carried,
      );
      const text = [
        message.heading,
        "",
        ...paragraphs,
        ...link.flatMap((row) => ["", `${row.label}: ${row.href}`]),
        "",
        words.closing,
        design.name,
      ].join("\n");
      // RFC 8058: mail apps offer their own one-click unsubscribe, a POST to the same link.
      const headers = href
        ? { headers: { "List-Unsubscribe": `<${href}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }
        : {};
      await sender.send({ from, to: address, subject: message.subject, html, text, ...images, ...headers });
    },
  };
}
