import { ACCOUNT_WORDS } from "@sharadox/account-web-library/account-words";
import type { StoredData } from "@sharadox/account-web-library/account-stored-data/type";

const W = ACCOUNT_WORDS.stored;

/**
 * Everything the account system stores about a person, piece by piece, with its protection: the Encryption area's
 * list (and the source for a privacy policy). Field encryption of the Name, Identifier, Emails and Punishment Review
 * statements hasn't landed yet, so they are honestly `not-yet` until it does.
 *
 * @example
 * ACCOUNT_STORED_DATA.filter(({ protection }) => protection === "none"); // ids, times, hashes…, each with its reason
 */
export const ACCOUNT_STORED_DATA: readonly StoredData[] = [
  { key: "private-keys", label: W.privateKeys, protection: "end-to-end" },
  { key: "wrapped-keys", label: W.wrappedKeys, protection: "end-to-end" },
  { key: "authenticator-secret", label: W.authenticatorSecret, protection: "server" },
  { key: "name", label: W.name, protection: "not-yet", reason: W.notYetReason },
  { key: "identifier", label: W.identifier, protection: "not-yet", reason: W.notYetReason },
  { key: "email", label: W.email, protection: "not-yet", reason: W.notYetReason },
  {
    key: "punishment-review-statement",
    label: W.punishmentReviewStatement,
    protection: "not-yet",
    reason: W.notYetReason,
  },
  { key: "ids", label: W.ids, protection: "none", reason: W.idsReason },
  { key: "times", label: W.times, protection: "none", reason: W.timesReason },
  { key: "hashes", label: W.hashes, protection: "none", reason: W.hashesReason },
  { key: "public-keys", label: W.publicKeys, protection: "none", reason: W.publicKeysReason },
  { key: "settings", label: W.settings, protection: "none", reason: W.settingsReason },
];
