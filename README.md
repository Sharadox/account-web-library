# @sharadox/account-web-library

Passwordless Accounts, Authentication and Authorization for web applications, built on open standards with no
authentication framework, in Postgres (Kysely):

- **Accounts:** a Name, one Identifier (`luis-pires`, unique without regard to case) and Contacts (Emails).
- **Authentication:** Authentication Codes sent to Emails, and Authenticator Applications (TOTP). Every
  Authentication Method is as good as another: with Required ones, each of them is asked for; with none, any one.
- **Accesses:** what a signed-in browser, a key or an Application holds; one token each, stored only as a hash.
- **Authorization:** Applications define Actions and Authorization Groups (the Index Authorization Group holds
  everyone); an Access may do an Action when one of its account's groups grants it.
- **Penalties:** Applications publish Rules; a broken Rule brings a Penalty, a Ban when the Rule says so, with up to
  two Penalty Reviews.
- **Sign In with an Application:** OAuth 2.0 authorization codes with PKCE, a token endpoint and introspection.
- **Avatars** in any S3 bucket (or memory, for tests), checked by their bytes; Notifications and Communications.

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
  fileStorageEnvironment,
} from "@sharadox/account-web-library/amazon-s3-file-storage";
import { createEmailChannel } from "@sharadox/account-web-library/email-channel";

const server: AccountServer = {
  database, // Kysely<AccountServerDatabase>: run migrateProtection, then migrateAccount
  emailChannel: createEmailChannel({ sender, from, design, logos }),
  fileStorage: amazonS3FileStorageFromEnvironment(),
  secret: process.env.ACCOUNT_SECRET!, // 32 characters or more; every key is derived from it
  application: { key: "luis-pires-decor", environment: fileStorageEnvironment() },
  limits: {}, // any of DEFAULT_ACCOUNT_LIMITS
};
```

- `DEFAULT_ACCOUNT_LIMITS`: `perContact`, `perAddress`, `global` (token buckets for code sending),
  `verificationsPerAddress`, `applicationRequestsPerAddress`, `dailyEmails` (2000), `difficulty` (proof of work, 14),
  `signInAccessSeconds` (90 days). `accountLimits(server)` merges them; `accountTables(server)` types the database.
- **File storage:** the variables `FILE_STORAGE_AMAZON_S3_BUCKET`, `FILE_STORAGE_AMAZON_S3_REGION`,
  `FILE_STORAGE_AMAZON_S3_ROLE` (the role a Vercel deployment takes through its OIDC identity) and
  `FILE_STORAGE_ENVIRONMENT` (`index` or `development`). The bucket is the Application, so object keys have no
  Application in them: `<environment>/<area>/<file id>.<extension>` (`fileKey`), for example
  `development/account/avatar/0193….webp`.

## Storage

`migrateAccount(database)` runs `accountMigrations` (one migration, `0001-account-model`, table `account_migration`).
Every id is a UUIDv7; foreign keys cascade unless they protect something. Tables: `account`, `identifier`,
`account_identifier`, `contact`, `email`, `account_contact`, `authentication_method`, `contact_authentication_method`,
`device_authentication_method`, `authenticator_application`, `authentication_code`, `access`, `access_action`,
`access_application`, `application`, `application_address`, `application_secret`, `action`, `authorization_group`,
`authorization_group_action`, `account_authorization_group`, `rule`, `rule_ban`, `penalty`, `penalty_identifier`,
`penalty_contact`, `penalty_review`, `penalty_review_decision`, `authorization_code`, `notification`,
`notification_read`, `communication_disabled`, `file`, `account_avatar`.

The database itself keeps the rules: every account has exactly one Identifier and at least one Email Authentication
Method (deferred checks, so a transaction can swap them); removing a Contact or a Device removes its Authentication
Method; links stay within one account and one Application; a Penalty keeps its Identifier and Contacts from being
deleted; a Penalty has at most two reviews; an Application can't be deleted while it holds files. Types:
`AccountDatabase`, `AccountServerDatabase` at `/account-database/type`.

## Authentication

One flow for signing in, creating an account and authenticating before an Action. The state travels in a sealed
(encrypted) ticket that lasts 30 minutes, so nothing on the page shows whether an account exists: an unknown
Identifier gets a made-up Email that goes through the same proof of work, limits and code box, and never proves.

1. `issueChallenge(server)` → a proof-of-work challenge for the browser (`@sharadox/protection-web-library`).
2. `startAuthentication(server, { identification: { kind: "identifier", value } | { kind: "email", address } })` →
   `{ status: "started", view }` or `refused` (`identifier`, `address`). `startActionAuthentication(server, { access })`
   → `view` for an Action that requires Authentication.
3. A view is `{ ticket, step: "methods" | "create-account" | "complete", rule: "all" | "any", methods }`; each method
   `{ reference, kind: "email" | "authenticator-application", hint, required, proven, sentAt?, expiresAt?, resendAt? }`.
4. `requestAuthenticationCode(server, { ticket, reference, language, clientAddress, solution })` → `{ status: "sent",
view, expiresAt, resendAt, deliver }` (call `deliver()` after answering) or refused (`ticket`, `method`,
   `too-soon`, `proof`, `rate-limit` with `retryAfterSeconds`, `unavailable`).
5. `proveAuthenticationMethod(server, { ticket, reference, code, clientAddress })` → `{ status: "proven", view }` or
   refused (`ticket`, `method`, `incorrect`, `none`, `rate-limit`).
6. `completeAuthentication(server, { ticket })` → `{ status: "signed-in", accountId, accessId, token, expiresAt }` (a
   new Access, its token for a `__Host-` cookie), `{ status: "authenticated", accessId }` (an Action's Authentication:
   the Access is marked authenticated for 10 minutes) or refused (`ticket`, `incomplete`, `create-account`).
7. An Email with no account: `authenticationIdentifierAvailability(server, { ticket, value })`, then
   `createAccountFromAuthentication(server, { ticket, name, identifier })` → `{ status: "created", accountId,
accessId, token, expiresAt }`. Nothing is saved before.

Codes: 6 digits, 10 minutes (`AUTHENTICATION_CODE_LIFETIME_SECONDS`), a new one after 60 seconds
(`AUTHENTICATION_CODE_RESEND_SECONDS`), 5 tries (`AUTHENTICATION_CODE_ATTEMPTS`), all from `/authentication-code-timing`
(safe in the browser). Every code comes in one email: "Account · Authentication Code".

The pieces underneath: `/authentication-state` `sealAuthentication`, `openAuthentication`,
`AUTHENTICATION_LIFETIME_SECONDS`; `/authentication-choice` `authenticationChoices`, `authenticationView`, `decoyKey`;
`/authentication-code` `createAuthenticationCode(database, { contactId, secret })`,
`verifyAuthenticationCode(database, { contactId, code, secret })`; `/authentication-code-sending`
`sendAuthenticationCode(server, { contactId, address, language, clientAddress, solution })`, `checkCodeSending`,
`limitCodeSending`; `/verification-limit` `limitVerification(server, { clientAddress })`; `/sealed-ticket`
`sealTicket(data, { secret, purpose, lifetimeSeconds })`, `openTicket(ticket, { secret, purpose })` (AES-256-GCM).

## Accesses and Authorization

- `/access-token`: `createAccessToken()` → `{ token, hash }`, `hashAccessToken(token)`.
- `/access-creation`: `createAccess(database, { accountId, expiresAt?, actionIds?, applicationId?, authenticatedAt? })`
  → `{ accessId, token }` (null `expiresAt`: never expires; with `actionIds`, only those Actions).
- `/access-read`: `readAccess(database, { token })` → `Access` (`id`, `accountId`, `expiresAt`, `authenticatedAt`,
  `actionIds`, `applicationId`) or undefined. `/access-list`: `listAccesses(database, { accountId, currentAccessId? })`.
  `/access-deletion`: `deleteAccess(database, { accountId, accessId })`, `deleteAllAccesses(database, { accountId })`.
- `/access-authentication`: `AUTHENTICATION_FRESHNESS_SECONDS` (600), `markAccessAuthenticated(database, { accessId })`,
  `isRecentlyAuthenticated(access)`.
- `/authorization-check`: `may(database, { access, applicationKey, actionKey })` → `{ allowed: true }` or `{ allowed:
false, reason: "action" | "authorization" | "ban" | "authentication" }`. An Access bound to an Application may do
  only that Application's Actions; under a Ban only `BANNED_ACCOUNT_ACTIONS`.
- `/application`: `createApplication(database, { ownerAccountId, key })`, `listOwnedApplications(database, {
accountId })`, `deleteApplication(server, { actorAccountId, applicationId })`. `/application-ownership`
  `ownedApplication`. `/application-address`: `addApplicationAddress`, `removeApplicationAddress`,
  `listApplicationAddresses`. `/application-secret`: `createApplicationSecret` (shown once), `removeApplicationSecret`,
  `verifyApplicationSecret`.
- `/action`: `defineAction(database, { actorAccountId, applicationId, key, requiresAuthentication? })`, `deleteAction`,
  `listActions`.
- `/authorization-group`: `INDEX_AUTHORIZATION_GROUP` (`index`), `createAuthorizationGroup`,
  `deleteAuthorizationGroup`, `grantAuthorizationGroupAction`, `revokeAuthorizationGroupAction`,
  `addAuthorizationGroupMember`, `removeAuthorizationGroupMember` (each `{ actorAccountId, applicationId, … }`),
  `listAccountAuthorizationGroups(database, { accountId, includeIndex? })`, `listApplicationAuthorizationGroups`.
- `/account-application`: `ACCOUNT_ACTIONS` (every Action of the account system, with `requiresAuthentication`),
  `BANNED_ACCOUNT_ACTIONS`, `setUpAccountApplication(server, { ownerAccountId })` (the account system's own
  Application, its Actions and Index Authorization Group).
- `/key-check` `isKey(text)` (lowercase words joined by `-`); `/uuid-check` `isUuid(text)`.

## Sign In with an Application

- `/authorization-code`: `issueAuthorizationCode(database, { accountId, applicationKey, returnAddress, codeChallenge,
codeChallengeMethod: "S256" })` → a single-use code for 60 seconds (`AUTHORIZATION_CODE_LIFETIME_SECONDS`), only to
  a registered return address; `exchangeAuthorizationCode(server, { applicationKey, code, codeVerifier,
applicationSecret?, clientAddress })` → an Access bound to the Application.
- `/application-token-endpoint`: `handleApplicationTokenRequest(server, request, { clientAddress })` → the OAuth token
  response (`grant_type=authorization_code`, client secret by Basic or form, PKCE always).
- `/access-introspection`: `handleAccessIntrospection(server, request, { clientAddress })` → RFC 7662 (`active`,
  `sub`, `exp`, `client_id`), for the Application's own secret.
- `/application-credential` `readApplicationCredential(headers, form)`; `/application-request-limit`
  `limitApplicationRequest(server, { clientAddress })`; `/oauth-response` `oauthResponse(body, status?, headers?)`
  (no-store); `/code-challenge` `codeChallenge(verifier)`, `verifiesChallenge(verifier, challenge)`.

## The account

- `/account-name`: `checkAccountName(name)` (1–50 characters, `ACCOUNT_NAME_MAXIMUM_LENGTH`). `/account-name-change`:
  `changeAccountName(database, { accountId, name })`.
- `/identifier`: `checkIdentifier(value)`, `identifierKey(value)`, `IDENTIFIER_MAXIMUM_LENGTH` (letters, digits, single
  `-`, `_` or `.` between them, 1–50). `/identifier-availability`: `identifierStatus`, `identifierAvailability(database,
{ value, accountId?, contactIds? })` → `{ available: true }` or `{ available: false, reason: "invalid" | "taken" |
"penalty" }`. `/identifier-claim` `claimIdentifier`; `/identifier-change` `changeIdentifier(database, { accountId,
value })` (not during a Ban; the old Identifier goes unless a Penalty holds it).
- `/account-creation`: `createAccount(database, { name, identifier, contactId, applicationKey? })`.
  `/account-read`: `readAccount(database, { accountId })` → Name, Identifier, Emails.
- `/email-address` `normalizeEmail(address)`; `/email-hint` `hintEmail(address)` (`a•••@g•••.com`);
  `/email-contact` `findEmailContact`, `findOrCreateEmailContact`; `/contact-link` `linkContact(database, { accountId,
contactId, required? })`.
- `/contact-addition`: `requestContactAddition(server, { accountId, address, language, clientAddress, solution })`,
  `confirmContactAddition(server, { accountId, contactId, code, required?, language, clientAddress })` (the account's
  other Emails get the "contact-added" notice). `/contact-removal`: `removeContact(database, { accountId, contactId })`
  (never the last Email).
- `/authentication-method`: `listAuthenticationMethods(database, { accountId })`. `/authentication-method-requirement`:
  `setAuthenticationMethodRequired(database, { accountId, authenticationMethodId, required })`.
- `/authenticator-application-setup`: `startAuthenticatorApplication(server, { accountId, issuer })` → `{ ticket, uri,
secret }` (the secret lives only in the sealed ticket until confirmed), `confirmAuthenticatorApplication(server, {
accountId, ticket, code, required? })`. `/authenticator-application-verification` `verifyAuthenticatorApplication`;
  `/authenticator-application-removal` `removeAuthenticatorApplication` (Email methods go with their Email, through `removeContact`).
- `/avatar-change`: `setAvatar(server, { accountId, bytes, contentType, maximumBytes? })` (stored as uploaded, checked
  by `/image-check` `checkImage`: PNG, JPEG, GIF, WebP, AVIF or SVG without scripts, `IMAGE_MAXIMUM_BYTES`),
  `removeAvatar(server, { accountId })`. `/avatar-read`: `readAvatar(server, { accountId })`, `readAvatarObject(server,
{ fileId })`. `/image-type` `sniffImageType`; `/svg-check` `checkSvg`.
- `/account-export`: `exportAccount(database, { accountId })` → everything the account holds, as JSON.
- `/account-deletion`: `deleteAccount(server, { accountId })` (refused with `application-owner` while it owns
  Applications; its Avatar files go first).
- `/notification`: `createNotification`, `listNotifications`, `markNotificationRead`, `deleteNotification`.
  `/communication-disabled`: `disableCommunication`, `enableCommunication`, `listDisabledCommunications`,
  `isCommunicationEnabled` (`AUTHENTICATION_CODE_COMMUNICATION` can't be turned off).
- `/account-maintenance`: `runAccountMaintenance(server)` nightly: expired codes, Accesses, authorization codes,
  Penalties, rate limits and used challenges.

## Penalties

- `/rule`: `defineRule(database, { actorAccountId, applicationId, key, banSeconds? })` (`banSeconds`: a Ban for that
  long; null: a permanent Ban; left out: no Ban), `deleteRule`, `listRules`.
- `/penalty-issue`: `issuePenalty(database, { actorAccountId, ruleId, accountId, endsAt? })`: the Penalty holds the
  account's Identifier and Emails, so a new account can't take them back.
- `/penalty-list` `activePenalties(database, { accountId })`; `/ban-state` `banState(database, { accountId })`.
- `/penalty-review`: `requestPenaltyReview(database, { accountId, penaltyId, statement })` (`PENALTY_REVIEW_LIMIT` 2,
  `PENALTY_REVIEW_STATEMENT_MAXIMUM_LENGTH`), `listPenaltyReviews(database, { actorAccountId })`.
  `/penalty-review-decision`: `decidePenaltyReview(database, { actorAccountId, penaltyReviewId, outcome: "upheld" |
"lifted" })` (lifted: the Penalty is deleted).

## Building blocks

`/one-time-code` (`createOneTimeCode`, `hashOneTimeCode`, `matchesOneTimeCode`), `/totp` (`createTotpSecret`,
`totpCode`, `verifyTotp`, `totpUri`), `/base-32`, `/secret-derivation` (`deriveSecret`, HKDF-SHA-256),
`/secret-encryption` (`encryptSecret`, `decryptSecret`), `/database-transaction` (`inTransaction`), `/file-key`,
`/file-storage/type`, `/memory-file-storage` (`createMemoryFileStorage`), `/amazon-s3-file-storage`
(`createAmazonS3FileStorage({ bucket, region?, roleArn? })`, `amazonS3FileStorageFromEnvironment`,
`fileStorageEnvironment`), `/email-channel` (`createEmailChannel({ sender, from, design, logos? })` →
`ContactChannel { send, notify }`).

For tests: `/test-database` `createTestAccountDatabase()`, `/test-server` `createTestServer()` → `{ server, codes,
notices, close }`, `/test-account` `createTestAccount(database, identifier)`, `/test-solution`
`createTestSolution(server)`, `/test-authentication` `signInByEmail({ server, codes }, address)`.

## Screens (React, for every company's account site)

The account site's generic interface: a company brings only its look (`AccountTheme`), its name and its server
actions. Pages open at once with skeletons where data loads, every action shows a loader and then a notification,
one-time codes go in a pop-up of 6 boxes with a countdown, titles are in Title Case. English and European Portuguese
(`ACCOUNT_WORDS`, `say`, `explainRefusal`; `ACCOUNT_WORDS.action` names every Action, `ACCOUNT_WORDS.account` the
account system's words).

- **Look:** `AccountTheme({ theme })` sets `--account-*` custom properties.
- **Layout:** `accountAreas({ locale, administrator })`, `accountSectionPath(locale, area, section?)`,
  `accountAreaOfPath(path)`, `isAccountSection(area, section)`, `CHOOSE_ACCOUNT`; `AccountShell({ locale, areas })`
  and `AccountSection({ id, title, description?, hideTitle? })`.
- **Bar:** `AccountMenu`, `NotificationBell`, `AccountAvatar`.
- **Panels and pieces:** `OverviewPanel`, `TimeGreeting`, `DownloadPanel`, `AuthorizationScreen`, `ScopeList`,
  `SignOutScreen`, `CodeDialog` (`lifetimeSeconds`), `EditablePanel`, `PendingRows`, `formatAccountTime`.

The screens for the new account model (sign-in, Authentication Methods, Accesses, Applications, Penalties) come in the
next version.

## License

Licença Sharadox de Código Aberto (Sharadox Open Source License), versão 0.2.0. See [LICENSE.md](LICENSE.md): the
[Portuguese text](source/license/portuguese.md) is the binding one, the [English translation](source/license/english.md)
is for convenience. Versions up to 0.5.2 were published under version 0.1.0 of the same license.
