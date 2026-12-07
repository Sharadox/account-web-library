import { expect, test } from "vitest";
import { describePunishments, punishmentWord } from "@sharadox/account-web-library/punishment-description";

test("a Rule's Punishments in words: none, a Ban in days or hours, a permanent Ban", () => {
  expect(describePunishments([], "en")).toBe("No Punishment");
  expect(describePunishments([], "pt")).toBe("Sem Punição");
  expect(describePunishments([{ identifier: "ban", seconds: null }], "en")).toBe("Permanent Ban");
  expect(describePunishments([{ identifier: "ban", seconds: 7 * 86_400 }], "en")).toBe("Ban for 7 days");
  expect(describePunishments([{ identifier: "ban", seconds: 86_400 }], "pt")).toBe("Banimento de 1 dia");
  expect(describePunishments([{ identifier: "ban", seconds: 3_600 }], "en")).toBe("Ban for 1 hour");
  expect(describePunishments([{ identifier: "ban", seconds: 90_000 }], "pt")).toBe("Banimento de 25 horas");
  expect(describePunishments([{ identifier: "ban", seconds: 60 }], "en")).toBe("Ban for 1 hour");
  expect(
    describePunishments(
      [
        { identifier: "ban", seconds: null },
        { identifier: "ban", seconds: 60 },
      ],
      "en",
    ),
  ).toBe("Permanent Ban · Ban for 1 hour");
  expect(describePunishments([{ identifier: "ban", seconds: null }], "pt")).toBe("Banimento Permanente");
});

test("another Punishment by the Application's words for it, else by its identifier", () => {
  const words: Record<string, string> = { mute: "Silêncio" };
  expect(describePunishments([{ identifier: "mute", seconds: null }], "pt", (identifier) => words[identifier])).toBe(
    "Silêncio Permanente",
  );
  expect(describePunishments([{ identifier: "jail", seconds: 7_200 }], "en", (identifier) => words[identifier])).toBe(
    "jail for 2 hours",
  );
});

test("a Punishment's name: the Application's words, else the account system's, else its identifier", () => {
  expect(punishmentWord({}, "ban", "pt", "shop")).toBe("Banimento");
  expect(punishmentWord({ "shop.ban": "Expulsion" }, "ban", "en", "shop")).toBe("Expulsion");
  expect(punishmentWord({ mute: "Mute" }, "mute", "en")).toBe("Mute");
  expect(punishmentWord({}, "jail", "en")).toBe("jail");
});
