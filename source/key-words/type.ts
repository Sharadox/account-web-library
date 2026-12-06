/**
 * The words of keys (Rules, Actions, Authorization Groups, Notifications, Communications) in the reader's language,
 * from the Application's own internationalization: `"<application key>.<key>"` or `"<key>"` → its words.
 */
export type KeyWords = Readonly<Record<string, string>>;
