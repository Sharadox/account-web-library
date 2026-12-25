import { expect, test } from "vitest";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";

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
});

test("every section and every area of Account Settings has its words saying what it is", () => {
  expect(Object.keys(ACCOUNT_WORDS.sectionText)).toEqual(Object.keys(ACCOUNT_WORDS.section));
  expect(Object.keys(ACCOUNT_WORDS.areaText)).toEqual(
    Object.keys(ACCOUNT_WORDS.area).filter((key) => key !== "main" && key !== "sections"),
  );
});
