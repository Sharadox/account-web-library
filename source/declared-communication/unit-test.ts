import { expect, test } from "vitest";
import { z } from "zod";
import {
  SYSTEM_COMMUNICATIONS,
  declareCommunication,
  declaredCommunicationContent,
  readCommunicationValues,
} from "@sharadox/account-web-library/declared-communication";
import { TEST_EVENT_REMINDER } from "@sharadox/account-web-library/test-communication";

const context = { origins: ["https://development.calendar.sharadox.com"] };
const address = "https://development.calendar.sharadox.com/en/calendar/day";
const timed = { startsAt: "2027-01-04T14:00:00Z", timeZone: "Europe/Lisbon", allDay: false, address };

test("a declaration needs a system identifier that isn't the account system's own, and English words", () => {
  const words = { en: () => ({ subject: "Hello", text: "Hello" }) };
  const values = () => z.strictObject({});
  expect(declareCommunication({ identifier: "greeting-sent", values, words }).identifier).toBe("greeting-sent");
  expect(() => declareCommunication({ identifier: "Greeting", values, words })).toThrow(
    'the Communication "Greeting" needs a system identifier (kebab-case)',
  );
  for (const identifier of SYSTEM_COMMUNICATIONS)
    expect(() => declareCommunication({ identifier, values, words })).toThrow(
      `the Communication "${identifier}" is the account system's own`,
    );
  expect(SYSTEM_COMMUNICATIONS).toEqual([
    "authentication-code",
    "contact-added",
    "inactivity-warning",
    "punishment-issued",
    "punishment-review-decided",
    "punishment-lifted",
  ]);
  expect(() =>
    declareCommunication({ identifier: "greeting-sent", values, words: {} as unknown as typeof words }),
  ).toThrow('the Communication "greeting-sent" has no English words');
});

test("reads the values strictly: exactly the declared ones, as the schema checks them for the sending Application", () => {
  expect(readCommunicationValues(TEST_EVENT_REMINDER, timed, context)).toEqual(timed);
  expect(readCommunicationValues(TEST_EVENT_REMINDER, { ...timed, title: "Dentist" }, context)).toBeUndefined();
  expect(readCommunicationValues(TEST_EVENT_REMINDER, { ...timed, allDay: "no" }, context)).toBeUndefined();
  expect(
    readCommunicationValues(TEST_EVENT_REMINDER, { ...timed, address: "https://calendar.sharadox.com/en" }, context),
  ).toBeUndefined();
  for (const input of [null, [], "text", 1, undefined])
    expect(readCommunicationValues(TEST_EVENT_REMINDER, input, context)).toBeUndefined();
  // A schema that would drop what it doesn't know still refuses it: nothing unread goes through.
  const loose = declareCommunication({
    identifier: "greeting-sent",
    values: () => z.object({ name: z.string() }),
    words: { en: ({ name }) => ({ subject: name, text: name }) },
  });
  expect(readCommunicationValues(loose, { name: "Ana" }, context)).toEqual({ name: "Ana" });
  expect(readCommunicationValues(loose, { name: "Ana", other: 1 }, context)).toBeUndefined();
});

test("words the message in the reader's language, falling back to its base language, then English", () => {
  const content = declaredCommunicationContent(TEST_EVENT_REMINDER, timed);
  expect(content.type).toBe("event-reminder");
  expect(content.message("en")).toEqual({
    subject: "You Have an Event at 14:00",
    text: "You have an event at 14:00",
    button: { label: "Open Your Calendar", address },
  });
  expect(content.message("pt-PT")).toEqual({
    subject: "Tem um Evento às 14:00",
    text: "Tem um evento às 14:00",
    button: { label: "Abrir o Seu Calendário", address },
  });
  expect(content.message("fr").subject).toBe("You Have an Event at 14:00");
  const allDay = declaredCommunicationContent(TEST_EVENT_REMINDER, { ...timed, allDay: true });
  expect(allDay.message("en")).toEqual({
    subject: "You Have an All-Day Event Today",
    text: "You have an all-day event today",
    button: { label: "Open Your Calendar", address },
  });
  expect(allDay.message("pt")).toEqual({
    subject: "Tem um Evento de Dia Inteiro Hoje",
    text: "Tem um evento de dia inteiro hoje",
    button: { label: "Abrir o Seu Calendário", address },
  });
  // In the event's own time zone, on a 24-hour clock.
  const night = declaredCommunicationContent(TEST_EVENT_REMINDER, {
    ...timed,
    startsAt: "2027-07-04T23:30:00Z",
    timeZone: "America/New_York",
  });
  expect(night.message("en").text).toBe("You have an event at 19:30");
  expect(night.message("pt").text).toBe("Tem um evento às 19:30");
});
