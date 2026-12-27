import { ACCOUNT_FIELD_REGISTRY } from "@sharadox/account-web-library/account-field-registry";
import { ACCOUNT_WORDS } from "@sharadox/account-web-library/account-words";
import { registryStoredData } from "@sharadox/account-web-library/registry-stored-data";
import type { StoredData } from "@sharadox/account-web-library/account-stored-data/type";

const W = ACCOUNT_WORDS.stored;

/**
 * Everything the account system stores about a person, piece by piece, with its protection: the Encryption area's
 * list (and the source for a privacy policy). It is made from `ACCOUNT_FIELD_REGISTRY`, so each piece's protection is
 * the stored columns' own, and its reason the words of `ACCOUNT_WORDS.fieldReason`: the encrypted columns grouped into
 * the pieces a person knows (the Name, the Emails, the keys…), and the readable ones one piece per reason.
 *
 * @example
 * ACCOUNT_STORED_DATA.filter(({ protection }) => protection === "none"); // ids, times, hashes…, each with its reason
 */
export const ACCOUNT_STORED_DATA: readonly StoredData[] = registryStoredData(ACCOUNT_FIELD_REGISTRY, {
  columns: {
    "account.access_device_share.share_ciphertext": "device-shares",
    "account.account.name": "name",
    "account.account_key.private_key_ciphertext": "private-keys",
    "account.account_key_passkey_wrap.wrapped_key": "wrapped-keys",
    "account.account_key_recovery_wrap.wrapped_key": "wrapped-keys",
    "account.authenticator_application.secret_ciphertext": "authenticator-secret",
    "account.email.address": "email",
    "account.identifier.value": "identifier",
    "account.punishment_review.statement": "punishment-review-statement",
  },
  labels: {
    "device-shares": W.deviceShares,
    name: W.name,
    "private-keys": W.privateKeys,
    "wrapped-keys": W.wrappedKeys,
    "authenticator-secret": W.authenticatorSecret,
    email: W.email,
    identifier: W.identifier,
    "punishment-review-statement": W.punishmentReviewStatement,
  },
  reasons: ACCOUNT_WORDS.fieldReason,
  reasonLabels: {
    "link-used-by-server": W.ids,
    "time-used-by-server": W.times,
    "number-used-by-server": W.numbers,
    "hash-one-way": W.hashes,
    "application-setting": W.settings,
    "public-key": W.publicKeys,
    "passkey-identifier": W.passkeyIdentifiers,
    "salt-not-secret": W.salts,
    "system-record": W.records,
  },
});
