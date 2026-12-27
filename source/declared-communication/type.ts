import type { z } from "zod";

/** What a declared Communication's values are checked against: the sending Application's own same-branch origins. */
export interface CommunicationValuesContext {
  /** The exact origins of the sending Application on this branch (`productOrigins`): where its addresses may lead. */
  origins: readonly string[];
}

/** A declared Communication in one language: its subject, its one sentence, and an optional button. */
export interface DeclaredCommunicationMessage {
  /** In Title Case (the Email's subject and heading). */
  subject: string;
  /** Running text, in sentence case. */
  text: string;
  /** A link shown as the Email's button: its words and its address (checked by the values' schema). */
  button?: { label: string; address: string };
}

/** The words of a declared Communication in one language, from its values (method syntax: any values' type fits). */
export type DeclaredCommunicationWords<Values> = {
  words(values: Values): DeclaredCommunicationMessage;
}["words"];

/**
 * A Communication an Application declares (`setUpSubApplication`'s `communications`) and sends to its accounts through
 * the account site (`answerCommunicationSend`): its identifier, the schema of the values it is sent with (strict: the
 * account site refuses anything else), and its words in each language it speaks, English always. Only words and
 * values: nothing of it is stored but its identifier.
 */
export interface DeclaredCommunication<Values = unknown> {
  /** A system identifier (kebab-case), unique across Applications, never one of `SYSTEM_COMMUNICATIONS`. */
  identifier: string;
  /** The values' schema for the sending Application (`z.strictObject`), its addresses checked against `origins`. */
  values: (context: CommunicationValuesContext) => z.ZodType<Values>;
  /** Its words by language (BCP 47, `en` always): the account's language, else its base language, else English. */
  words: { readonly en: DeclaredCommunicationWords<Values> } & Readonly<
    Record<string, DeclaredCommunicationWords<Values>>
  >;
}

/** A declared Communication on its way (`communicate`'s content): its identifier and its words in any language. */
export interface DeclaredCommunicationContent {
  type: string;
  message: (language: string) => DeclaredCommunicationMessage;
}
