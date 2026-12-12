/** What adding a language came to: its identifier as stored, or why not (`language-invalid`: not BCP 47). */
export type LanguageAdd = { added: true; identifier: string } | { added: false; reason: "language-invalid" };
