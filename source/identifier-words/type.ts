/**
 * The words of identifiers (Rules, Actions, Authorization Groups, Punishment types, Communications, Communications) in
 * the reader's language, from the Application's own internationalization: `"<application identifier>.<identifier>"`
 * or `"<identifier>"` → its words.
 */
export type IdentifierWords = Readonly<Record<string, string>>;
