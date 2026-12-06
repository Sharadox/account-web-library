# @sharadox/account-web-library

Passwordless Accounts, Authentication and Authorization for web applications, built on open standards with no
authentication framework, in Postgres (Kysely):

- **Accounts:** a Name, one Identifier (`luis-pires`, unique without regard to case) and Contacts (Emails).
- **Authentication:** Authentication Codes sent to Emails, and Authenticator Applications (TOTP). Every
  Authentication Method is as good as another: with Required ones, each of them is asked for; with none, any one.
- **Accesses:** what a signed-in browser, a key or an Application holds; one token each, stored only as a hash.
- **Authorization:** Applications define Actions and Authorization Groups (the Index Authorization Group holds
  everyone); an Access may do an Action when one of its account's groups grants it.
- **Punishments:** Applications publish Rules; a broken Rule brings a Punishment, a Ban when the Rule says so, with up to
  two Punishment Reviews.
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
`authorization_group_action`, `account_authorization_group`, `rule`, `rule_ban`, `punishment`, `punishment_identifier`,
`punishment_contact`, `punishment_review`, `punishment_review_decision`, `authorization_code`, `notification`,
`notification_read`, `communication_disabled`, `file`, `account_avatar`.

The database itself keeps the rules: every account has exactly one Identifier and at least one Email Authentication
Method (deferred checks, so a transaction can swap them); removing a Contact or a Device removes its Authentication
Method; links stay within one account and one Application; a Punishment keeps its Identifier and Contacts from being
deleted; a Punishment has at most two reviews; an Application can't be deleted while it holds files. Types:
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
- `/authorization-check`: `may(database, { access, applicationIdentifier, actionIdentifier })` → `{ allowed: true }` or `{ allowed:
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
- `/system-identifier-check` `isSystemIdentifier(text)` (lowercase words joined by `-`); `/uuid-check` `isUuid(text)`; `/return-address-check` `isReturnAddress(address)` (browser-safe).

## Sign In with an Application

- `/authorization-code`: `issueAuthorizationCode(database, { accountId, applicationIdentifier, returnAddress, codeChallenge,
codeChallengeMethod: "S256" })` → a single-use code for 60 seconds (`AUTHORIZATION_CODE_LIFETIME_SECONDS`), only to
  a registered return address; `exchangeAuthorizationCode(server, { applicationIdentifier, code, codeVerifier,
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
"punishment" }`. `/identifier-claim` `claimIdentifier`; `/identifier-change` `changeIdentifier(database, { accountId,
value })` (not during a Ban; the old Identifier goes unless a Punishment holds it).
- `/account-creation`: `createAccount(database, { name, identifier, contactId, applicationIdentifier? })`.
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
  Punishments, rate limits and used challenges.

## Punishments

- `/rule`: `defineRule(database, { actorAccountId, applicationId, key, banSeconds? })` (`banSeconds`: a Ban for that
  long; null: a permanent Ban; left out: no Ban), `deleteRule`, `listRules`.
- `/punishment-issue`: `issuePunishment(database, { actorAccountId, ruleId, accountId, endsAt? })`: the Punishment holds the
  account's Identifier and Emails, so a new account can't take them back.
- `/punishment-list` `activePunishments(database, { accountId })`; `/ban-state` `banState(database, { accountId })`.
- `/punishment-review`: `requestPunishmentReview(database, { accountId, punishmentId, statement })` (`PUNISHMENT_REVIEW_LIMIT` 2,
  `PUNISHMENT_REVIEW_STATEMENT_MAXIMUM_LENGTH`), `listPunishmentReviews(database, { actorAccountId })`.
  `/punishment-review-decision`: `decidePunishmentReview(database, { actorAccountId, punishmentReviewId, outcome: "upheld" |
"lifted" })` (lifted: the Punishment is deleted).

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

## Screens (React, for every company's site)

The account's interface, rendered by the site's thin routes: a company brings only its look (`AccountTheme`), its
words for its own keys and its server actions (passed as props; each answers `ScreenAnswer` from
`/screen-action/type`, `null` once done or `{ reason, retryAfterSeconds? }`). The rules every screen follows:

- **Speed:** nothing awaits all the data. Data props are unawaited Promises (`Promise<T>`), each read inside its own
  `Suspense`; the fallback is the real card without the data (labels and buttons at once, a value skeleton the size
  of each value, everything disabled). Dates are ISO strings.
- **Instant changes:** a change shows at once with a loader on the thing, and goes back if the server refuses;
  every result is a notification (`useScreenAction`), so the site wraps the screens in the interface's
  `ToastProvider`.
- **Words:** English and European Portuguese (`ACCOUNT_WORDS`, `say`, `explainRefusal`), Title Case for labels,
  buttons and headings. Rules, Actions, Authorization Groups, Notifications and Communications are keys: their
  words come from the Application as a `IdentifierWords` dictionary (`/identifier-words/type`: `"<application key>.<key>"` or
  `"<key>"` → words; `identifierWord(words, key, applicationIdentifier?)`; `accountIdentifierWords(locale, applicationIdentifier?)` gives the
  account system's own).

### Authentication: `/<locale>/account/authentication`

- `AuthenticationScreen({ locale, returnAddress, view?, rulesHref?, challenge, start, requestCode, prove, complete,
identifierAvailability, createAccount })`: the one place for every Authentication. Signed out: "Identifier" or
  "Email" to pick, then the field. Then the Authentication Methods of the view (`rule` "all": every one, each its own
  card; "any": a selector, then the chosen one): an Email card sends its code only on Send Code, then the code goes
  in a dialog of 6 boxes with its expiry (10 minutes) and the wait before a new code (60 seconds) counted down; an
  Authenticator Application takes a code without sending. Step "create-account": Name and Identifier (availability
  checked live), stored only once both are valid. Step "complete": `complete`, then back to `returnAddress`. With
  `view` (an Action's Authentication, `startActionAuthentication`): no pick buttons. The actions mirror the server
  functions with ISO dates (`AuthenticationScreenActions` at `/authentication-screen/type`); the token never
  reaches the browser (the site sets the cookie in `complete`/`createAccount`). `authenticationScreenView(view)`
  (`/authentication-screen-view`, server) converts an `AuthenticationView`. Proof of work is solved in the
  background (`useSolutions(challenge)`, `/solution-preparation`).
- `CodeDialog({ locale, open, onClose, title, text, onSubmit, expiresAt?, resendAt?, onResend? })`, `useCountdown(until)`
  and `formatClock(seconds)` (`/account-countdown`).

### Account Settings: `/<locale>/account`

- Layout: `accountAreas({ locale })` (Profile at `/<locale>/account`; Authentication `/authentication-methods`,
  Access `/access`, Notifications `/notifications`, Applications `/applications`, Data `/data` under it),
  `accountSectionPath(locale, area, section?)`, `accountAreaOfPath(path)`, `isAccountSection(area, section)`,
  `accountAuthenticationPath(locale, returnAddress?)`, `CHOOSE_ACCOUNT`; `AccountShell({ locale, areas })` (in a
  layout: the areas across the top, a sticky side menu that glides to each section and marks the one being read) and
  `AccountSection({ id, title, description?, hideTitle? })`.
- **Profile:** `AvatarCard({ locale, account: Promise<{ name, avatarUrl }>, changeAvatar(form /* "avatar" file */),
removeAvatar() })` (any image, shown as uploaded, SVG included); `NameCard({ locale, name: Promise<string>,
changeName(name) })`; `IdentifierCard({ locale, identifier: Promise<string>, identifierAvailability(value),
changeIdentifier(value) })` (copy button, live availability); `AuthorizationGroupList({ locale, groups:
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
actions: Promise<{ applicationIdentifier, actionIdentifier }[]>, words, createAccess({ actions, expiresAt: string | null }) → {
status: "created", token } | refusal })` (specific Actions or none, no expiration or a date and time; the token
  shown once with a copy button).
- **Notifications:** `NotificationInbox({ locale, notifications: Promise<{ id, key, createdAt, readAt }[]>, words,
markRead(ids), deleteNotification(id) })`; `CommunicationList({ locale, communications: Promise<{ key, enabled
}[]>, words, setCommunication({ key, enabled }) })` (Authentication Codes locked on).
- **Applications:** `ApplicationList({ locale, applications: Promise<ApplicationDetail[]>, words, createApplication(key),
deleteApplication(applicationId), …ApplicationActions })` (`/application-list/type`: Actions, Authorization Groups
  with their Actions and members, Rules with their Punishment, return addresses, the secret shown once), built from
  `ApplicationDetailPanel`, `ApplicationActionList`, `ApplicationAuthorizationGroupList`,
  `AuthorizationGroupActionList`, `AuthorizationGroupMemberList`, `ApplicationRuleList`, `ApplicationAddressList`,
  `ApplicationSecretCard`, `IdentifierList` (`/identifier-list`) and `useOptimisticList(base, identify)` (`/optimistic-list`);
  `PunishmentReviewList({ locale, punishmentReviews: Promise<PunishmentReviewView[]>, words, decidePunishmentReview({
punishmentReviewId, outcome: "upheld" | "lifted" }) })`.
- **Data:** `DownloadPanel({ locale, href })`; `AccountDeletionCard({ locale, identifier: Promise<string>,
deleteAccount() })` (the Identifier typed to confirm).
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
  `NotificationBell({ locale, unread: Promise<number>, words, load, markRead(ids?), deleteNotification(id),
inboxHref })`.
- `RuleList({ locale, applicationIdentifier, rules: Promise<{ id, key, ban }[]>, words })`: the public Rules of an
  Application with their Punishment (`describePunishment(ban, locale)`, `/punishment-description`).
- `AuthorizationScreen({ locale, request: Promise<{ applicationIdentifier, returnHost, account: { name, identifier,
avatarUrl } }>, words, proceed(), cancel(), addAccountHref })`: Sign In with an Application, which account and what
  Application, Continue or Cancel (`{ status: "leave", address }` sends the page there).

## License

Licença Sharadox de Código Aberto (Sharadox Open Source License), versão 0.2.0. See [LICENSE.md](LICENSE.md): the
[Portuguese text](source/license/portuguese.md) is the binding one, the [English translation](source/license/english.md)
is for convenience. Versions up to 0.5.2 were published under version 0.1.0 of the same license.
