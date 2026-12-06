# @sharadox/account-web-library

Passwordless Accounts, Authentication and Authorization for web applications, built on open standards with no
authentication framework, in Postgres (Kysely):

- **Accounts:** a Name, one Identifier (`luis-pires`, unique without regard to case) and Contacts (Emails).
- **Authentication:** Authentication Codes sent to Emails, and Authenticator Applications (TOTP). Every
  Authentication Method is as good as another: with Required ones, each of them is asked for; with none, any one.
- **Accesses:** what a signed-in browser, a key or an Application holds; one token each, stored only as a hash, valid
  in exactly one Application. A Sign In's Access never expires unless the person asks for 30 days.
- **Authorization:** Applications define Actions and Authorization Groups (the Index Authorization Group holds
  everyone); an Access may do an Action when one of its account's groups grants it.
- **Punishments:** Applications publish Rules; each Rule carries Punishments by type (`ban` first), with up to two
  Punishment Reviews.
- **Sign In with an Application:** OAuth 2.0 authorization codes with PKCE, a token endpoint and introspection.
- **Avatars** in any S3 bucket (or memory, for tests), every upload checked in code; Communications (in each Application and to each Email); Application Accounts.
- **Inactivity:** an account with no activity for 2 years is deleted, after warnings 6, 3 and 1 months before.
- **Languages:** each Application declares the languages it speaks; each account keeps one (set at Create Account,
  changeable on the Account page), and every Email to it uses that language. English is the default everywhere.

The database stores no display text: things are named by identifiers, unique without regard to case; the words come
from the library (`ACCOUNT_WORDS`, `accountIdentifierWords`) and the Application (`IdentifierWords`). Every kind is
a table of its own and every flag a table whose row means yes, so a new type is a new row or table, never a column.

One deployment per company. Everything company-specific is configuration.

## Install

```sh
pnpm add @sharadox/account-web-library
```

It needs `@sharadox/database-web-library` (migrations) and `@sharadox/protection-web-library` (rate limits and proof
of work) tables in the same database.

## Configuration

Every server function takes an `AccountServer` (`/account-server/type`):

```ts
import {
  amazonS3FileStorageFromEnvironment,
  fileStorageBranch,
} from "@sharadox/account-web-library/amazon-s3-file-storage";
import { createEmailChannel } from "@sharadox/account-web-library/email-channel";

const server: AccountServer = {
  database, // Kysely<AccountServerDatabase>: prepareAccountSystem migrates it
  // `from` is the application's own sender, for example communications@web.<domain>; nothing is hardcoded
  emailChannel: createEmailChannel({ sender, from, design, siteAddress: "https://account.example.com", logos }),
  fileStorage: amazonS3FileStorageFromEnvironment(),
  secret: process.env.ACCOUNT_SECRET!, // 32 characters or more; every key is derived from it
  // languages: the ones it speaks besides English (BCP 47), which accounts may choose
  application: { identifier: "luis-pires-decor", branch: fileStorageBranch(), languages: ["pt"] },
  limits: {}, // any of DEFAULT_ACCOUNT_LIMITS
};

await prepareAccountSystem(server, { owner, rules, previewAccounts }); // when the server starts
```

- `/account-preparation`: `prepareAccountSystem(server, { owner: { name, identifier, email } | null, rules: {
identifier, punishments }[], previewAccounts? })` → `{ ownerAccountId, applicationId }` or null (no owner yet). It
  runs the migrations (protection, then account), makes the owner's account, the site's Application
  (`setUpAccountApplication`) and its public Rules (one left out is deleted), and the test accounts for previews only
  on development branches: on `index` (production) only the owner exists. Running it again changes nothing.

- `DEFAULT_ACCOUNT_LIMITS`: `perContact`, `perAddress`, `global` (token buckets for code sending),
  `verificationsPerAddress`, `applicationRequestsPerAddress`, `dailyEmails` (2000), `difficulty` (proof of work, 14).
  `accountLimits(server)` merges them; `accountTables(server)` types the database.
- **File storage:** the variables `FILE_STORAGE_AMAZON_S3_BUCKET`, `FILE_STORAGE_AMAZON_S3_REGION`,
  `FILE_STORAGE_AMAZON_S3_ROLE` (the role a Vercel deployment takes through its OIDC identity); the branch comes from
  `FILE_STORAGE_BRANCH`, else Vercel's `VERCEL_GIT_COMMIT_REF`, and must be a branch name (`fileStorageBranch()`). The
  bucket is the Application, so object keys have no Application in them: `<branch>/<area>/<thing>/<UUIDv7>.<extension>`
  (`fileKey`, `fileKeyPrefix(branch)`), for example `development/account/avatar/0193….webp`. The role needs
  `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject` on `<branch>/*` and `s3:ListBucket` with the condition
  `s3:prefix = <branch>/*` (without it a missing object answers 403 and deletions can't be confirmed); whatever calls
  `deleteBranchFiles` needs `ListBucket` and `DeleteObject` on the deleted branch's prefix.
- **Emails:** `createEmailChannel({ sender, from, design, siteAddress, logos? })`. `siteAddress` is the account site;
  the inactivity warning links to its `COMMUNICATION_DISABLING_PATH` route, and carries the same link as RFC 8058's
  one-click unsubscribe (`List-Unsubscribe`, `List-Unsubscribe-Post: List-Unsubscribe=One-Click`), so the route's POST
  must accept the ticket from the query.

## Storage

`migrateAccount(database)` runs `accountMigrations` (forward only, checksummed, table `account_migration`):
`0001-account-model`, `0002-punishment-and-identifier` and `0003-language-and-kind`. Every id is a UUIDv7; foreign keys
cascade unless they protect something. Tables: `account`, `identifier`, `account_identifier`, `contact`, `email`,
`account_contact`, `authentication_method`, `required_authentication_method` (a row: Required),
`contact_authentication_method`, `device_authentication_method`, `authenticator_application`, `authentication_code`,
`access` (with its one `application_id`), `access_action`, `application`, `application_address`, `application_secret`,
`application_language`, `action`, `authentication_required_action` (a row: the Action requires an Authentication),
`authorization_group`, `authorization_group_action`, `account_authorization_group`, `rule`, `punishment_type` (`ban`),
`rule_punishment`, `punishment`, `punishment_identifier`, `punishment_contact`, `punishment_review`,
`punishment_review_outcome` (`upheld`), `punishment_review_decision`, `authorization_code`,
`application_account` (an account in each Application it uses: made by its first membership, Access or code of Sign In
with…; deleting it takes them, and its bell and switches there, with it), `communication` (`authentication-code`,
`contact-added`, `inactivity-warning`, `punishment-issued`, `punishment-review-decided`, `punishment-lifted`), `communication_type`
(`application`: the bell; `contact`: Emails), `communication_communication_type` (every Communication on every type,
Authentication Codes only to Contacts), `application_communication` (the bell, per Application Account),
`application_communication_read`, `application_communication_disabled`, `contact_communication_disabled`,
`required_communication` (`authentication-code` only), `language` (BCP 47, `en` and `pt`, without a region), `account_language`, `account_activity`, `inactivity_warning_stage` (`six-months`, `three-months`,
`one-month`), `inactivity_warning`, `branch`, `file_area`, `file_thing`, `file_type` (PNG, JPEG, GIF, WebP, AVIF, SVG),
`file`, `account_avatar`.

Things are named by an `identifier` column, never by display text: unique without regard to case in their scope
(`lower(identifier)` unique indexes; code compares with `identifierIs` and upserts with `identifierConflict` from
`/identifier-match`). The library's own identifiers are kebab-case (`/system-identifier-check` `isSystemIdentifier`);
the ones an account defines for its Applications (Applications, Actions, Authorization Groups, Rules) take any form, 1
to 100 characters without spaces at either end (`/defined-identifier-check` `isDefinedIdentifier`). Data a Punishment
type needs goes in its own tables, never new nullable columns. Kinds are tables of identifiers (`/kind`
`kindId(database, table, identifier)` adds a Communication, branch, file area or thing, or language
the first time it is used; `findKindId` only looks); languages are BCP 47 (`/language` `DEFAULT_LANGUAGE` `"en"`,
`canonicalLanguage`, `isLanguageIdentifier`, `languageFallbacks` (`pt-PT` → `pt` → `en`), `resolveLanguage(languages,
requested)`, `formattingLocale` (`pt` → `pt-PT`, `en` → `en-US`, where a region can't be avoided)). Every table, function
and migration table lives in the Postgres schema `index` (migration `0005-index-schema` moves them there and drops
`public`).

The database itself keeps the rules: every account has exactly one Identifier and at least one Email Authentication
Method (deferred checks, so a transaction can swap them); removing a Contact or a Device removes its Authentication
Method; links stay within one account and one Application (an Access is authorized only for its own Application's Actions); a
Punishment's type is one its Rule carries; a Punishment keeps its Identifier and Contacts from being
deleted; a Punishment has at most two reviews; a file row can't go before its object (deleted first and confirmed),
and a file's branch, area, thing and type can't go before the file; a required Communication can't be turned off
(making one required turns it back on for everyone). Types:
`AccountDatabase`, `AccountServerDatabase` at `/account-database/type`.

## Authentication

One flow for signing in, creating an account and authenticating before an Action. The state travels in a sealed
(encrypted) ticket that lasts 30 minutes, so nothing on the page shows whether an account exists: an unknown
Identifier gets a made-up Email that goes through the same proof of work, limits and code box, and never proves.
Every step takes a single-use proof-of-work `solution` and is refused with `proof` without a valid one
(`/proof-of-work-check` `checkProofOfWork(server, { solution })`); rate limits and BotID stay as they are.

1. `issueChallenge(server)` → a proof-of-work challenge for the browser (`@sharadox/protection-web-library`), valid
   `CHALLENGE_LIFETIME_SECONDS` (300; `/challenge-lifetime`, with `CHALLENGE_RENEWAL_SECONDS` 240, browser-safe).
2. `startAuthentication(server, { identification: { kind: "identifier", value } | { kind: "email", address }, solution
})` → `{ status: "started", view }` or `refused` (`proof`, `identifier`, `address`).
   `startActionAuthentication(server, { access, solution })` → `{ status: "started", view }` or refused (`proof`) for
   an Action that requires Authentication.
3. A view is `{ ticket, step: "methods" | "create-account" | "complete", rule: "all" | "any", methods }`; each method
   `{ reference, kind: "email" | "authenticator-application", hint, required, proven, sentAt?, expiresAt?, resendAt? }`.
4. `requestAuthenticationCode(server, { ticket, reference, language?, clientAddress, solution })` (`language`: the
   page's, used only for an Email without an account; an account's Email gets its account's language) → `{ status: "sent",
view, expiresAt, resendAt, deliver }` (call `deliver()` after answering) or refused (`ticket`, `method`,
   `too-soon`, `proof`, `rate-limit` with `retryAfterSeconds`, `unavailable`).
5. `proveAuthenticationMethod(server, { ticket, reference, code, clientAddress, solution })` → `{ status: "proven",
view }` or refused (`proof`, `ticket`, `method`, `incorrect`, `none`, `rate-limit`).
6. `completeAuthentication(server, { ticket, solution, deleteAfterThirtyDays? })` → `{ status: "signed-in", accountId,
accessId, token, expiresAt }` (a new Access for the server's Application, its token for a `__Host-` cookie;
   `expiresAt` null: it never expires, or 30 days after creation with `deleteAfterThirtyDays`, `/sign-in-expiry`
   `signInExpiry`, `SIGN_IN_TEMPORARY_DAYS`), `{ status: "authenticated", accessId }` (an Action's Authentication: the
   Access is marked authenticated for 10 minutes) or refused (`proof`, `ticket`, `incomplete`, `create-account`). A
   Sign In is activity.
7. An Email with no account: `authenticationIdentifierAvailability(server, { ticket, value, solution })`, then
   `createAccountFromAuthentication(server, { ticket, name, identifier, solution, deleteAfterThirtyDays?, language? })`
   → `{ status: "created", accountId, accessId, token, expiresAt }` (`language`: the page's, kept as the account's
   when the Application speaks it). Nothing is saved before.

Codes: 6 digits, 10 minutes (`AUTHENTICATION_CODE_LIFETIME_SECONDS`), a new one after 60 seconds
(`AUTHENTICATION_CODE_RESEND_SECONDS`), 5 tries (`AUTHENTICATION_CODE_ATTEMPTS`), all from `/authentication-code-timing`
(safe in the browser). Every code comes in one email: "Account · Authentication Code".

The pieces underneath: `/authentication-state` `sealAuthentication`, `openAuthentication`,
`AUTHENTICATION_LIFETIME_SECONDS`; `/authentication-choice` `authenticationChoices`, `authenticationView`, `decoyKey`; `/proof-of-work-check`
`checkProofOfWork`;
`/authentication-code` `createAuthenticationCode(database, { contactId, secret })`,
`verifyAuthenticationCode(database, { contactId, code, secret })`; `/authentication-code-sending`
`sendAuthenticationCode(server, { contactId, address, language?, clientAddress, solution })` (in `contactLanguage`), `checkCodeSending`,
`limitCodeSending`; `/verification-limit` `limitVerification(server, { clientAddress })`; `/sealed-ticket`
`sealTicket(data, { secret, purpose, lifetimeSeconds })`, `openTicket(ticket, { secret, purpose })` (AES-256-GCM).

## Accesses and Authorization

- `/access-token`: `createAccessToken()` → `{ token, hash }`, `hashAccessToken(token)`.
- `/access-creation`: `createAccess(database, { accountId, applicationId, expiresAt?, actionIds?, authenticatedAt? })`
  → `{ accessId, token }` (valid in that one Application only; null `expiresAt`: never expires; with `actionIds`,
  only those Actions, all of that Application).
- `/access-read`: `readAccess(database, { token, applicationIdentifier })` → `Access` (`id`, `accountId`, `expiresAt`,
  `authenticatedAt`, `actionIds`, `applicationId`) or undefined, also for another Application's Access (cookies, the
  Bearer API and introspection all go through it). The first use of the day is recorded as activity. `/access-list`: `listAccesses(database, { accountId, currentAccessId? })`.
  `/access-deletion`: `deleteAccess(database, { accountId, accessId })`, `deleteAllAccesses(database, { accountId })`.
- `/access-authentication`: `AUTHENTICATION_FRESHNESS_SECONDS` (600), `markAccessAuthenticated(database, { accessId })`,
  `isRecentlyAuthenticated(access)`.
- `/authorization-check`: `may(database, { access, applicationIdentifier, actionIdentifier })` → `{ allowed: true }` or `{ allowed:
false, reason: "action" | "authorization" | "ban" | "authentication" }`. An Access may do only its own
  Application's Actions; under a Ban only `BANNED_ACCOUNT_ACTIONS`.
- `/application`: `createApplication(database, { ownerAccountId, identifier })`, `listOwnedApplications(database, {
accountId })`, `deleteApplication(server, { actorAccountId, applicationId })` (its files first, confirmed; refused
  `file-storage` when an object stays). `/application-ownership`
  `ownedApplication`. `/application-address`: `addApplicationAddress`, `removeApplicationAddress`,
  `listApplicationAddresses`. `/application-secret`: `createApplicationSecret` (shown once), `removeApplicationSecret`,
  `verifyApplicationSecret`.
- `/action`: `defineAction(database, { actorAccountId, applicationId, identifier, requiresAuthentication? })`, `deleteAction`,
  `listActions`, `setAuthenticationRequired(database, actionIds, required)`.
- `/authorization-group`: `INDEX_AUTHORIZATION_GROUP` (`index`), `createAuthorizationGroup`,
  `deleteAuthorizationGroup`, `grantAuthorizationGroupAction`, `revokeAuthorizationGroupAction`,
  `addAuthorizationGroupMember`, `removeAuthorizationGroupMember` (each `{ actorAccountId, applicationId, … }`),
  `listAccountAuthorizationGroups(database, { accountId, includeIndex? })`, `listApplicationAuthorizationGroups`.
- `/account-application`: `ACCOUNT_ACTIONS` (every Action of the account system, one per operation and named after it,
  with `requiresAuthentication`; a two-step flow is one Action, as `contact-addition`), `REPLACED_ACCOUNT_ACTIONS` (the
  shared Actions of earlier versions and the Actions each became: setting up gives the new ones their grants and
  Accesses once, then deletes the old ones),
  `BANNED_ACCOUNT_ACTIONS`, `setUpAccountApplication(server, { ownerAccountId })` (the account system's own
  Application, its Actions, Index Authorization Group and languages), `serverApplicationId(server)`.
- `/application-language`: `listApplicationLanguages(database, { applicationId })` (English first, always),
  `setApplicationLanguages(database, { applicationId, languages })` → `{ set: true, languages }` or refused
  `language-invalid` (replaces the declared ones).
- `/system-identifier-check` `isSystemIdentifier(text)` (lowercase words joined by `-`); `/defined-identifier-check`
  `isDefinedIdentifier(text)`; `/identifier-match` `identifierIs(column, value)`, `identifierConflict(scope?)`;
  `/branch-check` `isBranchName(text)`; `/uuid-check` `isUuid(text)`; `/return-address-check` `isReturnAddress(address)` (browser-safe).

## Sign In with an Application

- `/authorization-code`: `issueAuthorizationCode(database, { accountId, applicationIdentifier, returnAddress, codeChallenge,
codeChallengeMethod: "S256" })` → a single-use code for 60 seconds (`AUTHORIZATION_CODE_LIFETIME_SECONDS`), only to
  a registered return address; `exchangeAuthorizationCode(server, { applicationIdentifier, code, codeVerifier,
applicationSecret?, clientAddress })` → a never-expiring Access of that Application (`{ exchanged: true, token,
accessId }`).
- `/application-token-endpoint`: `handleApplicationTokenRequest(server, request, { clientAddress })` → the OAuth token
  response `{ access_token, token_type: "Bearer" }` (no `expires_in`: it doesn't expire; `grant_type=authorization_code`,
  client secret by Basic or form, PKCE always).
- `/access-introspection`: `handleAccessIntrospection(server, request, { clientAddress })` → RFC 7662 (`active`,
  `sub`, `exp`, `client_id`), for the Application's own secret and only that Application's Accesses.
- `/application-credential` `readApplicationCredential(headers, form)`; `/application-request-limit`
  `limitApplicationRequest(server, { clientAddress })`; `/oauth-response` `oauthResponse(body, status?, headers?)`
  (no-store); `/code-challenge` `codeChallenge(verifier)`, `verifiesChallenge(verifier, challenge)`.

## The account

- `/account-name`: `checkAccountName(name)` (1–50 characters, `ACCOUNT_NAME_MAXIMUM_LENGTH`). `/account-name-change`:
  `changeAccountName(database, { accountId, name })`.
- `/identifier`: `checkIdentifier(value)`, `identifierKey(value)`, `IDENTIFIER_MAXIMUM_LENGTH` (letters, digits, single
  `-`, `_` or `.` between them, 1–50). `/identifier-availability`: `identifierStatus`, `identifierAvailability(database,
{ value, accountId?, contactIds? })` → `{ available: true }` or `{ available: false, reason: "invalid" | "taken" |
"punishment" }`. `/identifier-claim` `claimIdentifier`; `/identifier-change` `changeIdentifier(database, { accountId,
value })` (not during a Ban; the old Identifier goes unless a Punishment holds it).
- `/account-creation`: `createAccount(database, { name, identifier, contactId, applicationIdentifier? })`.
  `/account-read`: `readAccount(database, { accountId })` → Name, Identifier, Emails.
- `/email-address` `normalizeEmail(address)`; `/email-hint` `hintEmail(address)` (`a•••@g•••.com`);
  `/email-contact` `findEmailContact`, `findOrCreateEmailContact`; `/contact-link` `linkContact(database, { accountId,
contactId, required? })`.
- `/contact-addition`: `requestContactAddition(server, { accountId, address, clientAddress, solution })`,
  `confirmContactAddition(server, { accountId, contactId, code, required?, clientAddress })` (the code and the account's
  other Emails' "contact-added" notice, a required Communication, go in the account's language).
- `/account-language`: `serverLanguages(server)`, `supportedLanguage(server, requested?)` (the requested one when the
  server's Application speaks it, else `"en"`), `readAccountLanguage(server, { accountId })` → `{ chosen, language }`,
  `accountLanguage(server, { accountId })`, `setAccountLanguage(server, { accountId, language })` → `{ changed: true }`
  or refused `language-unsupported`, `contactLanguage(server, { contactId, requested? })`. `/contact-removal`: `removeContact(database, { accountId, contactId })`
  (never the last Email).
- `/authentication-method`: `listAuthenticationMethods(database, { accountId })`. `/authentication-method-requirement`:
  `setAuthenticationMethodRequired(database, { accountId, authenticationMethodId, required })`.
- `/authenticator-application-setup`: `startAuthenticatorApplication(server, { accountId, issuer })` → `{ ticket, uri,
secret }` (the secret lives only in the sealed ticket until confirmed), `confirmAuthenticatorApplication(server, {
accountId, ticket, code, required? })`. `/authenticator-application-verification` `verifyAuthenticatorApplication`;
  `/authenticator-application-removal` `removeAuthenticatorApplication` (Email methods go with their Email, through `removeContact`).
- `/avatar-change`: `setAvatar(server, { accountId, bytes, contentType, fileName?, maximumBytes?, maximumWidth?,
maximumHeight?, maximumPixels? })` (stored exactly as uploaded, after `checkUpload`; the site passes the file's
  `name` and `type`), `removeAvatar(server, { accountId })` → `{ removed: true } | { removed: false, reason?:
"file-storage" }`. `/avatar-read`: `readAvatar(server, { accountId })`, `readAvatarObject(server, { fileId })`.
- `/upload-check`: `checkUpload(bytes, { declaredType, fileName?, maximumBytes?, maximumWidth?, maximumHeight?,
maximumPixels? })` → `{ accepted: true, contentType, extension, width, height }` or refused (`empty`, `size`, `type`,
  `mismatch`, `extension`, `unsafe` and the SVG reasons, `polyglot`, `corrupt`, `dimensions`): the one check every upload
  goes through. The real type comes from the bytes and must match the declared type and the name's extension; size
  (`UPLOAD_MAXIMUM_BYTES` 5 MiB) and dimensions (`UPLOAD_MAXIMUM_SIDE` 4096, `UPLOAD_MAXIMUM_PIXELS`) are limited;
  the image is decoded in full (sharp) to prove it valid; files that are also another format (data after the image's
  end, zip, PDF, RAR, 7z, HTML or PHP signatures) are refused; SVGs with scripts, event handlers, external references,
  `foreignObject`, entities or a DOCTYPE, `javascript:` or `data:` addresses are refused. No paid scanner. Pieces:
  `/image-type` `sniffImageType`, `/image-end` `findImageEnd`, `/foreign-signature` `findForeignSignature`,
  `/svg-check` `checkSvg`.
- `/file-record`: `insertFile(database, { applicationId, branch, area, thing, contentType, extension, byteSize })` →
  `{ fileId, key }` (the kinds become rows), `readFiles(database, { fileIds } | { branch } | { applicationId })` →
  `StoredFile[]` with their keys, `deleteBranchRow(database, branch)`.
- `/file-removal`: `removeFiles(server, { fileIds })` → objects deleted and confirmed gone first, then the rows that
  point to them and the `file` rows (refused `file-storage` when an object stays). `/file-sweep`:
  `sweepOrphanFiles(server, { now? })` deletes objects under the server's branch with no `file` row, older than a day.
  `/branch-file-deletion`: `deleteBranchFiles(server, { branch })` → for a deleted branch, its file rows through
  `removeFiles`, then any objects left under its prefix, then the branch's row (refuses `index`, `development` and the server's own branch:
  `branch-invalid`, `branch-protected`, `file-storage`).
- `/account-export`: `exportAccount(database, { accountId })` → everything the account holds, as JSON (with
  `lastActiveOn` and `language`, null when none was chosen).
- `/account-deletion`: `deleteAccount(server, { accountId })`: every Application the account owns goes too
  (`deleteApplication`, other accounts' Avatars in it included), then its Avatar, then the account; external files
  first and confirmed (refused `account`, `file-storage`). Deleting the owner of the site's own Application deletes
  that Application.
- `/account-activity`: `recordActivity(database, { accountId, now? })` (at most one write per account per day; Sign Ins
  and the first use of an Access each day), `readLastActiveDay`, `activityDay(now)`. `/account-inactivity`:
  `handleInactiveAccounts(server, { now? })`, `INACTIVITY_WARNING_COMMUNICATION` (`inactivity-warning`): 2
  years without activity deletes the account (Application owners too); warnings by email at each
  `inactivity_warning_stage` (6, 3 and 1 months before), each sent once (a long gap sends only the most urgent), in
  the account's language, not sent when the account turned them off.
- `/communication-disabling-link`: `COMMUNICATION_DISABLING_PATH` (`/communication-disabling`),
  `sealCommunicationDisabling(server, { accountId, identifier })` (a sealed ticket, 60 days),
  `communicationDisablingLink(siteAddress, ticket)`, `disableCommunicationFromLink(server, { ticket })` → `{ disabled:
true, identifier } | { disabled: false, reason: "ticket" | "required" | "system-identifier-invalid" }`, with no Sign
  In; each Email's link turns the Communication off for that Email only. The site's route shows a confirm button on GET (mail scanners open links) and calls it on POST (ticket from
  the query or the form, so a one-click POST works too).
- `/communication`: `communicate(server, { accountId, content, exceptContactIds?, now? })` → `{ application, contacts }`
  (each enabled Email first, each with its own turning-off link unless required, then the bell in the server's own
  Application), `createApplicationCommunication(database, { accountId, applicationId, identifier })`,
  `listApplicationCommunications(database, { accountId, applicationId })`, `markApplicationCommunicationRead`,
  `deleteApplicationCommunication`. `/communication-disabled`: `disableCommunication` and `enableCommunication`
  (`{ accountId, identifier, type: "application", applicationId } | { …, type: "contact", contactId }`),
  `listCommunicationSettings(database, { accountId, applicationId })` → `{ identifier, required, application:
boolean | null, contacts: { contactId, address, enabled }[] | null }[]`, `isCommunicationEnabled`,
  `isCommunicationRequired`, `AUTHENTICATION_CODE_COMMUNICATION` (the only required one), `CONTACT_ADDED_COMMUNICATION`,
  `PUNISHMENT_ISSUED_COMMUNICATION`, `PUNISHMENT_REVIEW_DECIDED_COMMUNICATION`.
- `/application-account`: `listApplicationAccounts(server, { accountId })` → `{ applicationId, identifier, createdAt,
hosting, owned }[]`, `deleteApplicationAccount(server, { accountId, applicationId })` (its files first, then its
  memberships, Accesses, codes, bell and switches in that Application; never its Punishments; the hosting
  Application's goes only with Delete Account).
- `/application-language`: `readApplicationLanguages` and `changeApplicationLanguages` (owner only), besides
  `listApplicationLanguages` and `setApplicationLanguages`. `/punishment-list`: `listIssuedPunishments(database, {
actorAccountId, applicationId })` (owner only). `/punishment-lifting`: `liftPunishment(server, { actorAccountId,
punishmentId })` (deleted, as a lifted review). `/punishment-issue`, `/punishment-lifting` and `/punishment-review-decision` take the
  server and answer `deliver`, which tells the account.
- `/account-maintenance`: `runAccountMaintenance(server, { now? })` daily, idempotent: inactive accounts (each
  warned in its language), expired codes, Accesses, authorization codes, ended Punishments,
  rate limits, used challenges, orphan objects. The report: `authenticationCodes`, `accesses`, `authorizationCodes`,
  `punishments`, `contacts`, `identifiers`, `rateLimitBuckets`, `usedChallenges`, `inactiveAccountsDeleted`,
  `inactivityWarnings`, `inactivityWarningsFailed`, `orphanObjects`.

## Punishments

- `/punishment-type`: `PunishmentType` (`"ban"`), `PUNISHMENT_TYPES`, `punishmentTypeIds(database)`. Each type is a
  `punishment_type` row by identifier; its words come from `accountIdentifierWords` ("Ban" / "Banimento").
- `/rule`: `defineRule(database, { actorAccountId, applicationId, identifier, punishments: { type, seconds }[] })`
  (`seconds`: how long; null: permanent; one per type; defining again changes them), `deleteRule`, `listRules` → `{
id, identifier, punishments }[]`. Refusals: `owner`, `defined-identifier-invalid`, `ban-invalid`, `punishment-invalid`.
- `/punishment-issue`: `issuePunishment(database, { actorAccountId, ruleId, accountId, now? })` → `{ issued: true,
punishments: { punishmentId, type, endsAt }[] }` (every Punishment the Rule carries) or refused (`owner`, `none`,
  `punishment`: the Rule carries none). Each holds the account's Identifier and Emails, so a new account can't take
  them back. A Ban blocks Identifier changes; another type moves to the new Identifier.
- `/punishment-list` `activePunishments(database, { accountId })` (each with its `type`); `/ban-state` `banState(database, { accountId })`.
- `/punishment-review`: `requestPunishmentReview(database, { accountId, punishmentId, statement })` (`PUNISHMENT_REVIEW_LIMIT` 2,
  `PUNISHMENT_REVIEW_STATEMENT_MAXIMUM_LENGTH`), `listPunishmentReviews(database, { actorAccountId })`.
  `/punishment-review-decision`: `decidePunishmentReview(database, { actorAccountId, punishmentReviewId, outcome: "upheld" |
"lifted" })` (lifted: the Punishment is deleted).

## Building blocks

`/one-time-code` (`createOneTimeCode`, `hashOneTimeCode`, `matchesOneTimeCode`), `/totp` (`createTotpSecret`,
`totpCode`, `verifyTotp`, `totpUri`), `/base-32`, `/secret-derivation` (`deriveSecret`, HKDF-SHA-256),
`/secret-encryption` (`encryptSecret`, `decryptSecret`), `/database-transaction` (`inTransaction`), `/file-key`,
`/file-storage/type` (`put`, `get`, `delete`, `list(prefix)` → `{ key, lastModified }[]`), `/memory-file-storage`
(`createMemoryFileStorage({ now? })`), `/amazon-s3-file-storage` (`createAmazonS3FileStorage({ bucket, region?,
roleArn? })`, `amazonS3FileStorageFromEnvironment`, `fileStorageBranch`), `/email-channel` (`createEmailChannel({
sender, from, design, siteAddress, logos? })` → `ContactChannel { send, communicate }`; Communications: `contact-added`,
`inactivity-warning`, `punishment-issued`, `punishment-review-decided`, `punishment-lifted`).

For unit tests only (never a deployment): `/test-database` `createTestAccountDatabase()`, `/test-server`
`createTestServer()` → `{ server, codes, communications, close }` (Application `example` on `development`), `/test-account`
`createTestAccount(database, identifier)`, `/test-application` `createTestApplication(database, ownerAccountId)`,
`/test-rule` `createTestRule(database, { applicationId, identifier, type?, seconds? })`, `/test-file`
`createTestFile(server, { applicationId, branch?, accountId? })`, `/test-image` `createTestImage(format)`,
`/test-solution` `createTestSolution(server)`, `/test-authentication` `signInByEmail({ server, codes }, address)`.
Preview accounts go through `prepareAccountSystem`'s `previewAccounts`, made on development branches only.

## Screens (React, for every company's site)

The account's interface, rendered by the site's thin routes: a company brings only its look (`AccountTheme`), its
words for its own identifiers and its server actions (passed as props; each answers `ScreenAnswer` from
`/screen-action/type`, `null` once done or `{ reason, retryAfterSeconds? }`). The rules every screen follows:

- **Speed:** nothing awaits all the data. Data props are unawaited Promises (`Promise<T>`), each read inside its own
  `Suspense`; the fallback is the real card without the data (labels and buttons at once, a value skeleton the size
  of each value, everything disabled). Dates are ISO strings.
- **Instant changes:** a change shows at once with a loader on the thing, and goes back if the server refuses;
  every result is a toast (`useScreenAction`), so the site wraps the screens in the interface's
  `ToastProvider`.
- **Words:** English and European Portuguese (`ACCOUNT_WORDS`, `say`, `explainRefusal`), Title Case for labels,
  buttons and headings. Rules, Actions, Authorization Groups, Punishment types and Communications are
  identifiers: their words come from the Application as an `IdentifierWords` dictionary (`/identifier-words/type`:
  `"<application identifier>.<identifier>"` or `"<identifier>"` → words, matched without regard to case;
  `identifierWord(words, identifier, applicationIdentifier?)`; `accountIdentifierWords(locale, applicationIdentifier?)`
  gives the account system's own Actions, Communications and Punishment types in English and Portuguese).

### Authentication: `/<locale>/account/authentication`

- `AuthenticationScreen({ locale, returnAddress, rulesHref?, challenge, start, startAction?, requestCode, prove,
complete, identifierAvailability, createAccount })`: the one place for every Authentication. Signed out: "Identifier" or
  "Email" to pick, then the field. Then the Authentication Methods of the view (`rule` "all": every one, each its own
  card; "any": a selector, then the chosen one): an Email card sends its code only on Send Code, then the code goes
  in a dialog of 6 boxes with its expiry (10 minutes) and the wait before a new code (60 seconds) counted down; an
  Authenticator Application takes a code without sending. Step "create-account": Name and Identifier (availability
  checked live), stored only once both are valid. Step "complete": `complete`, then back to `returnAddress`. Sign In
  and Create Account show an unchecked "Delete this Access after 30 days" box, sent as `deleteAfterThirtyDays`. With
  `startAction` (an Action's Authentication, `startActionAuthentication`): it starts in the browser (it needs a
  solution), no pick buttons and no box; refused, the card says why with Try Again. Keep `startAction` the same
  function between renders. The actions mirror the server
  functions with ISO dates (`AuthenticationScreenActions` at `/authentication-screen/type`); the token never
  reaches the browser (the site sets the cookie in `complete`/`createAccount`; a null `expiresAt` takes the longest
  cookie lifetime browsers keep, 400 days). Every action takes its own `solution`.
  `authenticationScreenView(view)` (`/authentication-screen-view`, server) converts an `AuthenticationView`. Proof of
  work is solved in the background from page load (`useSolutions(challenge, { ready? })`, `/solution-preparation`:
  `SOLUTIONS_READY` 3 kept ready, each renewed after `CHALLENGE_RENEWAL_SECONDS`), so the `challenge` action must
  return a new `issueChallenge(server)` on every call.
- `CodeDialog({ locale, open, onClose, title, text, onSubmit, expiresAt?, resendAt?, onResend? })`, `useCountdown(until)`
  and `formatClock(seconds)` (`/account-countdown`).

### Account Settings: `/<locale>/account`

- Layout: `accountAreas({ locale })` (Profile at `/<locale>/account`; Authentication `/authentication-methods`,
  Access `/access`, Communications `/communications`, Applications `/applications`, Data `/data` under it),
  `accountSectionPath(locale, area, section?)`, `accountAreaOfPath(path)`, `isAccountSection(area, section)`,
  `accountAuthenticationPath(locale, returnAddress?)`, `CHOOSE_ACCOUNT`; `AccountShell({ locale, areas })` (in a
  layout: the areas across the top, a sticky side menu that glides to each section and marks the one being read) and
  `AccountSection({ id, title, description?, hideTitle? })`.
- **Profile:** `AvatarCard({ locale, account: Promise<{ name, avatarUrl }>, changeAvatar(form /* "avatar" file */),
removeAvatar() })` (PNG, JPEG, GIF, WebP, AVIF or SVG, shown as uploaded; the site's `changeAvatar` passes the file's
  `name` as `fileName` and its `type` as `contentType` to `setAvatar`); `NameCard({ locale, name: Promise<string>,
changeName(name) })`; `IdentifierCard({ locale, identifier: Promise<string>, identifierAvailability(value),
changeIdentifier(value) })` (copy button, live availability); `LanguageCard({ locale, language: Promise<{ language,
languages }>, changeLanguage(language) })` (the account's one language for everything sent to it, chosen among
  the current Application's; `languageName(identifier, locale)`); `AuthorizationGroupList({ locale, groups:
Promise<{ applicationIdentifier, groupIdentifier }[]>, words })` (never the Index one).
- **Authentication:** `EmailList({ locale, emails: Promise<ListedEmail[]>, challenge, requestEmail({ address, solution
}) → { status: "sent", contactId, expiresAt, resendAt } | refusal, confirmEmail({ contactId, code, required }),
removeEmail(contactId), setRequired({ authenticationMethodId, required }) })`;
  `AuthenticatorApplicationList({ locale, authenticatorApplications: Promise<{ authenticationMethodId, required,
createdAt }[]>, startAuthenticatorApplication() → { ticket, uri, secret } | refusal,
confirmAuthenticatorApplication({ ticket, code, required }), removeAuthenticatorApplication(id), setRequired })`
  (QR code from `QrCode({ value, label })`, `/qr-code`, the key with a copy button). Each method one card with a
  Required switch and Remove.
- **Access:** `AccessPanel({ locale, accesses: Promise<ListedAccessView[]>, words, deleteAccess(accessId),
deleteAllAccesses() })` (creation date, expiration, "Current", Sign Out of All); `AccessCreationPanel({ locale,
actions: Promise<{ applicationIdentifier, actionIdentifier }[]>, words, createAccess({ applicationIdentifier,
actionIdentifiers, expiresAt: string | null }) → { status: "created", token } | refusal })` (the Access's one
  Application first, then its specific Actions or none, no expiration or a date and time; the token shown once with
  a copy button).
- **Communications:** `CommunicationInbox({ locale, communications: Promise<{ id, identifier, createdAt, readAt }[]>,
words, markRead(ids), deleteCommunication(id) })`; `CommunicationList({ locale, communications:
Promise<CommunicationView[]>, words, setCommunication({ identifier, enabled, type: "application" } | { …, type:
"contact", contactId }) })` (a switch for the Application and one per Email, for the types each goes on; Authentication
  Codes locked on; the site passes `listCommunicationSettings`).
- **Application Accounts:** `ApplicationAccountList({ locale, applicationAccounts: Promise<ListedApplicationAccount[]>,
deleteApplicationAccount(applicationId) })` (Delete asks first; none for the hosting Application).
- **Applications:** `ApplicationList({ locale, applications: Promise<ApplicationDetail[]>, words, createApplication(identifier),
deleteApplication(applicationId), …ApplicationActions })` (`/application-list/type`: Actions, Authorization Groups
  with their Actions and members, Rules with their Punishments, the Punishments it issued (issue by Identifier and
  Rule, lift), its languages, return addresses, the secret shown once), built from
  `ApplicationDetailPanel`, `ApplicationActionList`, `ApplicationAuthorizationGroupList`,
  `AuthorizationGroupActionList`, `AuthorizationGroupMemberList`, `ApplicationRuleList`, `ApplicationPunishmentList`, `ApplicationLanguageList`, `ApplicationAddressList`,
  `ApplicationSecretCard`, `IdentifierList` (`/identifier-list`) and `useOptimisticList(base, identify)` (`/optimistic-list`);
  `PunishmentReviewList({ locale, punishmentReviews: Promise<PunishmentReviewView[]>, words, decidePunishmentReview({
punishmentReviewId, outcome: "upheld" | "lifted" }) })`.
- **Data:** `DownloadPanel({ locale, href })`; `AccountDeletionCard({ locale, identifier: Promise<string>,
deleteAccount() })` (the Identifier typed to confirm; the Applications it owns go too).
- Pieces: `EditablePanel` (`/editable-field`), `AccountAvatar({ name, avatarUrl, size? })`, `formatAccountTime(iso,
locale)`, `AccountTheme({ theme })`.

### Ban, navigation, Rules, Sign In with an Application

- `BanScreen({ locale, ban: Promise<{ endsAt, punishments: { punishmentId, applicationIdentifier, ruleIdentifier, endsAt, reviewCount
}[] }>, words, requestPunishmentReview({ punishmentId, statement }), deleteAccount(), signOut(form), addAccountHref })`:
  the only screen of a banned account (the countdown or "Permanent Ban", Punishment Reviews left of two).
- `AccountButton({ locale, href, signedIn: Promise<boolean> })`: "Account", before the site's main action button,
  only when signed out. `AccountMenu({ locale, accounts: Promise<SignedInAccounts | null>, words, settingsHref,
addAccountHref, switchAccount(form), signOut(form) })`: the Avatar to the right of the main action button, opening
  Account Settings, the other accounts of this browser to switch to, Add Account, Sign Out, Sign Out of All Accounts
  and the account's Authorization Groups (never the Index one); forms post `account` (empty: every account).
  `CommunicationBell({ locale, unread: Promise<number>, words, load, markRead(ids?), deleteCommunication(id),
inboxHref })`.
- `RuleList({ locale, applicationIdentifier, rules: Promise<{ id, identifier, punishments }[]>, words })`: the public
  Rules of an Application with their Punishments (`describePunishments(punishments, locale)`,
  `/punishment-description`: "No Punishment" / "Sem Punição", or each joined by " · ").
- `AuthorizationScreen({ locale, request: Promise<{ applicationIdentifier, returnHost, account: { name, identifier,
avatarUrl } }>, words, proceed(), cancel(), addAccountHref })`: Sign In with an Application, which account and what
  Application, Continue or Cancel (`{ status: "leave", address }` sends the page there).

## License

Licença Sharadox de Código Aberto (Sharadox Open Source License), versão 0.2.0. See [LICENSE.md](LICENSE.md): the
[Portuguese text](source/license/portuguese.md) is the binding one, the [English translation](source/license/english.md)
is for convenience. Versions up to 0.5.2 were published under version 0.1.0 of the same license.
