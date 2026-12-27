import type {
  CommunicationValuesContext,
  DeclaredCommunication,
  DeclaredCommunicationContent,
} from "@sharadox/account-web-library/declared-communication/type";
import { resolveLanguage } from "@sharadox/account-web-library/language";
import { isSystemIdentifier } from "@sharadox/account-web-library/system-identifier-check";

/**
 * The account system's own Communications: no Application may declare one (nobody sends an Authentication Code but
 * the account site).
 *
 * @example
 * SYSTEM_COMMUNICATIONS.includes("authentication-code"); // true
 */
export const SYSTEM_COMMUNICATIONS: readonly string[] = [
  "authentication-code",
  "contact-added",
  "inactivity-warning",
  "punishment-issued",
  "punishment-review-decided",
  "punishment-lifted",
];

/**
 * Declares a Communication an Application sends through the account site: answers it as given, its values' type
 * taken from its schema, after checking it (a system identifier, not one of `SYSTEM_COMMUNICATIONS`, English words).
 * The product and the account site both import the same declaration: the product to set it up
 * (`setUpSubApplication`), the account site to check and word it (`answerCommunicationSend`).
 *
 * @example
 * export const EVENT_REMINDER = declareCommunication({
 *   identifier: "event-reminder",
 *   values: ({ origins }) => z.strictObject({ startsAt: utcInstantShape, address: communicationAddressShape(origins) }),
 *   words: { en: ({ address }) => ({ subject: "You Have an Event", text: "You have an event", button: { label: "Open Your Calendar", address } }) },
 * });
 */
export function declareCommunication<Values>(
  declaration: DeclaredCommunication<Values>,
): DeclaredCommunication<Values> {
  const { identifier } = declaration;
  if (!isSystemIdentifier(identifier))
    throw new Error(`the Communication "${identifier}" needs a system identifier (kebab-case)`);
  if (SYSTEM_COMMUNICATIONS.includes(identifier))
    throw new Error(`the Communication "${identifier}" is the account system's own`);
  if (typeof declaration.words.en !== "function")
    throw new Error(`the Communication "${identifier}" has no English words`);
  return declaration;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * A declared Communication's values, read strictly by its schema for the sending Application: undefined for anything
 * but an object the schema accepts, or one with a field the schema doesn't keep (nothing unread goes through, even
 * with a schema that would drop it).
 *
 * @example
 * const values = readCommunicationValues(EVENT_REMINDER, body.values, { origins });
 * if (!values) return refused("values");
 */
export function readCommunicationValues<Values>(
  declaration: DeclaredCommunication<Values>,
  input: unknown,
  context: CommunicationValuesContext,
): Values | undefined {
  if (!isObject(input)) return undefined;
  const parsed = declaration.values(context).safeParse(input);
  if (!parsed.success) return undefined;
  const kept = parsed.data as Record<string, unknown>;
  return Object.keys(input).every((key) => key in kept) ? parsed.data : undefined;
}

/**
 * A declared Communication with its values, as `communicate` sends it: worded in the reader's language when the
 * declaration speaks it, else its base language, else English.
 *
 * @example
 * await communicate(server, { accountId, content: declaredCommunicationContent(EVENT_REMINDER, values) });
 */
export function declaredCommunicationContent<Values>(
  declaration: DeclaredCommunication<Values>,
  values: Values,
): DeclaredCommunicationContent {
  const { words } = declaration;
  return {
    type: declaration.identifier,
    message: (language) => words[resolveLanguage(Object.keys(words), language)]!(values),
  };
}
