# @sharadox/account-web-library

Passwordless accounts for web applications, built on open standards, with no auth framework:

- one-time codes sent to a contact;
- two-factor codes from authenticator apps (TOTP);
- roles and bans per application;
- OpenID Connect for people and agents.

One deployment per company. Everything company-specific is configuration.

**Status: 0.1.0, in progress.** Sign-in by emailed code with optional two-factor (authenticator apps and recovery
codes), and everything an account manages for itself: name, identifier, picture, contacts, devices, activity, data
export and deletion. Roles, bans and the OpenID Connect server come next (see `CHANGELOG.md`).

## Install

```sh
pnpm add @sharadox/account-web-library
```

## The sign-in flow

Signing up and signing in are the same three steps, on one `AccountServer`:
`{ database, channels, secret, limits? }`. The database holds the account tables and protection-web-library's
(`migrateProtection` and `migrateAccount`). `secret` is `ACCOUNT_SECRET`: at least 32 random characters, server only.
Every key is derived from it with `deriveSecret`.

1. `issueChallenge(server)` gives the page a proof-of-work challenge, which the browser solves in the background.
2. `startSignIn(server, { contact, solution, address, language, now? })` checks, in this order:
   - the proof of work (single use);
   - the contact and its channel;
   - rate limits per contact, per address group and for everyone;
   - the channel's daily spending cap.

   It answers `{ status: "sent", requestId, deliver }`, and you call `deliver` after answering (Next.js `after()`).
   Each send is recorded in the audit log as `code.sent`, or as `code.delivery-failed` with the error, never the
   code.
   Otherwise it answers `refused` with `proof`, `contact`, `unavailable` (the cap is reached: sending pauses), or
   `rate-limit` with `retryAfterSeconds`. The answer never depends on whether an account exists.

3. `finishSignIn(server, { requestId, code, address, token, now? })` limits guesses per address group. It answers:
   - `signed-in`, with `{ accountId, token }`: set `token` as the cookie;
   - `more`, with `{ ticket, methods, recoveryCode }`, when other required methods are left (step 5);
   - `sign-up`, with `{ ticket }`, for a contact with no account (nothing is saved until step 4);
   - `refused`, with the code's reason or `rate-limit`.
4. `finishSignUp(server, { ticket, name, identifier, token, userAgent?, now? })` creates the account and signs it
   in. A refused name or identifier can be tried again with the same ticket, which lasts 15 minutes.
5. **Authentication methods** (`authentication-method`, `sign-in-step`): an account's verified sign-in emails and
   its authenticator apps (any number, each named). Each can be **required**: then every sign-in passes it. Without
   any required method one is enough; with some, all of them, in any order, after the first.
   - `startSignInWithIdentifier(server, { identifier, solution, address, now? })` starts with an identifier instead
     of an email: `choose` with the account's `methods` (emails only hinted at: `a•••@example.com`).
   - `sendSignInStepCode(server, { ticket, contactId, address, language })` sends an email step's code.
   - `finishSignInStep(server, { ticket, step, address, token, userAgent?, now? })` takes one step:
     `{ kind: "email", requestId, code }`, `{ kind: "authenticator", id, code }` (never the same 30-second step
     twice) or `{ kind: "recovery-code", code }` (single use; stands in for an authenticator). It answers
     `signed-in`, `more` (with what's left; tickets last 10 minutes) or `refused`. Guesses are limited per
     account and per address group.
   - `authenticationMethods(database, { accountId })`, `setMethodRequired(database, { accountId, kind, id,
required })` (step-up first), `contactHint(contact)`.

A sign-in on a browser new to the account system answers with `notify`: call it after answering, to tell every
email (`new-sign-in`).

Pass `token` (the cookie) to `startSignIn` too: a contact of an account already signed in on that browser gets
`{ status: "signed-in", accountId }` and no code. Codes are 6 digits, shown in emails one box per digit, under
subjects that start with "Account · " ("Conta · "). A used code request forgets the address it was sent to. Identifiers are
always stored and passed without the `@` that the interface shows in front of them.

`DEFAULT_SIGN_IN_LIMITS` (`account-server`):

| Limit                     | Default                           |
| ------------------------- | --------------------------------- |
| `perContact`              | 3 codes, then 1 every 5 minutes   |
| `perAddress`              | 10, then 1 a minute               |
| `global`                  | 200, then 1 a second              |
| `verificationsPerAddress` | 20 typed codes, then 1 every 30 s |
| `dailySendsPerChannel`    | 2,000                             |
| `difficulty`              | 14 bits                           |

`createTicket` and `readTicket` (`signed-ticket`) carry signed, short-lived data between steps.

## Storage

Postgres through Kysely (`@sharadox/database-web-library`). Run `migrateAccount(database)` when the application
migrates: the tables are tracked in their own table (`account_migration`). Type Kysely with `AccountDatabase`
(`account-database/type`). The database enforces the rules itself, as the last line behind the code:

- ids are UUIDv7;
- every row's id is a UUIDv7, and foreign keys cascade updates and deletes (an application with audit events
  can't be deleted);
- identifiers live in one table for everything that has one (accounts now, organizations later), follow the rules,
  and are unique without regard to case; every account keeps exactly one;
- names have 1 to 50 characters, trimmed, with no control characters;
- a verified contact belongs to one account only;
- every person keeps at least one verified sign-in contact, checked when a change commits;
- agents have an owner (and go with them);
- the audit log is never changed.

Tests: `createTestAccountDatabase()` (`test-database`) gives a migrated Postgres in memory (PGlite, a development
dependency).

## API

Each export has its own entry point (`@sharadox/account-web-library/<name>`).

### `account-name`: `checkAccountName(name)`, `ACCOUNT_NAME_MAXIMUM_LENGTH`

The name an account shows: any letters and symbols, 1 to 50 characters once trimmed and with runs of spaces made
single, and no control characters. `checkAccountName("  Luís   Pires ")` → `{ valid: true, name: "Luís Pires" }`.

### `identifier`: `checkIdentifier(name)`, `identifierKey(name)`, `IDENTIFIER_MAXIMUM_LENGTH`

The rules:

- 1 to 50 characters;
- A–Z, a–z and 0–9, with `-`, `_` or `.` allowed only between letters or digits, never two in a row;
- shown as written, but unique without regard to case: `abc` and `aBc` are the same identifier.

```ts
checkIdentifier("Luis-Pires"); // { valid: true, identifier: "Luis-Pires", key: "luis-pires" }
checkIdentifier("a--b"); // { valid: false, reason: "characters" }
```

Store `key` under a unique index.

### `one-time-code`: `createOneTimeCode(length = 6)`, `hashOneTimeCode(code, { pepper, purpose })`, `matchesOneTimeCode(code, hash, { pepper, purpose })`

- Codes are uniform random digits.
- Only an HMAC-SHA-256 is stored, under a pepper of at least 32 characters kept outside the database, and bound to
  its purpose (`sign-in:<request id>`).
- Matching ignores spaces and runs in constant time.

### `totp`: `createTotpSecret()`, `totpCode(secret, now, { digits = 6, period = 30 })`, `verifyTotp(secret, code, now, { lastUsedStep })`, `totpUri({ issuer, account, secret })`

RFC 6238 with SHA-1, 6 digits and 30-second steps.

- **Verification:** one step of drift is accepted either side. Steps at or before `lastUsedStep` are refused, so a code
  can't be replayed. Store the returned `step`.
- **`totpUri`:** gives the `otpauth://` address to show as a QR code. Its `secret` parameter is the text to type in.

```ts
const secret = createTotpSecret(); // store encrypted
const address = totpUri({ issuer: "Luis Pires Decor", account: "luis-pires", secret });
const result = verifyTotp(secret, typed, Date.now(), { lastUsedStep });
```

### `base-32`: `encodeBase32(bytes)`, `decodeBase32(text)`

RFC 4648 base 32 without padding. Decoding accepts lowercase, spaces and padding.

### `effective-permissions`: `effectivePermissions({ application, resource?, now, defaultRole, roles, grants, scope?, ownerPermissions? })` → `Set<string>`

What an account may do in one application, now:

1. Active grants count: started, not ended, in the application or global, and for the whole application or the
   resource asked.
2. An active **exclusive** role (a ban) leaves only its own permissions.
3. Otherwise the result is the default role plus every active role.
4. Only the application's permissions (`platform.…`) and the account system's own (`account.…`) are kept.
5. The result is limited to `scope` (a token or key) and to `ownerPermissions` (an agent's owner).

### `ban-length`: `banLength([{ schedule, previousOffenses }])` → seconds or `"permanent"`

- Each rule gives its schedule's penalty for this offense, and the last penalty repeats.
- Several rules broken at once give the longest of their penalties.

### `recovery-code`: `createRecoveryCodes(count = 10)`, `normalizeRecoveryCode(code)`

Codes like `7KQM-W3HD-9TXA` (about 59 bits each), from characters that can't be misread. Hash each one with
`hashOneTimeCode(normalizeRecoveryCode(code), { pepper, purpose: "recovery:<account id>" })`.

### `email-contact`: `normalizeEmail(address)`, `emailLedgerForm(address)`

- `normalizeEmail` trims and lowercases, and throws for text that isn't an email address.
- `emailLedgerForm` also drops `+tags`, for the banned-contact ledger.

### `person-account`: `createPersonAccount(database, { name, identifier, contact, now? })`

Creates a person with the contact their one-time code just proved, stored verified, and records `account.created`.
Returns `{ created: true, accountId, contactId }`, or `{ created: false, reason }` with `name-invalid`,
`identifier-invalid`, `identifier-taken` or `contact-taken`.

### `identifier-availability`: `identifierAvailability(database, identifier)` → `available` | `taken` | `invalid`

Rate limit it: it tells whether an account exists.

### `identifier-change`: `changeIdentifier(database, { accountId, identifier })`

Any time, and the old name is free at once; the audit log keeps `{ from, to }`. Reasons: `identifier-invalid`,
`identifier-taken`, `no-account`.

### `contact-lookup`: `findAccountByContact(database, contact)` → `{ accountId, contactId, signIn }` or undefined

Verified contacts only, normalized first.

### `contact-addition`, `contact-verification`, `contact-removal`

- `addContact(database, { accountId, contact, now? })` adds it unverified. Reasons: `already-added`,
  `contact-taken`, `no-account`.
- `verifyContact(database, { accountId, contactId, now? })` once its code came back. Reasons: `no-contact`,
  `contact-taken` (another account verified it first).
- `removeContact(database, { accountId, contactId })`. Reasons: `no-contact`, `last-sign-in-contact`.

Each is recorded in the audit log. Ask for a fresh code first (step-up) and tell the other contacts.

### `code-request`: `requestCode(database, { purpose, contact, accountId?, pepper, length = 6, lifetimeSeconds = 600, now? })` → `{ requestId, code, contact, expiresAt }`

Starts a one-time code for `sign-in`, `contact-verification` or `step-up`.

- Only an HMAC bound to the purpose and request is stored.
- A new request replaces the open one for the same contact and purpose.
- Send the code after answering the request, so timing reveals nothing. Rate limit and cap the sends first
  (`limitRate`, `spendFromCap` from protection-web-library).

### `code-verification`: `verifyCode(database, { requestId, code, purpose, pepper, maximumAttempts = 5, now? })`

Returns `{ valid: true, contact, accountId }` (the account that asked, null for sign-in), or `{ valid: false, reason }`
with `unknown`, `used`, `replaced`, `expired`, `attempts` or `wrong`. The row is locked, so concurrent guesses can't
pass the limit; after the last attempt even the right code is refused.

### `code-request-prune`: `pruneCodeRequests(database, { before })` → deleted count

### Sessions and the account selector

A browser holds one cookie with an opaque token (only its SHA-256 is stored). On the server, that browser session
points to any number of account sessions, so the selector has no limit and the cookie never grows. Use a
`__Host-` cookie: HttpOnly, Secure, SameSite=Lax, path `/`.

- `signIn(database, { accountId, token?, secondFactor?, accountSessionSeconds = 30 days, browserSessionSeconds = 400 days, now? })`
  → `{ token, browserSessionId, accountSessionId }`. Adds the account to the browser's accounts (or starts a
  browser session). The browser gets a **new token at every sign-in**: set it as the cookie.
- `readBrowserSession(database, { token, idleSeconds = 7 days, now? })` → `{ browserSessionId, accounts }` or
  undefined. `accounts` are `{ accountSessionId, accountId, identifier, name, pictureId, signedInAt, secondFactorAt }`, in sign-in
  order, without ended or idle sessions. It marks them as seen.
- `signOut(database, { token, accountId? })` → `{ signedOut }`: one account, or all and the browser session.
- `revokeAccountSessions(database, { accountId, actorAccountId? })` → count: signed out on every browser.
- `pruneSessions(database, { idleSeconds?, now? })` → `{ accountSessions, browserSessions }`, for a daily job.
- `createSessionToken()`, `hashSessionToken(token)` (`session-token`).

### `email-channel`: `createEmailChannel({ sender, from, design, logos?, now? })` → `ContactChannel`

Sends codes by email through email-web-library's sender, in the shared email layout.

- English, or European Portuguese for any `pt` reader.
- The code is in the body only, never in the subject (lock screens show subjects).
- No link to click: nothing for a phishing email to imitate.

A `ContactChannel` (`contact-channel/type`) is `{ kind, send({ contact, code, purpose, language, expiresAt }) }`:
phone, WhatsApp, Messenger and Instagram channels will have the same shape.

### `contact-kind`: `normalizeContact({ kind, value })`, `CONTACT_KINDS`

`email` in this version; unknown kinds and invalid values throw.

### `audit-event`: `recordAuditEvent(database, { action, accountId?, actorAccountId?, application?, detail?, now? })` → id

Pass the transaction of the change it describes. `detail` holds ids and kinds, never contact values or secrets.

### `database-error`: `databaseError(error)` → `{ code, constraint }` or undefined

## Managing an account

Everything a person can do with their own account. Ask for a fresh code first (step-up) before changing contacts,
two-factor or recovery codes, and before deleting the account.

### `step-up`: `stepUpMethods(server, { accountId })`, `startStepUp(server, { accountId, contactId, address, language })`, `finishStepUp(server, { accountId, ticket, step, token })`, `hasFreshStepUp(database, { accountId, token })`

Every method is as good as another. `stepUpMethods` gives a ticket and the ways to confirm: with required methods,
every one of them (`mode: "all"`); otherwise any one (`"one"`), the person picks; `recoveryCode` when the account
has one. `startStepUp` sends a code to one of the account's emails. `finishStepUp` checks one step (an emailed code, an
authenticator's code or a recovery code, which confirms at once and gives `notify` to tell every contact) and answers
`confirmed`, or `more` with the required ids `left` and a new ticket. Once confirmed, this browser's session of the
account is confirmed for 10 minutes (`STEP_UP_SECONDS`): check `hasFreshStepUp` before every sensitive change.
`method-verification` has the checks both sign-in and step-up use: `verifyAuthenticatorCode`, `useRecoveryCode`,
`hasRecoveryCode`.

### `code-sending`: `sendCode(server, { purpose, contact, channel, accountId?, address, language })`

What every flow above uses to send a code: rate limits per contact, per address group and for everyone, the
channel's daily cap, then `deliver` to call after answering, recorded as `code.sent` or `code.delivery-failed`.

### `account-name-change`: `changeAccountName(database, { accountId, name })`

Reasons: `name-invalid`, `no-account`. The audit log records that it changed, not the names.

### Pictures: `picture-preparation`, `account-picture-change`, `picture-key`, `picture-storage/type`, `memory-picture-storage`

- `preparePicture(bytes)` takes JPEG, PNG, GIF, WebP, AVIF or SVG, up to 5 MB and 4096 pixels, and gives WebP of at
  most 1024 pixels on the longer side. Metadata (a photo's location) is dropped and its rotation applied; GIFs stay
  animated; SVGs are drawn into an image, so nothing in them can run. It refuses (`reason`) `size`, `type`,
  `dimensions`, `suspicious` (far more bytes than the picture needs: something is hidden in it) and `unsafe` (an SVG
  that loads anything from outside itself, or declares entities).
- `setAccountPicture(database, storage, { accountId, bytes })` → `{ changed: true, pictureId }`: the new file is
  stored first, then the old one is deleted. `removeAccountPicture(database, storage, { accountId })`.
- Files live in object storage under `pictureKey(pictureId)` (`account-picture/<id>.webp`). The application gives a
  `PictureStorage` (`put(key, bytes, contentType)`, `remove(key)`); tests use `createMemoryPictureStorage()`.

### Contacts: `contact-addition-flow`

`startContactAddition(server, { accountId, contact, address, language })` adds the contact unverified and sends it a
code (asking again sends a new one); `finishContactAddition(server, { accountId, requestId, code, required? })` verifies
it (with `required`, it is asked for at every sign-in from then on).
Removing one is `removeContact` (the last sign-in contact can't go).

### Signing: `signing-key`, `signed-token`, `code-challenge`

- `currentSigningKey(database, { secret })`: the key that signs ID and logout tokens. It is made when first needed and
  replaced after 90 days. Its private half is stored encrypted. `rotateSigningKey` replaces it at once.
- `publicSigningKeys(database)`: the key set others check our tokens with. A replaced key stays published for a day;
  `pruneSigningKeys` then forgets it.
- `createSignedToken(claims, { privateKey, keyId, type })` and `readSignedToken(token, findKey)`: ES256 and nothing
  else. Reading checks the signature only, so check the claims too.
- `codeChallenge(verifier)` and `verifiesChallenge(verifier, challenge)`: PKCE (S256).

```ts
const key = await currentSigningKey(server.database, { secret: server.secret });
const token = createSignedToken({ iss, sub, aud, exp, iat }, { ...key, type: "JWT" });
```

### One sign-in: `authorization-request`, `authorization-code`, `token-grant`

1. `readAuthorizationRequest(database, fields)` checks a client's request (authorization code with PKCE). Without
   `redirect` in a refusal, the address can't be trusted: send the person nowhere.
2. `issueAuthorizationCode(database, options)` gives the client a code for 60 seconds, once.
3. `exchangeAuthorizationCode(database, options)` and `refreshTokens(database, options)` give a 10-minute access token
   and a refresh token that works once. Prove the client first. Using a code or refresh token again revokes the chain.

```ts
const reading = await readAuthorizationRequest(database, new URL(request.url).searchParams);
if (reading.valid) await issueAuthorizationCode(database, { clientId: reading.request.client.id, ...rest });
```

### Who is asking: `client-authentication`, `access-check`, `account-claim`, `identity-token`

- `authenticateClient(database, { fields, audience })`: which client or agent sent a request. One with a key must sign
  it (`private_key_jwt`); each signature lasts at most 5 minutes and works once.
- `checkAccess(database, { token, application })`: what an access token allows there, worked out at every call. Never
  cache it: a ban or a lost role counts at once.
- `accountClaims(database, { accountId, scope })`: what a client may know about an account.
- `createIdentityToken(database, options)`: the signed proof of who signed in.
- `pruneUsedAssertions(database)` and `pruneAccess(database)` belong in the daily job.

```ts
const access = await checkAccess(database, { token, application: "platform" });
if (!access.active || !access.permissions.includes("platform.job.read")) return forbidden();
```

### Signing out everywhere: `logout-delivery`, `logout-request`

However a session ends, the database itself revokes what it gave applications and marks which ones to tell.

- `deliverLogouts(database, { secret, issuer })` tells them. Call it after answering a sign-out, and from a scheduled
  job for the messages that failed (8 tries each).
- `readLogoutRequest(database, fields)` reads an application's request to sign a person out. It proves nothing, so ask
  the person first.
- `pruneLogoutTargets(database)` belongs in the daily job.

```ts
after(() => deliverLogouts(server.database, { secret: server.secret, issuer }));
```

### What happens next: `authorization-decision`

- `decideAuthorization(request, { accounts, currentId })`: let the person through, or first have them sign in, pick an
  account or agree.
- `authorizationAnswer({ address, state, issuer, code })`: the address that takes the answer back to the application.

```ts
const decision = decideAuthorization(request, { accounts: session.accounts, currentId });
if (decision.step === "sign-in") redirect(signInAddress);
```

### In each application: `application-sign-in`

1. `startApplicationSignIn(configuration, { returnPath })`: send the person to `address`, and keep `pending` in a
   sealed, HttpOnly cookie.
2. `finishApplicationSignIn(configuration, { fields, pending })`: when they come back, the session to keep.
3. `refreshApplication(configuration, session)`: new tokens. Never refresh the same session twice at once.
4. `applicationAccess(configuration, { token })`: what a token allows. Ask at every request, never keep the answer.
5. `readLogoutToken(configuration, token)`: which session the account site says has ended.

```ts
const { address, pending } = startApplicationSignIn(configuration, { returnPath: "/jobs" });
```

### Asking the person: `authorization-screen`

`<AuthorizationScreen mode="consent" … />` says which application asks, where its answer goes and what it may do;
`mode="select-account"` lists the accounts. Its actions answer `{ status: "leave", address }`. For a sign-in that goes
back to an application, give `SignInScreen` `leaves`: its `next` is then never opened early.

### Signing out: `sign-out-screen`

`<SignOutScreen from="Platform" accounts={…} stayHref="/en" signOut={…} />` asks before signing anyone out, when an
application sends a person to the account site for it. After a sign-out, call `deliverLogouts`.

### Agents and programs

Three ways in, all limited to a scope and to what the account may do at that moment:

- **For a person** (`device-authorization`): the program asks for a code, the person types it on the account site and
  allows it. `public-client` declares the client any program may use. Access is renewable only with `offline_access`.
- **Alone** (`agent-account`): an account owned by a person, which signs in with its own key (`private_key_jwt`,
  `client_credentials`). Only the public half is stored. It never may do more than its owner.
- **API keys** (`api-key`): shown once, stored as a hash, at most 90 days. Checked with `checkAccess`, like tokens.

`connected-application` lists what may use an account and takes it back. `runAccountMaintenance` cleans up.

#### Their API document

`openIdDocument({ issuer, name })` is the OpenAPI 3.1 document of the sign-in addresses, written from the schemas in
`open-id-schema` that the answers are tested with. `programGuide({ issuer, client, document })` gives its lines for
`llms.txt`.

#### Their screens

`device-screen` (type a program's code, then allow it or not), and in Security `connected-panel`, `agent-panel` and
`api-key-panel`. `scope-list` says what a program may do, in words. The sections are `connected`, `agents` and `keys`.

### Web addresses: `open-id-endpoint`

Each function takes a request and returns the response, for a site's route handlers:

| Function                                           | Address                                                                           |
| -------------------------------------------------- | --------------------------------------------------------------------------------- |
| `answerDiscovery({ issuer })`                      | `/.well-known/openid-configuration` and `/.well-known/oauth-authorization-server` |
| `answerKeys(server)`                               | `/api/oauth/keys`                                                                 |
| `answerToken(server, request, { issuer })`         | `/api/oauth/token`                                                                |
| `answerUserInformation(server, request)`           | `/api/oauth/user-information`                                                     |
| `answerIntrospection(server, request, { issuer })` | `/api/oauth/introspection` (our own applications, once they prove who they are)   |
| `answerRevocation(server, request, { issuer })`    | `/api/oauth/revocation`                                                           |

Requests are limited per address group (`limits.clientRequestsPerAddress`) and to 16 kB.

```ts
export const POST = async (request: Request) => answerToken(await accountServer(), request, { issuer });
```

### Authenticators: `totp-setup`, `recovery-code-regeneration`, `secret-encryption`

- `startTotpSetup(server, { accountId, issuer, name? })` → `{ status: "started", id, uri, secret }` (or `name` when
  over 50 characters, `no-account`): show `uri` as a QR code and `secret` for typing in. A name is required, given
  here or when confirming. An account can have any number; a new setup
  replaces only an unfinished one. The secret is stored encrypted (AES-256-GCM, key derived from `ACCOUNT_SECRET`).
- `confirmTotpSetup(server, { accountId, id, code, name?, required? })` turns it on with the app's first right code,
  with its name (`reason: "name"` without one) and, with `required`, asked for at every sign-in from the start. Recovery codes
  are then **offered**, never made unasked: `regenerateRecoveryCodes(server, { accountId })` makes 10 to show once
  (only their HMACs are stored; old ones stop working).
- `renameTotp(database, { accountId, id, name })` (1 to 50 characters), `removeTotp(database, { accountId, id })` (the recovery codes go
  with the last authenticator), `totpStatus(database, { accountId })` → `{ authenticators: [{ id, name, required,
createdAt }], recoveryCodesLeft }`.

### Notifications: `notice-kind`, `account-notice`, `notification-inbox`, `notification-preference`

- `notifyAccount(server, { accountId, notice, except? })` puts a notice in the account's inbox (the bell) and sends it
  to every verified contact but `except`, each unless the owner turned that channel off.
- `NOTICE_KINDS`: `new-sign-in`, `contact-added`, `recovery-code-used` (security: one channel always stays on) and
  `inactivity-warning` (always by email).
- `listNotifications(database, { accountId, limit = 20, before? })` → `{ notifications, unread, more }`;
  `markNotificationsRead(database, { accountId, ids? })`; `deleteNotification(database, { accountId, id })`;
  `pruneNotifications(database, { before })`.
- `notificationPreferences(database, { accountId })`, `setNotificationPreference(database, { accountId, kind,
channel: "in-app" | "email", enabled })` → `changed` or `last-channel` / `locked` / `kind`,
  `noticeEnabled(database, { accountId, kind, channel })`.

### Birthday: `account-birthday`

Optional, for a birthday gift: `setBirthday(database, { accountId, birthday: { day, month, year? } | null })`,
`accountBirthday(database, { accountId })`, `checkBirthday(birthday, { now?, minimumAge = MINIMUM_AGE (16) })`: a
day that exists (29 February only in a leap year, when the year is given) and, with a year, an owner at least 16.

### Roles: `role-deletion`

`roleHolders(database, { application, role })` (how many grants deleting it takes away) and `deleteRole(database, {
application, role, actorAccountId })`: every grant goes with it; the default role and ban roles are protected.

### Nightly: `account-maintenance`

`runAccountMaintenance(server, storage, { now? })` prunes expired code requests (and the addresses they hold), rate
limits, challenges, sessions, ended bans, audit events and notifications older than a year (`pruneAuditEvents`),
then runs the inactivity job.

### Devices, activity, export and deletion

- `listAccountSessions(database, { accountId, token })` → devices (`userAgent`, `signedInAt`, `lastSeenAt`,
  `secondFactor`, `current`), most recently seen first; `signIn` stores each browser's User-Agent (`userAgent`).
- `endAccountSession(database, { accountId, accountSessionId })` signs out one device.
- `listAccountActivity(database, { accountId, before?, limit = 50 })` → `{ events, next }`, newest first.
- `exportAccount(database, { accountId })` → everything stored about the account as JSON-ready data, never secrets.
- `deleteAccount(database, storage, { accountId })` deletes the picture file, then the account and everything that
  belongs to it; its identifier is free at once and the audit log keeps `account.deleted` under the bare id.

Tests: `createTestPerson(database, identifier)` (`test-person`).

## Roles and permissions

Every application declares its permissions and roles in code, and the account system answers what an account may
do there.

- `syncApplication(database, { key, name, permissions, roles })` (`application-sync`): run at every deploy. Each
  permission starts with the application's key (`platform.job.read`); a role lists permissions, and may be the
  application's `default` (every account holds it, with no grant) or `exclusive` (while granted, only its
  permissions count: a ban). Undeclared permissions and roles go, except a role still granted. Refusals:
  `foreign-permission`, `unknown-permission`, `defaults` (more than one).
- An application that signs people in also declares a `client`: `redirectAddresses`, `afterLogoutAddresses`,
  `backChannelLogoutAddress` and `publicKey`. Addresses match exactly and use https (or this device, for
  development). A client no longer declared goes, with everything it was allowed.
- `grantRole(database, { accountId, application, role, resource?, startsAt?, endsAt?, source?, grantedBy?, reason? })`
  (`role-grant`) → `{ granted: true, grantId }` or a reason (`no-role`, `no-account`, `not-allowed`, `escalation`).
  Given by someone, it needs their `account.role.assign` (`ROLE_ASSIGN_PERMISSION`, in the `account` application)
  and every permission of the role: nobody hands out more than they hold. `revokeGrant(database, { grantId,
revokedBy? })` ends it now (history kept); `listGrants(database, { accountId })` lists them with `active`.
- `accountPermissions(database, { accountId, application, resource?, scope? })` (`account-permission`) → the set of
  permissions now: the default role plus active grants (an active exclusive one wins), limited to `scope`, and for an
  agent to what its owner may do right now. Built on `effectivePermissions`.

The account system's own application is `ACCOUNT_APPLICATION` (`account-application`): permissions to see the
administration, read and give roles, ban and decide appeals; roles `administrator`, `moderator` and the ban.
`setUpAccountSystem(database, { administrators })` (`account-setup`) syncs it and makes the identifiers listed
(`ACCOUNT_ADMINISTRATORS`) administrators when they aren't: run it at start and after sign-ins.

In the database (migration `0005-role`): `permission`, `role`, `role_permission`, `role_grant`. A role still
granted can't be deleted (`RESTRICT`); a grant outlives the account that gave it (`granted_by` becomes null).

## Rules, bans and appeals

- `syncRules(database, { application, rules })` (`rule-sync`): public rules, the application's own or global
  (`application: null`), each with its words per language and its penalty schedule (seconds or `"permanent"` for the
  1st, 2nd… offense; the last repeats). A changed rule gets a new version; bans keep the version they cited.
  `listRules(database, { application })` gives the newest versions, for the public rules page.
- `banAccount(database, { accountId, application, rules, statement, evidence?, by? })` (`account-ban`): the length
  comes from the rules (this offense for each, per account, rule and application; the longest wins), so equal
  offenses get equal penalties. The ban is the application's exclusive role, granted until then or for good. `by`
  needs `account.ban.create` (`BAN_PERMISSION`). Refusals: `not-allowed`, `no-rule`, `no-ban-role`.
- `appealBan(database, { banId, accountId, text })`: one appeal per ban, by the banned account.
  `decideAppeal(database, { appealId, by, decision, reasons, endsAt? })`: `upheld`, `shortened` (to `endsAt`) or
  `lifted`, once, by someone with `account.appeal.decide` (`APPEAL_PERMISSION`). `listBans(database, { accountId })`.
- The banned-contact ledger (`banned-contact`): deleting a banned account (`deleteAccount` now takes
  `ledgerPepper`, `deriveSecret(ACCOUNT_SECRET, "banned-contact")`) keeps each verified contact's HMAC (emails
  without `+tags`) until the ban ends. `finishSignUp` and `startContactAddition` refuse such a contact
  (`contact-banned`); `contactBanned(database, { contact, pepper, application })` asks directly;
  `pruneBannedContacts(database)` forgets ended ones (a daily job).

In the database (migration `0006-rule-ban`): `rule`, `ban`, `ban_rule` (a cited rule version can't be deleted),
`appeal` (one per ban), `banned_contact` (no link to any account).

## License

Sharadox Open Source License 0.1.0 (see `LICENSE.md`).

## Screens (React, for every company's account site)

The account site's whole interface, generic: a company brings only its look (`AccountTheme`), its name and its server
actions. Every screen follows the same rules: pages open at once with skeletons where data loads, every action shows a
loader and then a notification, a change shows at once (a switch flips, a saved value appears, marked as saving) and
goes back if it fails, data is read-only until Edit (then Save and Cancel), anything copyable has a copy button,
one-time codes go in a pop-up of 6 boxes in the middle of the screen with a countdown to their expiry, titles are in
Title Case, and every scroll area has the same thin scrollbar. English and
European Portuguese (`ACCOUNT_WORDS`, `say`, `explainRefusal`).

- **Look:** `AccountTheme({ theme })` sets `--account-*` custom properties (background, surface, surfaceRaised, text,
  textSoft, line, accent, accentText, danger, success, radius, smallRadius, font, fontDisplay, barHeight, shadow, and
  for fields fieldBackground, fieldBorder, fieldHeight, fieldFocus, labelSize, labelSpacing, labelCase), so a company's
  account forms can look like its own.
- **Frame:** `ToastProvider` (from the interface library: notifications under the bar), `AccountActions({ locale,
company, stepUp: { methods, send, finish } })` and `useAccountAction()` → `{ run, submit, pending }` (loader,
  notification; when a change needs confirming, the "Confirm It's You" pop-up lists every way (`MethodList`), each
  sending or asking for its code, then the action again). Actions answer `AccountAnswer`: `done`, `step-up` or `refused` with a reason.
- **Layout:** each area is one page (`/<locale>/<area>`, the overview `/<locale>`) with its sections one under
  another: `accountAreas({ locale, administrator })`, `accountSectionPath(locale, area, section?)`
  (`/<locale>/<area>#<section>`; the privacy area is `/<locale>/data`, leaving `/privacy` to the policy),
  `accountAreaOfPath(path)`, `isAccountSection(area, section)` (for old
  `/<area>/<section>` addresses). `AccountShell({ locale, areas })`, put in a layout so it stays between areas: the
  areas across the top, the area's heading, and a sticky side menu that glides to each (through
  `@sharadox/scroll-web-library`'s `glideTo`, even mid-glide) `AccountSection({ id, title,
description?, hideTitle? })` and marks the one being read as the page scrolls.
- **Bar:** `AccountMenu` (picture → menu: role chips, settings, administration, switch account page with Back, add
  another, sign out, sign out of all; an address ending in `CHOOSE_ACCOUNT`, `#choose-account`, opens it on the
  accounts, to pick one), `NotificationBell`, `AccountAvatar`.
- **Sign-in:** `SignInScreen({ locale, company, actions, next, rulesHref, framed?, className? })` (email or identifier,
  the methods side by side (`MethodList`), every required one at once, a recovery code past all, sign-up with name and
  identifier, then straight on to `next`; `framed={false}` when the site puts it in its own
  card).
- **Panels**, one card per thing, each drawn at once with skeletons only where its data is awaited (leave the data
  out while it loads): `OverviewPanel` (greeting by the visitor's time: `TimeGreeting`), `PicturePanel`,
  `NamePanel`, `IdentifierPanel`, `BirthdayPanel` (the interface's `Select`s), `EmailMethods`,
  `AuthenticatorMethods`, `RecoveryCodes`, `DevicePanel`, `ActivityPanel`, `InboxPanel`, `PreferencePanel`,
  `DownloadPanel`, `BanPanel`, `DeletionPanel`, and for administrators `AccountAdministration`, `RoleAdministration`,
  `BanAdministration`, `AppealAdministration`, `RuleAdministration`. A list still on its way shows its card with
  `PendingRows` in place of its rows: the same list and row classes, a value skeleton where each value will be, said
  once to be loading, and nothing to press until the data is there (`DeletionPanel` without `identifier` and
  `AccountAdministration` without `roles`, `rules`, `banApplications` show at once, their button waiting).
- **Pieces:** the generic ones come from `@sharadox/interface-web-library` (`Button`, `Card`, `TextField`, `Tip`,
  `CopyButton`, `Skeleton`, `Dialog`, `CodeBoxes`, `Switch`, `PendingMark`, `ToastProvider`/`useToast`), dressed by
  `AccountTheme` too. The account's own: `CodeDialog` (`lifetimeSeconds`: a countdown, then Send a new code or Cancel;
  `CODE_LIFETIME_SECONDS`), `EditablePanel` (`preview`: the new value shown at once; `fields(saved)` edits again from what was saved; `note`;
  `ready`), `PendingRows` (`{ locale, rows, values, icon?, ordered?, className?, rowClassName? }`), `authenticatorLabel`.
- **Emails:** every code, whatever it is for, comes in one email: "Account · Authentication Code" ("Conta · Código de
  Autenticação").
