import { expect, test } from "vitest";
import { ACCOUNT_WORDS, explainRefusal, say, sayNamed } from "@sharadox/account-web-library/account-words";

test("every phrase is in both languages, never empty", () => {
  const walk = (node: object): void => {
    for (const value of Object.values(node)) {
      if ("en" in value && "pt" in value) {
        expect(value.en.length).toBeGreaterThan(0);
        expect(value.pt.length).toBeGreaterThan(0);
      } else walk(value);
    }
  };
  walk(ACCOUNT_WORDS);
  expect(say(ACCOUNT_WORDS.common.save, "pt")).toBe("Guardar");
});

test("explains refusals, waits and anything unknown", () => {
  expect(explainRefusal({ reason: "identifier-taken" }, "en")).toBe("That identifier is taken. Try another.");
  expect(explainRefusal({ reason: "rate-limit", retryAfterSeconds: 30 }, "en")).toBe("Too many tries. Wait 1 minute.");
  expect(explainRefusal({ reason: "rate-limit", retryAfterSeconds: 150 }, "pt")).toBe(
    "Demasiadas tentativas. Aguarde 3 minutos.",
  );
  expect(explainRefusal({ reason: "rate-limit" }, "en")).toBe("Too many tries. Wait 1 minute.");
  // A Role of the account prohibits it (a Prohibition beats any Permission), or a way needs a recent Authentication.
  expect(explainRefusal({ reason: "prohibition" }, "en")).toBe("One of your Roles prohibits that.");
  expect(explainRefusal({ reason: "prohibition" }, "pt")).toBe("Uma das suas Funções proíbe isso.");
  expect(explainRefusal({ reason: "closed" }, "en")).toBe("This application isn't open to you yet.");
  expect(explainRefusal({ reason: "closed" }, "pt")).toBe("Esta aplicação ainda não está aberta para si.");
  expect(explainRefusal({ reason: "who-knows" }, "en")).toBe("Something went wrong. Please try again.");
  expect(explainRefusal({ reason: "application-owner" }, "en")).toBe("Only the Application's owner can do that.");
  expect(explainRefusal({ reason: "hosting-application" }, "en")).toBe(
    "This Application's Account goes only with your whole Account.",
  );
});

test("every Action of the account system has its words", async () => {
  const { ACCOUNT_ACTIONS } = await import("@sharadox/account-web-library/account-application");
  for (const { identifier } of ACCOUNT_ACTIONS) expect(ACCOUNT_WORDS.action).toHaveProperty([identifier]);
  expect(Object.keys(ACCOUNT_WORDS.action)).toEqual(ACCOUNT_ACTIONS.map(({ identifier }) => identifier));
  expect(Object.keys(ACCOUNT_WORDS.way)).toEqual(["create", "read", "write", "delete"]);
});

test("the specification's words, exactly, in Title Case", () => {
  const words = ACCOUNT_WORDS.account;
  expect(
    [
      words.createAccount,
      words.signIn,
      words.signOut,
      words.account,
      words.addAccount,
      words.signOutOfAllAccounts,
      words.access,
      words.role,
      words.authenticationMethod,
      words.authenticatorApplication,
      words.required,
      words.punishment,
      words.ban,
      words.punishmentReview,
      words.communication,
      words.avatar,
      words.accountSettings,
    ].map(({ en }) => en),
  ).toEqual([
    "Create Account",
    "Sign In",
    "Sign Out",
    "Account",
    "Add Account",
    "Sign Out of All Accounts",
    "Access",
    "Role",
    "Authentication Method",
    "Authenticator Application",
    "Required",
    "Punishment",
    "Ban",
    "Punishment Review",
    "Communication",
    "Avatar",
    "Account Settings",
  ]);
  expect(ACCOUNT_WORDS.area.authentication.en).toBe("Authentication");
  expect(ACCOUNT_WORDS.menu.signOutAll.pt).toBe("Terminar Sessão em Todas as Contas");
  expect(ACCOUNT_WORDS.account.signIn).toEqual({ en: "Sign In", pt: "Iniciar Sessão" });
});

test("explains the refusals of Applications, Rules and Punishment Reviews", () => {
  expect(explainRefusal({ reason: "defined-identifier-taken" }, "en")).toBe(
    "That identifier is taken (capitals don't count). Try another.",
  );
  expect(explainRefusal({ reason: "owner" }, "pt")).toBe("Só o dono da Aplicação pode fazer isso.");
  expect(explainRefusal({ reason: "incomplete" }, "en")).toBe("Prove every Authentication Method first.");
});

test("the page of an email's link that turns a Communication off", () => {
  const words = ACCOUNT_WORDS.communicationLink;
  expect(say(words.heading, "en")).toBe("Turn Off a Communication");
  expect(say(words.turnOff, "pt")).toBe("Desligar");
  expect(say(words.turnedOff, "en")).toBe("Turned off. You can turn it back on in Account Settings.");
  expect(say(words.expired, "en")).toBe("This link no longer works. Sign in to manage your Communications.");
});

test("explains every refusal of an upload and of deleting files", () => {
  expect(
    ["extension", "polyglot", "corrupt", "dimensions", "file-storage"].map((reason) =>
      explainRefusal({ reason }, "en"),
    ),
  ).toEqual([
    "That file's name doesn't match its type.",
    "That file hides another kind of file, so it was refused.",
    "That image is damaged or incomplete.",
    "That image is over 4096 pixels wide or high.",
    "The files couldn't be deleted just now. Please try again.",
  ]);
  expect(explainRefusal({ reason: "polyglot" }, "pt")).toBe(
    "Esse ficheiro esconde outro tipo de ficheiro, por isso foi recusado.",
  );
});

test("a Ban is a Banimento in Portuguese, never a Suspensão, and the Sign In box uses the library's verb", () => {
  const portuguese = JSON.stringify(ACCOUNT_WORDS, (key, value: unknown) => (key === "en" ? undefined : value));
  expect(portuguese).not.toMatch(/suspens/i);
  expect(ACCOUNT_WORDS.account.ban.pt).toBe("Banimento");
  expect(ACCOUNT_WORDS.punishments.permanent.pt).toBe("Permanente");
  expect(ACCOUNT_WORDS.rules.permanent.pt).toBe("{punishment} Permanente");
  expect(ACCOUNT_WORDS.authentication.deleteAfterThirtyDays.pt).toBe("Eliminar este Acesso após 30 dias");
});

test("every type of Access has its words, the Type field its label, and Create Access its refusal without one", async () => {
  const { ACCESS_TYPES } = await import("@sharadox/account-web-library/access-type");
  expect(Object.keys(ACCOUNT_WORDS.accessType)).toEqual([...ACCESS_TYPES]);
  expect(ACCOUNT_WORDS.accessType).toEqual({
    human: { en: "Human", pt: "Humano" },
    "artificial-intelligence": { en: "Artificial Intelligence", pt: "Inteligência Artificial" },
    application: { en: "Application", pt: "Aplicação" },
  });
  expect(ACCOUNT_WORDS.access.type).toEqual({ en: "Type", pt: "Tipo" });
  expect(ACCOUNT_WORDS.access.typePick).toEqual({ en: "Choose a Type", pt: "Escolher um Tipo" });
  expect(ACCOUNT_WORDS.action["access-type"]).toEqual({ en: "Access Types", pt: "Tipos de Acesso" });
  expect(explainRefusal({ reason: "access-type" }, "en")).toBe("Choose the Access's type.");
  expect(explainRefusal({ reason: "access-type" }, "pt")).toBe("Escolha o tipo do Acesso.");
  // A bot check that couldn't confirm a person: a hint to try again, never a pause in sending.
  expect(explainRefusal({ reason: "unconfirmed" }, "en")).toBe(
    "We couldn't confirm this came from a person. Please try again.",
  );
  expect(explainRefusal({ reason: "unconfirmed" }, "pt")).toBe(
    "Não conseguimos confirmar que isto veio de uma pessoa. Tente novamente.",
  );
  expect(explainRefusal({ reason: "unavailable" }, "en")).toBe("Sending is paused for now. Please try later.");
});

test("every section and every area of Account Settings has its words saying what it is", () => {
  expect(Object.keys(ACCOUNT_WORDS.sectionText)).toEqual(Object.keys(ACCOUNT_WORDS.section));
  expect(Object.keys(ACCOUNT_WORDS.areaText)).toEqual(
    Object.keys(ACCOUNT_WORDS.area).filter((key) => key !== "main" && key !== "sections"),
  );
});

test("passkeys and encryption: the words, in Title Case, and the refusals they bring", () => {
  expect(ACCOUNT_WORDS.account.passkey).toEqual({ en: "Passkey", pt: "Chave de Acesso" });
  expect(ACCOUNT_WORDS.authentication.byPasskey).toEqual({
    en: "Sign In With a Passkey",
    pt: "Entrar com uma Chave de Acesso",
  });
  expect(ACCOUNT_WORDS.area.encryption).toEqual({ en: "Encryption", pt: "Encriptação" });
  expect(ACCOUNT_WORDS.encryption.setUpEncryption.en).toBe("Set Up Encryption");
  expect(ACCOUNT_WORDS.encryption.unlockWithPasskey.en).toBe("Unlock With a Passkey");
  expect(ACCOUNT_WORDS.encryption.useRecoveryPhrase.en).toBe("Use Your Recovery Phrase");
  expect(ACCOUNT_WORDS.encryption.newRecoveryPhrase.en).toBe("Make a New Recovery Phrase");
  expect(ACCOUNT_WORDS.encryption.lock.en).toBe("Lock This Device");
  expect(ACCOUNT_WORDS.stored.endToEnd.en).toBe("End-to-End Encrypted");
  expect(ACCOUNT_WORDS.stored.server.en).toBe("Encrypted on Our Servers");
  expect(ACCOUNT_WORDS.stored.none.en).toBe("Not Encrypted");
  expect(ACCOUNT_WORDS.stored.notYet.en).toBe("Not Encrypted Yet");
  expect(explainRefusal({ reason: "passkey" }, "en")).toBe("Passkeys can't be used here.");
  expect(explainRefusal({ reason: "passkey-known" }, "en")).toBe("That passkey is already on your Account.");
  expect(explainRefusal({ reason: "passkey-canceled" }, "pt")).toBe(
    "A sua chave de acesso não respondeu. Tente novamente, ou use outra forma.",
  );
  expect(explainRefusal({ reason: "phrase" }, "en")).toBe("That recovery phrase doesn't open your data.");
});

test("the words naming the Application fill in its name, in every language", () => {
  expect(sayNamed(ACCOUNT_WORDS.encryption.warning, "en", "Sharadox")).toBe(
    "Keep these 24 words somewhere safe. They and your passkeys are the only ways to open your data. If you lose them all, your data is gone for good: Sharadox can't recover it, and nobody else can.",
  );
  expect(sayNamed(ACCOUNT_WORDS.encryption.understand, "en", "Sharadox")).toBe(
    "I Understand That Sharadox Can't Recover My Data",
  );
  expect(sayNamed(ACCOUNT_WORDS.encryption.understand, "pt", "Luis Pires Decor")).toBe(
    "Compreendo Que Luis Pires Decor Não Pode Recuperar os Meus Dados",
  );
});

test("the locked screen of a product: its words, in Title Case where they name, and the plain warning", () => {
  const { unlock } = ACCOUNT_WORDS;
  expect(unlock.title).toEqual({ en: "Your Data Is Locked", pt: "Os Seus Dados Estão Bloqueados" });
  expect(unlock.keepUnlocked).toEqual({ en: "Keep This Device Unlocked", pt: "Manter Este Dispositivo Desbloqueado" });
  expect(unlock.notSetUpTitle.en).toBe("Encryption Isn't Set Up Yet");
  expect(unlock.lossWarning.en).toBe(
    "If you lose every passkey and your recovery phrase, your data is lost for good: nobody can open it again, not even us.",
  );
  for (const words of Object.values(unlock)) expect(Object.keys(words).sort()).toEqual(["en", "pt"]);
});
