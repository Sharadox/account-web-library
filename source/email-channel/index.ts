import { emailLayout } from "@sharadox/email-web-library/email-layout";
import type {
  CodeDelivery,
  ContactChannel,
  Notice,
  NoticeDelivery,
} from "@sharadox/account-web-library/contact-channel/type";
import type { EmailChannelOptions } from "@sharadox/account-web-library/email-channel/type";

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
  notice: Record<Notice["kind"], { subject: string; heading: string; body: (notice: Notice) => string[] }>;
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
  notice: {
    "contact-added": {
      subject: "Account · Email Added",
      heading: "An Email Was Added",
      body: (notice) => [
        `${notice.address} can now be used to sign in to your account.`,
        "If it wasn't you, sign in, remove it, and delete the Accesses you don't recognize.",
      ],
    },
  },
};

const PORTUGUESE: Words = {
  language: "pt-PT",
  subject: "Conta · Código de Autenticação",
  eyebrow: "Autenticação",
  heading: "O Seu Código de Autenticação",
  label: "Código",
  lifetime: (minutes) => `Funciona uma vez, durante ${minutes} ${minutes === 1 ? "minuto" : "minutos"}.`,
  ignore: "Se não o pediu, pode ignorar este email: sem o código, nada acontece.",
  never: "Nunca lhe pediremos este código.",
  closing: "Com os melhores cumprimentos,",
  notice: {
    "contact-added": {
      subject: "Conta · Email Adicionado",
      heading: "Foi Adicionado um Email",
      body: (notice) => [
        `${notice.address} pode agora ser usado para entrar na sua conta.`,
        "Se não foi você, entre, remova-o e elimine os Acessos que não reconhece.",
      ],
    },
  },
};

/**
 * Sends Authentication Codes and notices by email, in the shared Sharadox email layout (email-web-library), in
 * English or European Portuguese (any `pt` reader). Every code comes in one and the same email, "Account ·
 * Authentication Code"; every subject starts with "Account · " ("Conta · ") and the sender's name says whose. The
 * code is in the body only, one box per digit, never the subject (lock screens show subjects), with no link to click:
 * nothing to imitate in a phishing email.
 *
 * @example
 * const channel = createEmailChannel({ sender: createAmazonSesSender(configuration), from, design });
 * await channel.send({ address, code, language: "pt-PT", expiresAt });
 */
export function createEmailChannel({
  sender,
  from,
  design,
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
    async notify({ address, language, notice }: NoticeDelivery) {
      const words = wordsFor(language);
      const message = words.notice[notice.kind];
      const paragraphs = message.body(notice);
      const html = emailLayout(
        {
          language: words.language,
          preview: message.heading,
          eyebrow: design.name,
          heading: message.heading,
          rows: [],
          paragraphs,
          closing: words.closing,
        },
        design,
        carried,
      );
      const text = [message.heading, "", ...paragraphs, "", words.closing, design.name].join("\n");
      await sender.send({ from, to: address, subject: message.subject, html, text, ...images });
    },
  };
}
