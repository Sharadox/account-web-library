import { z } from "zod";
import { declareCommunication } from "@sharadox/account-web-library/declared-communication";
import {
  communicationAddressShape,
  timeZoneShape,
  utcInstantShape,
} from "@sharadox/account-web-library/communication-value-shape";

/** The hour and minute of an instant in a time zone, on a 24-hour clock (`14:00`). */
const clock = (startsAt: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).format(
    new Date(startsAt),
  );

/**
 * For tests: Sharadox Calendar's event reminder as the calendar declares it (its real declaration is the product's
 * content), saying only when, never what: `startsAt` (UTC), the event's `timeZone`, `allDay`, and the calendar's
 * `address`.
 *
 * @example
 * await setUpSubApplication(server, { ...declaration, communications: [TEST_EVENT_REMINDER] });
 */
export const TEST_EVENT_REMINDER = declareCommunication({
  identifier: "event-reminder",
  values: ({ origins }) =>
    z.strictObject({
      startsAt: utcInstantShape,
      timeZone: timeZoneShape,
      allDay: z.boolean(),
      address: communicationAddressShape(origins),
    }),
  words: {
    en: ({ startsAt, timeZone, allDay, address }) => {
      const time = clock(startsAt, timeZone);
      return {
        subject: allDay ? "You Have an All-Day Event Today" : `You Have an Event at ${time}`,
        text: allDay ? "You have an all-day event today" : `You have an event at ${time}`,
        button: { label: "Open Your Calendar", address },
      };
    },
    pt: ({ startsAt, timeZone, allDay, address }) => {
      const time = clock(startsAt, timeZone);
      return {
        subject: allDay ? "Tem um Evento de Dia Inteiro Hoje" : `Tem um Evento às ${time}`,
        text: allDay ? "Tem um evento de dia inteiro hoje" : `Tem um evento às ${time}`,
        button: { label: "Abrir o Seu Calendário", address },
      };
    },
  },
});
