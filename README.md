# @sharadox/account-web-library

Passwordless Accounts, Authentication and Authorization for web applications, built on open standards with no
authentication framework, in Postgres (Kysely):

- **Accounts:** a Name, one Identifier (`luis-pires`, unique without regard to case) and Contacts (Emails).
- **Authentication:** Authentication Codes sent to Emails, and Authenticator Applications (TOTP). Every
  Authentication Method is as good as another: with Required ones, each of them is asked for; with none, any one.
- **Accesses:** what a signed-in browser, a key or an Application holds; one token each, stored only as a hash, valid
  in exactly one Application. A Sign In's Access never expires unless the person asks for 30 days.
- **Authorization:** Applications define Actions (nouns, each done in some of four ways: `create`, `read`, `write`,
  `delete`, each way requiring a recent Authentication or not) and Roles (the Index Role is every account's); a Role
  links to ways as a Permission or a Prohibition. An Access may do a way when one of its account's Roles permits it
  and none prohibits it (a Prohibition always wins).
- **Punishments:** Applications define Punishments, each giving Roles while issued (`ban` gives the `ban` Role, which
  prohibits nearly everything), and publish Rules carrying them for a duration or permanently; issued Punishments
  have up to two Punishment Reviews.
- **Audit:** every row records when it was made and last changed, and by which Application Account (`asActor`).
- **Sign In with an Application:** OAuth 2.0 authorization codes with PKCE, a token endpoint and introspection.
- **Avatars** in any S3 bucket (or memory, for tests), every upload checked in code; Communications (in each Application and to each Email); Application Accounts.
- **Inactivity:** an account with no activity for 2 years is deleted, after warnings 6, 3 and 1 months before.
- **Languages:** each Application declares the languages it speaks; each account keeps one (set at Create Account,
  changeable on the Account page), and every Email to it uses that language. English is the default everywhere.

The database stores no display text: things are named by identifiers, unique without regard to case; the words come
from the library (`ACCOUNT_WORDS`, `accountIdentifierWords`) and the Application (`IdentifierWords`). Every type value is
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
import { readFieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring";

const keyring = readFieldKeyring(); // FIELD_ENCRYPTION_KEYS and FIELD_INDEX_KEY, server only

const server: AccountServer = {
  database, // Kysely<AccountServerDatabase>, already migrated by the deploy (migrateAccountSystem)
  // `from` is the application's own sender, for example communications@web.<domain>; nothing is hardcoded
  emailChannel: createEmailChannel({ sender, from, design, siteAddress: "https://account.example.com", logos }),
  fileStorage: amazonS3FileStorageFromEnvironment(),
  secret: process.env.ACCOUNT_SECRET!, // 32 characters or more; every key is derived from it
  keyring, // the personal columns are encrypted with it (see Field encryption)
  // languages: the ones it speaks besides English (BCP 47), which accounts may choose
  application: { identifier: "luis-pires-decor", branch: fileStorageBranch(), languages: ["pt"] },
  limits: {}, // any of DEFAULT_ACCOUNT_LIMITS
};

await migrateAccountSystem(database, { keyring }); // at deploy, in the build, before the new code serves anyone
await prepareAccountSystem(server, { owner, rules, previewAccounts }); // when the server starts
```

- `/account-system-migrate`: `migrateAccountSystem(database, { keyring })` → the migrations it applied, each `<library>/<name>`
  (`account/0016-account-schema`): the protection migrations, then the account ones, each library in one
  transaction behind an advisory lock, on one connection that looks first where the migration records are now
  (`findAccountSystemSchema`), and is left looking in `account` (where it looked before, when a migration fails). A
  deploy step: run it from the build (with the database's direct, unpooled address), so a failed migration fails the
  deploy and the server never migrates.
- `/account-system-migration-check`: `checkAccountSystemMigrations(database)` → `{ pending, unknown }`, reading only
  (no lock, no table made), from wherever the records are whatever the session's search path: what this code would
  apply, and what the database applied that this code doesn't know (a newer branch's). For deployments that must not migrate a shared database (feature previews).

- `/account-prepare`: `prepareAccountSystem(server, { owner: { name, identifier, email } | null, rules: {
identifier, punishments }[], previewAccounts?, subApplications? })` → `{ ownerAccountId, applicationId }` or null (no owner yet). It
  never migrates (the deploy runs `migrateAccountSystem` first; on tables behind the code it fails); it makes the owner's account, the site's Application
  (`setUpAccountApplication`) and its public Rules (one left out is deleted), the test accounts for previews only
  on development branches (on `index`, production, only the owner exists; each made with the Index Roles), and the
  sub-Applications it hosts the sign-in of (`setUpSubApplication`, each `SubApplicationSetUp`), so a test data reset's
  seed brings their Roles and test accounts back too. Running it again changes nothing.
- `/prepared-account`: `findOrCreatePreparedAccount(database, { account: { name, identifier, email }, what,
applicationIdentifier? })` → the account's id, made when missing (with the Index Roles of `applicationIdentifier` and
  its sub-Applications); throws naming `what` when it can't be made. For setting Applications up, never for sign-ups.

### Sub-Applications: one sign-in for every application of a domain

A domain's applications (the account site `account.<domain>`, an application `application.<domain>` (a platform), a shop…) are each an
Application; every one but the account site's is a **sub-Application** of it (table `sub_application`, migration
`0017-sub-application`: one parent each, one level deep, going with either Application).

- **Sign-in:** a person's sign-in Access (`human`) of the parent works for a sub-Application's Actions (`may`), so one
  sign-in on the account site works on every application of the domain. An artificial-intelligence or Application
  Access works only in its own Application: an agent gets an Access in the sub-Application itself.
- **Roles:** what a person may do in a sub-Application is decided by their Roles there. Every account has its Index
  Role (`setUpSubApplication` gives it to every account; a sign-up on the parent gives the parent's and its
  sub-Applications', `createAccount`). The parent's Ban Punishment gives the sub-Application's Ban Role too (a
  Punishment may give Roles of its Application and of its sub-Applications), so a banned account can't use it.
- **One bell:** an Application's bell lists and counts the Communications of its parent and of every sub-Application of
  either, each with its `applicationIdentifier`, worded as `"<application identifier>.<identifier>"` first.
- **Data download:** `exportAccount`'s `contributions` bring what a sub-Application keeps about the account.
- `/sub-application-set-up`: `setUpSubApplication(server, { identifier, parentIdentifier, rolePrefix, actions, roles,
languages?, communications?, previewAccounts?, closed?, banExceptions?, returnAddresses? })` → `{ applicationId }`, idempotent: the Application (owned by the parent's owner) made a
  sub-Application of its parent; its Actions (`AccountAction[]`, as `ACCOUNT_ACTIONS`); each declared Role (`{ identifier,
actions: { <action>: Way[] } }`, `<rolePrefix>-index` its Index Role; every identifier unique across all Applications)
  permitting exactly the declared ways it lists; the Ban Role (`<rolePrefix>-ban`) prohibiting every declared way, given by the parent's Ban Punishment; the Index Role given to every account; its
  languages; and, off `index`, the preview accounts (`{ name, identifier, email, roles }`, made when missing) with
  their Roles. Set up again unchanged, it only reads what is there (a few statements, however many Actions and
  Roles it declares) and writes only what differs. Its `communications` (each `declareCommunication`'s, see
  Communications from products below) are made when missing, on every type, and declared by it alone
  (`declared_communication`, migration `0021-declared-communication`); one it no longer declares can't be sent (its
  Communication stays, with the accounts' settings and bell entries); one another Application declares, one of the
  account system's own (`SYSTEM_COMMUNICATIONS`) or one declared twice is refused. What it doesn't declare stays (Roles and Actions defined in Account Settings). It writes nothing and
  throws on a wrong declaration (a Role permitting an undeclared way, the Role `<rolePrefix>-ban` or `<rolePrefix>-entry`, a preview account
  given an undeclared Role, a Role identifier another Application has), a parent not set up, an Application of another owner or another parent. Types
  `SubApplicationSetUp`, `SubApplicationRole`, `SubApplicationPreviewAccount`.
- `closed?: boolean` (false by default): see Closed Applications below.
- `returnAddresses?: string[]` (none by default): its return addresses for Sign In with…, exact addresses and branch
  patterns (`https://*.development.<host>/<path>`, honored only off production), each checked as
  `addApplicationAddress` checks it (`isApplicationAddress`; one that isn't one throws, writing nothing); each
  missing one is added, none is ever removed.
- `banExceptions?: { action, way }[]` (none by default): the ways the Ban Role leaves alone, so a banned account keeps
  them through its other Roles (reading and downloading its own data); each a declared way of a declared Action, or the
  set-up throws, writing nothing. Taken away, the Ban Role prohibits that way again.
- `/verified-email-read`: `readVerifiedEmails(database, keyring, accountId)` → the account's Emails, each proven by a code,
  lowercase, opened with the field keyring, in alphabetical order (`[]` for an unknown account): for linking what another system knows by Email (a platform's
  clients) to the account.

- `TestDataResetCard({ locale, href, dependentHrefs?, signInHref })` (`/test-data-reset-card`): Reset Test Data for
  testers on a development deployment (the site shows it there alone): asks first, then POSTs to the site's reset route
  with a loader and goes to sign in. `dependentHrefs`, the reset routes of the sites built on these accounts on the same
  branch (the platform's), are each posted to from the browser before the site's route and again after it (`credentials:
"include"`, a simple request, so Vercel's login cookie passes; each answers this origin with CORS), as `sharadox
test-data-reset` does; the first refusal stops it, as `dependent-site` when one of them refused or couldn't be reached.
- `/account-system-reset`: `resetAccountSystem(server)` → `{ reset: true, files, objects }` or `{ reset: false, reason:
"branch-protected" | "file-storage" }`. For testers on a development database, to start again from the seed: every
  file's object first (confirmed gone) and any object left under the server's branch prefix, then, in one
  transaction, every row of the schema `account` but `KEPT_TABLES` (the migrations' records and defaults, and the
  spending caps' counts). Never on `index`; the site checks its database is the development one, then runs
  `prepareAccountSystem` (and its test accounts' states) again.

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
  the inactivity warning links to its `COMMUNICATION_DISABLE_PATH` route, and carries the same link as RFC 8058's
  one-click unsubscribe (`List-Unsubscribe`, `List-Unsubscribe-Post: List-Unsubscribe=One-Click`), so the route's POST
  must accept the ticket from the query.

### Closed Applications: not open yet

Owner's decision, 2026-12-27: an Application declared `closed` (`setUpSubApplication(server, { …, closed: true })`,
passed through `prepareAccountSystem`'s `subApplications`) is not open to everyone yet, on every branch. Migration
`0022-application-closed` adds `application_closed` (a presence table: a row means closed) and `role_entry` (a type of
Role, one per Application, as `role_index`).

- **Who gets in:** only the accounts its entry Role, `<rolePrefix>-entry`, holds: the Application's owner
  (`application.owner_account_id`) on every branch and, off `index`, its preview accounts (the test accounts), both
  given the Role by every set-up. Accounts made later (sign-up) never get it by themselves.
- **Letting others in:** the owner gives them the Role `<rolePrefix>-entry` through Roles (`role/member/add`,
  `addAccountRole`); taking it away (`removeAccountRole`) shuts them out again. The entry Role itself can't be deleted (`deleteRole` refuses `entry`), so the owner is never shut out. A Punishment giving it in force lets in
  too. `<rolePrefix>-entry` is reserved, like `<rolePrefix>-ban`: a declared Role named either is refused.
- **Everyone else:** `may`/`mayEach` answer `closed` (with nothing more) for every Action of the Application, whatever
  the Access (a person's sign-in, an artificial-intelligence or an Application Access); every route answers 403
  (`ROUTE_STATUS.closed`), `listWayAnswers` gives `closed` too (the controls disable themselves) and Create Access refuses
  with `closed` (`findGrantableApplication`), so no key exists for an account a closed Application refuses. The page
  shows "Not Open Yet" (`readApplicationEntry` → `closed`, then `ApplicationClosedPage`, or the `ApplicationClosed` card inside a page).
- **Opening it:** declared `closed: false` (or left out) again, the `application_closed` row goes; the entry Role and its
  members stay, for the next closing. The account site's own Application (`setUpAccountApplication`) is never closed. A
  test data reset empties both tables; the seed (`prepareAccountSystem`) brings them back.
- `/application-entry-read`: `readApplicationEntry(database, { access, applicationIdentifier, now? })` → `"open"` |
  `"closed"` (`open` when the Application isn't closed, or the account holds its entry Role; an Application that isn't
  there yet is closed to everyone: a gate never opens by being missing); `readAccountApplicationEntry(database, { accountId, applicationId, now? })`, the same by ids.
  Type `ApplicationEntry`.
- `/application-closed`: `ApplicationClosed({ locale, accountSettingsHref, signOut? })`, the "Not Open Yet" card
  (words `ACCOUNT_WORDS.applicationClosed`: `title`, `description`, `accountSettings`, `signOut`) with Account Settings
  (a link to the account site's `/<locale>` on the same branch) and Sign Out (the site's server action, when given).
- `/application-ban-read`: `readApplicationBan(database, { access, applicationIdentifier, rolePrefix, now? })` → whether
  the account holds the Application's Ban Role `<rolePrefix>-ban` (by hand, or by an issued Punishment in force, the
  parent's Ban included); an Application that isn't there bans no one (its entry is closed anyway).
- `/application-banned`: `ApplicationBanned({ locale, punishmentsHref, signOut? })`, the banned page's card (words
  `ACCOUNT_WORDS.applicationBanned`: `title`, `description`, `punishments`, `signOut`): the account is banned, so the
  application is closed to it; its Punishments area (a link to the account site's `/<locale>/punishments` on the same
  branch) says why and lets it appeal or download its data; Sign Out when the site gives its server action. Both cards
  draw their buttons with `/application-notice-action`'s `ApplicationNoticeAction({ href, label, signOut?,
signOutLabel })`, whose Sign Out is `/application-sign-out-button`'s `ApplicationSignOutButton({ label })`.
- `/application-closed-page` and `/application-banned-page`: `ApplicationClosedPage` and `ApplicationBannedPage`, the
  same properties as their cards, for a page the application draws instead of its own (a gate's rewrite to its home):
  the notice's title as the page's main heading (`h1`) with its description under it, then a card "What You Can Do"
  (words `ACCOUNT_WORDS.applicationNotice.actionTitle` and each notice's `actionDescription`) holding the buttons, in a
  centered column under the site's fixed bar (`--account-bar-height`, 64px unless set), as wide as the sign-in
  screen. The cards stay for a notice inside a page of the site's own. Both pages are `/application-notice-page`'s
  `ApplicationNoticePage({ title, description, children? })`, the layout alone.
- `/application-gate`: a whole site closed to anyone its account system doesn't let in (owner's decision, 2026-12-28:
  Sharadox Calendar and Credentials, Luis Pires Decor's Application), for the site's proxy, before anything is drawn,
  on any domain with that domain's own cookies and account site. `answerApplicationGate(request, options)` → a
  `Response` to send, or `{ rewrite }` for a request that goes on (`null`: as it is; else the path to draw instead).
  Options (`ApplicationGateOptions`): `readAccess(request)` (who asks: the session cookie, a Bearer token; null when
  nobody), `readEntry(access)` → `{ allowed: true }` or `{ allowed: false, reason }` (`closed` while not let in, any
  other reason for a Ban and the like), `signInAddress(locale, back)` (the account site's sign-in on the same branch,
  coming back to `back`, the path and query), `locales` (`isLocale`, `defaultLocale`), `applicationPath(path)` (the
  application's own areas, which draw Not Open Yet or a banned notice themselves), `applicationHome` (`/home`),
  `publicPaths?` and `ownCheckPaths?` (exact, or folders ending in `/`). In order:
  - public (`APPLICATION_PUBLIC_PATHS`: `/.well-known/security.txt`, `/robots.txt`, `/favicon.ico`, `/icon.svg`,
    `/apple-icon.png`, `/_next/`; plus `publicPaths`) and `ownCheckPaths` (routes checking a secret of their own: a
    cron, a webhook's signature, test routes) go on, whoever asks, without reading anything;
  - signed out: the API (`/api`, `/api/…`) answers 401 `{ "refused": "access" }`, the router's own reads
    (`Sec-Fetch-Dest` other than `document`) 204, anything else 307 to the sign-in, in the path's language, else the
    default one;
  - let in: everything goes on;
  - not let in yet: the API answers 403 `{ "refused": "closed" }`; refused for another reason, the API goes on (its
    routes answer each way: a Ban keeps reading its data);
  - not let in or banned: the application's areas go on, any other page is drawn as `/<locale><applicationHome>`,
    any other file (llms.txt, openapi.json, the sitemap, the share cards) answers 403 `{ "refused": <reason> }`.
    Every refusal is `no-store`. `isApplicationPublicPath(path, publicPaths?)` is the public test alone.

```ts
// src/proxy.ts: the response is sent, or the request goes on (drawn as `rewrite` when given).
const answer = await answerApplicationGate(request, {
  readAccess: (request) => readSessionAccessOf(request),
  readEntry: async (access) =>
    (await readApplicationEntry(database, { access, applicationIdentifier })) === "open"
      ? { allowed: true }
      : { allowed: false, reason: "closed" },
  signInAddress: (locale, back) => `${account}/${locale}/authentication?return=${encodeURIComponent(site + back)}`,
  locales: LOCALES,
  applicationPath: (path) => /^\/[^/]+\/(?:home|job)(?:\/.*)?$/.test(path),
  applicationHome: "/home",
  ownCheckPaths: ["/api/maintenance"],
});
if (answer instanceof Response) return answer;
return answer.rewrite ? NextResponse.rewrite(new URL(answer.rewrite, request.url)) : NextResponse.next();
```

```tsx
const entry = await readApplicationEntry(database, {
  access,
  applicationIdentifier: "sharadox-calendar-web-application",
});
if (entry === "closed")
  return <ApplicationClosedPage locale={locale} accountSettingsHref={`${accountSite}/${locale}`} signOut={signOut} />;
```

## Storage

`migrateAccount(database, { keyring })` (inside `migrateAccountSystem`) runs `accountMigrations` (forward only, checksummed, table `account_migration`; their type tables and checks are built with database-web-library's schema helpers, `createTypeTable` and `createTypeCheck`, which, like `auditMigration` and `typeCountMigration`, write the account system's own SQL word for word for the schema `account`):
`0001-account-model` to `0007-role-and-way` (each with a carry test). Every id is a UUIDv7; foreign keys
cascade unless they protect something. Tables: `account`, `identifier`, `account_identifier`, `contact`, `email`,
`account_contact`, `authentication_method`, `required_authentication_method` (a row: Required),
`contact_authentication_method`, `device_authentication_method`, `authenticator_application`, `authentication_code`,
`access` (with its one `application_id`), exactly one of `access_human`, `access_artificial_intelligence` and
`access_application` (its type, checked at commit, switchable), `access_expiry` (a row: when it expires), `access_authentication` (a row:
its last Authentication), `access_action_<way>` (its specific Authorizations), `application`, `application_address`,
`application_secret`, `language` (rows by BCP 47 identifier in lowercase, `en` and `pt` to start with; English can't go), `application_language` (the languages an Application speaks, each once), `action`, `action_<way>` (the ways it is done: `create`, `read`,
`write`, `delete`; at least one, checked at commit), `authentication_required_action_<way>` (a row: that way requires
an Authentication), `role`, `role_action_<way>` with exactly one of `role_action_<way>_permission` and
`role_action_<way>_prohibition` (checked at commit), `account_role` (given by hand), `punishment`, `punishment_role`,
`rule`, `rule_punishment`, `rule_punishment_duration` (a row: how long; none: permanent), `issued_punishment`,
`issued_punishment_end` (a row: when it ends; none: permanent), `issued_punishment_identifier`,
`issued_punishment_contact`, `punishment_review`, `punishment_review_decision` with exactly one outcome table
(`punishment_review_decision_upheld`),
`authorization_code`, `application_account` (an account in each Application it uses: made by its first Role, Access or code of Sign In
with…; deleting it takes them, and its bell and switches there, with it), `communication` (`authentication-code`,
`contact-added`, `inactivity-warning`, `punishment-issued`, `punishment-review-decided`, `punishment-lifted`), at least one of
`communication_application` (the bell) and `communication_contact` (Emails) per Communication (every Communication on
both, Authentication Codes only to Contacts), `application_communication` (the bell, per Application Account),
`application_communication_read`, `application_communication_disabled`, `contact_communication_disabled`,
`required_communication` (`authentication-code` only), exactly one `account_language` per account (English from its
creation until it chooses another, checked at commit), `account_activity`, `inactivity_warning_six_months`, `inactivity_warning_three_months`,
`inactivity_warning_one_month` (each warning once), `branch`, `file` with exactly one type (`file_png`, `file_jpeg`,
`file_gif`, `file_webp`, `file_avif`, `file_svg`) and exactly one use (`file_account_avatar`), `account_avatar`.
Migration `0013-type-table` made every fixed classification a table per value, carrying every row over; `0015-language-record`
made languages records again (rows of `language`, linked by `account_language` and `application_language`), carrying
0013's rows over, so any language is one more row, never a migration.

Things are named by an `identifier` column, never by display text: unique without regard to case in their scope
(`lower(identifier)` unique indexes; code compares with `identifierIs` and upserts with `identifierConflict` from
`/identifier-match`). The library's own identifiers are kebab-case (`/system-identifier-check` `isSystemIdentifier`);
the ones an account defines for its Applications (Applications, Actions, Roles, Punishments, Rules) take any form, 1
to 100 characters without spaces at either end (`/defined-identifier-check` `isDefinedIdentifier`). No null means a
fact: an optional fact is a table of its own. Each value of a type is a table of its own (never a table of type
identifiers and a type id column), checked at commit by `type_count_check` (`exactly-one`, `at-least-one`,
`at-most-one`). Communications and branches are rows of identifiers (`/identifier-row`
`identifierRowId(database, table, identifier)` adds one the first time it is used; `findIdentifierRowId` only looks);
the only nullable columns are the audit columns `created_by`, `last_updated_at` and `last_updated_by`. Files:
`/file-type` `FILE_TYPES`, `FILE_USES`, `ACCOUNT_FILE_AREA`. Inactivity: `/inactivity-warning-stage` `INACTIVITY_WARNING_STAGES`. Languages
are BCP 47 rows of `language` (`/language` `DEFAULT_LANGUAGE` `"en"`, `languageIdentifier` (the stored form, `pt-PT` →
`pt-pt`), `canonicalLanguage`, `isLanguageIdentifier`, `languageFallbacks` (`pt-PT` → `pt` → `en`), `resolveLanguage(languages,
requested)`, `formattingLocale` (`pt` → `pt-PT`, `en` → `en-US`, where a region can't be avoided)). Every table, function
and migration table (the protection library's too) lives in the account system's own Postgres schema, `account`
(`/account-system-schema` `ACCOUNT_SCHEMA`): a domain's applications share one database, each in its own schema
(`index` the main site's), so give the site's connections `createDatabase({ ...readDatabaseConfiguration(), schema:
ACCOUNT_SCHEMA })` (database-web-library 0.5). Migration `0005-index-schema` moved everything out of `public` into
`index`; `0016-account-schema` moves the account system's tables (with their indexes, constraints, triggers and rows)
and functions on to `account` (anything else in `index` stays), pins the functions' search path to `account`, grants
`backup_reader` (when there is one) `account`, and, once `index` is left empty, drops it and starts new sessions in
`account`. `findAccountSystemSchema(database)` says where the migration records are now (`account`, `index` before
0016, `public` in a new database).

Every table (the migration and protection libraries' own too, since `0008-audit-everywhere`) has `created_at` (default now), `created_by`,
`last_updated_at` and `last_updated_by`, kept by its `audit` trigger: the "by" columns are the Application Account in the
transaction-local setting `account.actor` (`index.actor` before 0016), null for a system job and set null when that Application Account goes; an
update that changes nothing else is no change (the names are past tense since `0010-audit-column-rename`). `last_updated_at` and `last_updated_by` stay empty until
the row's first update, whatever an insert says; every update sets them, and never changes `created_at` or `created_by`. A time that must follow a row's creation does: an
`issued_punishment_end` ends after its issued Punishment's `created_at`, an `access_expiry` after its Access's. `/actor`: `asActor(database, { accountId, applicationId }, (database,
applicationAccountId) => work)` runs `work` in a transaction acting as the account's Application Account there (throws
when it has none); `readActor(database)`. Server code acting for a person runs inside it. It sets the actor of every
schema whose rows name Application Accounts too (any `<schema>` audited with database-web-library's
`auditMigration({ schema, actorTable: "account.application_account" })`, whose trigger reads `<schema>.actor`), in the
same statement: code writing in `account` and a platform's schema in one transaction never sets an actor by hand.

The database itself keeps the rules: every account has exactly one Identifier and at least one Email Authentication
Method (deferred checks, so a transaction can swap them); removing a Contact or a Device removes its Authentication
Method; links stay within one account and one Application (an Access is authorized only for its own Application's
Actions; a Role, a Punishment and a Rule link only their own Application's); an issued Punishment keeps its Identifier
and Contacts from being deleted; an issued Punishment has at most two reviews; a file row can't go before its object (deleted first and confirmed),
and a file's branch, area, thing and type can't go before the file; a required Communication can't be turned off
(making one required turns it back on for everyone). Types:
`AccountDatabase`, `AccountServerDatabase` at `/account-database/type`.

### Field encryption (Encrypted on Our Servers)

Since `0020-field-encryption`, the four personal columns are stored encrypted at rest with
[`@sharadox/field-encryption-web-library`](https://github.com/Sharadox/field-encryption-web-library) (AES-256-GCM
under the server's versioned master keys, a data key per column): `account.name` (`name_ciphertext`),
`identifier.value` (`value_ciphertext`, and `value_index`, a unique lowercase blind index), `email.address`
(`address_ciphertext`, and `address_index`, a unique lowercase blind index) and `punishment_review.statement`
(`statement_ciphertext`). The database, its backups and dumps hold only ciphertext; the server opens a value to show
it or, for an Email, only to send to it.

- **The keys**: `AccountServer.keyring`, a `FieldKeyring` from field-encryption-web-library's `readFieldKeyring()`,
  which reads two server-only variables: `FIELD_ENCRYPTION_KEYS` (a JSON list of `{ "identifier": "…", "key": "…" }`,
  the current key first) and `FIELD_INDEX_KEY` (the blind-index key), each 32 random bytes as base64url. One pair per
  project and environment (production and development never share keys), recorded in the credentials manager before
  they are set. Losing a key loses its values.
- **The migration**: `migrateAccountSystem(database, { keyring })` and `migrateAccount(database, { keyring })` take
  the keyring and give it to `0020-field-encryption`, a code migration (database-web-library's `CodeMigration`,
  checksum `code:1`) that runs `/account-field-encrypt` `encryptAccountFields(transaction, { keyring, dryRun? })` in
  the migration's transaction: each column encrypted in batches, every value opened again and compared, the unique
  blind indexes added (`identifier_value_index_unique`, `email_address_index_unique`), then the plain columns
  dropped (with their checks and indexes). Any failure rolls back everything, the migration's record included.
  Without a keyring both refuse at once, before touching anything. `encryptAccountFields` with `dryRun: true` runs it
  all and rolls back, reporting counts only (`AccountFieldEncryptReport`).
- **The way back**: `/account-field-decrypt` `decryptAccountFields(transaction, { keyring, dryRun? })` opens the four
  columns back into plain ones and puts back their checks and indexes exactly as they were; tested (encrypt, decrypt,
  compare) but never shipped as a migration unless field encryption has to be undone (then as the next forward one).
- **Reading and writing** go through one module per column, each with its column name and the rule the database
  checked before (now checked by the writing code, which throws a message naming the column, never the value):
  `/account-name-field` (`ACCOUNT_NAME_COLUMN`, `encryptAccountName`, `decryptAccountName`; 1–50 characters, trimmed,
  no control characters), `/identifier-value-field` (`IDENTIFIER_VALUE_COLUMN`, `encryptIdentifierValue` →
  `{ value_ciphertext, value_index }`, `identifierValueIndex`, `decryptIdentifierValue`; `checkIdentifier`'s rule),
  `/email-address-field` (`EMAIL_ADDRESS_COLUMN`, `encryptEmailAddress` → `{ address_ciphertext, address_index }`,
  `emailAddressIndex`, `decryptEmailAddress`; 3–320 characters, lowercase, trimmed, one `@`),
  `/punishment-review-statement-field` (`PUNISHMENT_REVIEW_STATEMENT_COLUMN`, `encryptPunishmentReviewStatement`,
  `decryptPunishmentReviewStatement`; 1–2,000 characters). Every function reading or writing them takes the keyring
  (`server.keyring`, or `keyring` in its options: `createAccount`, `claimIdentifier`, `identifierStatus`,
  `identifierAvailability`, `setAccountIdentifier`, `setAccountName`, `readAccount`, `exportAccount`,
  `requestPunishmentReview`, `listPunishmentReviews`, `listIssuedPunishments`, `listCommunicationSettings`,
  `listRoleMembers`, `listAuthenticationMethods`, `findOrCreatePreparedAccount`; the second argument of
  `findEmailContact`, `findOrCreateEmailContact` and `readVerifiedEmails`). Sign-in by Email or Identifier,
  Identifier availability and uniqueness look up the blind index. The database can't sort what it can't read: lists
  of Emails are sorted once opened, and Communications go to an account's Emails in the order they were added.
  `exportAccount` opens everything: the download holds the values in plain text.
- **The registry**: `/account-field-registry` `ACCOUNT_FIELD_REGISTRY`, field-encryption-web-library's
  `FieldRegistry` of every column of the `account` schema (the protection library's tables too): the four above
  Encrypted on Our Servers (`shown-by-server`; the Email `email-opened-to-send`), an Authenticator Application's
  secret too (`secret-opened-to-check`), the account keys' wraps and device shares Encrypted End to End, and every
  other column Not Encrypted with its reason (`link-used-by-server`, `time-used-by-server`, `number-used-by-server`,
  `hash-one-way`, `application-setting`, `public-key`, `passkey-identifier`, `salt-not-secret`, `system-record`), for
  the Encryption area and the privacy policy. A test checks it lists every column the migrations make.

## Authentication

One flow for signing in, creating an account and authenticating before an Action. The state travels in a sealed
(encrypted) ticket that lasts 30 minutes, so nothing on the page shows whether an account exists: an unknown
Identifier gets a made-up Email that goes through the same proof of work, limits and code box, and never proves.
Every step takes a single-use proof-of-work `solution` and is refused with `proof` without a valid one
(`/proof-of-work-check` `checkProofOfWork(server, { solution })`); rate limits and BotID stay as they are.

1. `issueChallenge(server)` → a proof-of-work challenge for the browser (`@sharadox/protection-web-library`), valid
   `CHALLENGE_LIFETIME_SECONDS` (300; `/challenge-lifetime`, with `CHALLENGE_RENEWAL_SECONDS` 240, browser-safe).
2. `startAuthentication(server, { identification: { type: "identifier", value } | { type: "email", address }, solution
})` → `{ status: "started", view }` or `refused` (`proof`, `identifier`, `address`).
   `startActionAuthentication(server, { access, solution })` → `{ status: "started", view }` or refused (`proof`) for
   an Action that requires Authentication.
3. A view is `{ ticket, step: "methods" | "create-account" | "complete", rule: "all" | "any", methods }`; each method
   `{ reference, type: "email" | "authenticator-application", hint, required, proven, sentAt?, expiresAt?, resendAt? }`.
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
`verifyAuthenticationCode(database, { contactId, code, secret })`; `/authentication-code-send`
`sendAuthenticationCode(server, { contactId, address, language?, clientAddress, solution })` (in `contactLanguage`), `checkCodeSend`,
`limitCodeSend`; `/verification-limit` `limitVerification(server, { clientAddress })`; `/sealed-ticket`
`sealTicket(data, { secret, purpose, lifetimeSeconds })`, `openTicket(ticket, { secret, purpose })` (AES-256-GCM).

## Browser-safe modules

Nothing a client component imports reaches the database: a test (`source/client-import`) walks every `"use client"`
module's imports and fails if one reaches kysely, `@sharadox/database-web-library` or a driver. The constants client
pieces need live in modules of their own, which the database modules re-export:

- `/role-identifier`: `INDEX_ROLE` (also from `/role`).
- `/access-type-list`: `ACCESS_TYPES`, `isAccessType(value)` (also from `/access-type`).
- `/punishment-review-limit`: `PUNISHMENT_REVIEW_LIMIT` (2), `PUNISHMENT_REVIEW_STATEMENT_MAXIMUM_LENGTH` (2000)
  (also from `/punishment-review`).
- `/account-application-identifier`: `BAN_ROLE`, `BAN_PUNISHMENT`, `ACCOUNT_ACTIONS`, `BAN_EXCEPTIONS`,
  `OBSOLETE_ACCOUNT_ACTIONS` (also from `/account-application`).

Import these from a client component, or from anything a browser bundle reaches.

## Accesses and Authorization

- `/access-token`: `createAccessToken()` → `{ token, hash }`, `hashAccessToken(token)`.
- `/access-type`: every Access has exactly one type, a table each (`access_human`, `access_artificial_intelligence`,
  `access_application`; the database refuses a commit leaving zero or two): `human` (a person signed in: every Sign
  In, on the site or with an Application, makes one), `artificial-intelligence` (a key given to an artificial
  intelligence agent) or `application` (a key a program's code uses, acting as the account). The type only identifies
  the Access: Roles and its specific Authorizations decide what it may do. `ACCESS_TYPES`, `isAccessType(value)`,
  `accessTypeTable(type)`, `accessTypeOf(accessIdColumn)` (an SQL expression); types `AccessType`, `AccessTypeTable`.
  Words: `ACCOUNT_WORDS.accessType[type]`. Create Access makes any of the three (the creator must choose: no default).
- `/access-type-set`: `setAccessType(database, { accountId, accessId, type })` → `{ set: true }` |
  `{ set: false, reason: "access" | "access-type" }` switches any Access of the account, a sign-in's included (the
  Action `access-type`, way `write`, which requires a recent Authentication (migration `0014-access-type-authentication`):
  the Index Role permits it, the Ban Role prohibits it).
- `/access-create`: `createAccess(database, { type, accountId, applicationId, expiresAt?, authorizations?: { actionId,
way }[], authenticatedAt? })` → `{ accessId, token }` (valid in that one Application only; no `expiresAt`: never
  expires; with `authorizations`, only those ways, all of that Application's Actions; a `type` that isn't one throws).
- `/grantable-application`: what Create Access offers on an Application's site.
  `listGrantableActions(database, { applicationId })` → `ActionReference[]` (`{ applicationIdentifier,
actionIdentifier, way }`): every way of the Application's own Actions, then of each of its sub-Applications' (by
  identifier, each one's Actions by identifier), so a person can make an artificial-intelligence or Application Access
  for a product (those work only in the Application they were made for, `may`).
  `findGrantableApplicationId(database, { applicationId, applicationIdentifier })` → the id of the Application itself
  or of one of its sub-Applications (any case), undefined for any other: Create Access refuses those.
  `findGrantableApplication(database, { applicationId, applicationIdentifier, accountId, now? })` → `{ found: true,
applicationId }` | `{ found: false, reason: "application" | "closed" }` (type `GrantableApplication`): the same, and
  `closed` when that Application isn't open yet to the account (Closed Applications), so Create Access never makes a
  key for an account it refuses.
- `/access-read`: `readAccess(database, { token, applicationIdentifier })` → `Access` (`id`, `accountId`, `expiresAt`,
  `authenticatedAt`, `authorizations`, `applicationId`, `type`) or undefined; `readAccessAuthorizations(database, accessId)`; also for another Application's Access (cookies, the
  Bearer API and introspection all go through it). The first use of the day is recorded as activity. `/access-list`: `listAccesses(database, { accountId, currentAccessId? })` (each with its `type` and its `actions`: `{
applicationIdentifier, actionIdentifier, way }`).
  `/access-delete`: `deleteAccess(database, { accountId, accessId })`, `deleteAllAccesses(database, { accountId })`.
- `/access-authentication`: `AUTHENTICATION_FRESHNESS_SECONDS` (600), `markAccessAuthenticated(database, { accessId })`,
  `isRecentlyAuthenticated(access)`.
- `/authorization-check`: `may(database, { access, applicationIdentifier, actionIdentifier, way, now? })` → `{
allowed: true }` or `{ allowed: false, reason }`, in this order: `action` (no such Action in that way); `authorization`
  (another Application's Access, but a person's sign-in of the parent of a sub-Application, or the way isn't among its
  specific Authorizations); `prohibition` (one of the
  account's Roles there, given by hand or by an issued Punishment in force, prohibits it, whatever another permits);
  before that, `closed` (the Application isn't open yet and the account doesn't hold its entry Role; read with the
  Actions, no statement more);
  `authorization` (none permits it); `authentication` (the way requires an Authentication in the last 10 minutes).
  `mayEach(database, { access, applicationIdentifier, ways: [{ actionIdentifier, way }], now? })` answers several at once,
  each as `may` would, in order, with one read of the Actions and one of the Roles' links per way asked and one of the
  account's Roles (type `AuthorizationQuestions`).
- `/application`: `createApplication(database, { ownerAccountId, identifier })`, `listOwnedApplications(database, {
accountId })`, `deleteApplication(server, { actorAccountId, applicationId })` (its files first, confirmed; refused
  `file-storage` when an object stays). `/application-ownership`
  `ownedApplication`. `/application-address`: `addApplicationAddress`, `removeApplicationAddress`,
  `listApplicationAddresses`. `/application-secret`: `createApplicationSecret` (shown once), `removeApplicationSecret`,
  `verifyApplicationSecret`, `hashApplicationSecret(secret)` (the SHA-256, base64url, that every writer stores).
- `/way`: `WAYS` (`create`, `read`, `write`, `delete`), `isWay`, `wayTables(way)` (the table and column names of a
  way); type `Way`.
- `/action`: `defineAction(database, { actorAccountId, applicationId, identifier, ways: { read?: {
requiresAuthentication }, … } })` (a noun; at least one way; defining again sets the ways exactly; refusals `owner`,
  `defined-identifier-invalid`, `way-invalid`), `setActionWays(database, actionId, ways)`, `deleteAction`, `listActions`
  → `{ id, identifier, ways: { way, requiresAuthentication }[] }[]`.
- **Role identifiers are unique across every Application** (`0018-role-identifier-global`, owner's decision
  2026-12-21, so a Role can be tagged anywhere, `@manager`, without saying whose it is): the server's Application has
  `index` and `ban`, a sub-Application `<rolePrefix>-index` and `<rolePrefix>-ban`, an Application an account creates
  `<identifier>-index` (`indexRoleIdentifier`). An Index Role is a type of Role (`role_index`: one per Application),
  never told by its identifier. 0018 kept an identifier repeated between Applications for the first one and prefixed
  the others' with their Application's identifier (`setUpSubApplication` renames a sub-Application's to its
  `rolePrefix`).
- `/role`: `INDEX_ROLE` (`index`, the server's Application's), `createRole` (`defined-identifier-taken` when any
  Application's Role has the identifier), `deleteRole` (never the Index Role, refused `index`, nor the entry Role, refused `entry`), `findIndexRole(database, applicationId)`,
  `findOrCreateIndexRole(database, { applicationId, identifier })`, `setRoleAction({ …, roleIdentifier,
actionIdentifier, way, effect: "permission" | "prohibition" })` (the link and its one type together),
  `deleteRoleAction`, `addAccountRole({ …, roleIdentifier, accountId })`, `removeAccountRole` (each `{ actorAccountId,
applicationId, … }`), `listAccountRoles(database, { accountId, includeIndex? })`, `listApplicationRoles` → `{ id,
identifier, index, actions: { actionIdentifier, way, effect }[], memberCount }[]` (`index`: it is the Index Role), `findActionWayId`, `setRoleWay`,
  `findOrCreateRole(database, { applicationId, identifier })` (for code setting an Application up).
- `/account-role`: `accountRoles(database, { accountId, applicationId, now? })`: the Roles an account has in an
  Application, given by hand and by its issued Punishments in force.
- `/account-application`: `ACCOUNT_ACTIONS` (the account system's own Actions, nouns with their ways, as `account`
  `{ read, delete }`), `BAN_EXCEPTIONS` (the ways the Ban Role doesn't prohibit: `account-punishment:read`,
  `punishment-review:create`, `sign-in:delete`, `account:delete`, `account-export:read`, `communication-setting:read` and
  `:write`; migration 0011 removes the last three from an existing Ban Role), `OBSOLETE_ACCOUNT_ACTIONS` (deleted when found),
  `setUpAccountApplication(server, { ownerAccountId })` (idempotent: the account system's own Application, its Actions
  and ways, the Index Role permitting every way and given to every account, the Ban Role prohibiting every way but
  `BAN_EXCEPTIONS`, the Ban Punishment giving it, and its languages), `serverApplicationId(server)`. Migration 0007
  turned the earlier Actions into these (`account-read` → `account:read`, `sign-out` → `sign-in:delete`, …); an
  Action an Application defined itself kept its identifier with the `write` way.
- `/application-language`: `listApplicationLanguages(database, { applicationId })` (English first, always),
  `setApplicationLanguages(database, { applicationId, languages })` → `{ set: true, languages }` or refused
  `language-invalid` (replaces the declared ones). `/language-list`: `listLanguages(database)` (every language the
  account system has, English first), `findLanguage(database, requested)` (its row, else its base language's).
  `/language-add`: `addLanguage(database, { identifier })` → `{ added: true, identifier }` | refused `language-invalid`:
  one more row (no display text: its name comes from the site's translations, so only code adds one;
  `setUpAccountApplication` adds every language the server's Application declares).
- `/system-identifier-check` `isSystemIdentifier(text)` (lowercase words joined by `-`); `/defined-identifier-check`
  `isDefinedIdentifier(text)`; `/identifier-match` `identifierIs(column, value)`, `identifierConflict(scope?)`;
  `/branch-check` `isBranchName(text)`; `/uuid-check` `isUuid(text)`; `/return-address-check` `isReturnAddress(address)` (browser-safe).

## Sign In with an Application

- `/authorization-code`: `issueAuthorizationCode(database, { accountId, applicationIdentifier, returnAddress, codeChallenge,
codeChallengeMethod: "S256", environment? })` → a single-use code for 60 seconds (`AUTHORIZATION_CODE_LIFETIME_SECONDS`), only to
  a registered return address (exactly, or off production, when `environment` is `preview` or `development`, a
  feature branch's address one of its branch patterns stands for; see Branch patterns below); `exchangeAuthorizationCode(server, { applicationIdentifier, code, codeVerifier,
applicationSecret?, clientAddress })` → a never-expiring Access of that Application (`{ exchanged: true, token,
accessId }`).
- `/application-token-endpoint`: `handleApplicationTokenRequest(server, request, { clientAddress })` → the OAuth token
  response `{ access_token, token_type: "Bearer" }` (no `expires_in`: it doesn't expire; `grant_type=authorization_code`,
  client secret by Basic or form, PKCE always); or, for `grant_type=client_credentials` (a confidential Application's
  key and secret, Basic or form), the Application's own Access (type `application`, for its owner's account, in that
  Application alone) as `{ access_token, token_type: "Bearer", expires_in: 3600 }`
  (`CLIENT_CREDENTIALS_LIFETIME_SECONDS`); a `scope` is refused (`invalid_scope`). **client_credentials tokens only
  send Communications for now; scoped tokens later:** the Access is marked as doing no Action at all
  (`access_no_action`, `createAccess`'s `noAction`, `Access.noAction`), so `may` refuses it every Action whatever its
  owner's Roles (the key routes, `answerAccountKey`, the product's own routes), introspection answers it
  `{ active: false }`, and it is never a person's sign-in (type `application`, never in a session cookie).
- `/access-introspection`: `handleAccessIntrospection(server, request, { clientAddress })` → RFC 7662 (`active`,
  `sub`, `exp`, `client_id`), for the Application's own secret and only that Application's Accesses.
- `/application-credential` `readApplicationCredential(headers, form)`; `/application-request-limit`
  `limitApplicationRequest(server, { clientAddress })`; `/oauth-response` `oauthResponse(body, status?, headers?)`
  (no-store); `/code-challenge` `codeChallenge(verifier)`, `verifiesChallenge(verifier, challenge)`.

### Branch patterns: return addresses for every feature branch

Feature branches are unbounded (`<feature>.development.<host>`), so an Application may also register one **branch
pattern**, `https://*.development.<host>/<path>`, besides its exact addresses
(`https://development.<host>/<path>` on the development database, `https://<host>/<path>` on production's):

- `/return-address-pattern` (browser-safe): `isReturnAddressPattern(text)` → whether it is one: https, one `*` as its
  whole first label right before `.development.`, a host of at least two labels, a path, in its own normal form (no
  query, fragment, port or credentials, nothing uppercase). `matchesReturnAddressPattern(pattern, address)` → whether
  the address is the same host after the star and the same path exactly, in its own normal form, the star being a
  branch's labels (lowercase letters, digits, inner hyphens; several labels for a branch name with dots), never
  `index`. Another domain, a deeper or shallower host, `http`, a fragment, a query, a port, credentials, an empty label
  or uppercase never match.
- `/application-address`: `isApplicationAddress(text)` (browser-safe: an address, or with a `*` a pattern);
  `addApplicationAddress` registers a pattern like an address (a `*` anywhere else is
  `address-invalid`); `isRegisteredReturnAddress(database, { applicationId, returnAddress, environment? })` → whether
  the Application may be sent back there: an exact address on every deployment; a pattern's address only when
  `environment` (`/deployment-environment`'s `DeploymentEnvironment`, production when not given) isn't
  `production`. The account site passes its own deployment's environment to `issueAuthorizationCode` (and uses
  `isRegisteredReturnAddress` wherever it checks a request before showing the authorization page).

```ts
await addApplicationAddress(database, {
  actorAccountId,
  applicationId,
  address: "https://*.development.application.micaelpires.com/api/sign-in/complete",
});
await issueAuthorizationCode(database, { ...request, environment: deploymentEnvironment(process.env.VERCEL_ENV) });
```

- `/deployment-environment` (browser-safe): `deploymentEnvironment(process.env.VERCEL_ENV)` → `"production"` |
  `"preview"` | `"development"` (anything unknown is `development`, never production by mistake);
  `isProductionEnvironment(environment)`; type `DeploymentEnvironment`.

### Access cookies: `/access-cookie`

The browser's Access cookies, the same on every site of every domain (owner's decision 2026-12-19): `access` holds
one token per account signed in on the browser, joined by dots, newest last; `current` the Access id in use (which
grants nothing by itself). Browser-safe (no database).

- `accessCookieNames(environment)` → `{ access, current }`: production `__Secure-access` / `__Secure-access-current`,
  every other deployment `__Secure-development-access` / `__Secure-development-access-current`, so environments never
  share a session.
- `accessCookieAttributes({ domain, maxAge? })` → `{ secure: true, httpOnly: true, sameSite: "lax", path: "/",
domain, maxAge }` (400 days, `ACCESS_COOKIE_MAXIMUM_AGE_SECONDS`; without a domain, host-only), the shape Next.js's
  `cookies().set(name, value, attributes)` takes.
- `accessCookieDomain(host, domains)` → the site's domain the host is or ends in (any case, no port), else undefined.
- `cookieHeader(name, value, attributes)` → a `Set-Cookie` header's value.
- `parseAccessTokens(value)` → the well-formed tokens, each once at its newest place, the newest
  `MAXIMUM_BROWSER_ACCOUNTS` (5).

The Luis Pires Decor account site, its platform and the Sharadox account site each still carry their own copy
(`src/server/access-cookie`), as does sharadox-web-library's `productCookieNames`: those copies should move to this
module (the same names and attributes).

```ts
const names = accessCookieNames(deploymentEnvironment(process.env.VERCEL_ENV));
(await cookies()).set(names.current, accessId, accessCookieAttributes({ domain: "micaelpires.com" }));
```

### Signing in from another domain: `/relying-party`

A site on another domain that shares the account database (application.micaelpires.com signing in with
account.sharadox.com) completes Sign In with an Application itself and keeps its own session, in its own Access
cookies on its domain. Its Application (registered with its return addresses, closed or not) works like any other: the
Access is a person's sign-in (`human`) of that Application, so `may` and `readApplicationEntry` decide what it opens
(a closed Application lets in only its entry Role's accounts; a Ban prohibits through the Ban Role).

- `startSignIn({ applicationIdentifier, authorizationAddress, returnAddress, locale, back, sealKey, now? })` →
  `{ location, ticketCookie }`: a PKCE S256 verifier and a `state`, sealed (`sealed-ticket`, with `sealKey`, at least
  32 characters, else it throws) with the back address and the locale in a host-only cookie
  (`RELYING_PARTY_TICKET_COOKIE`, `__Host-sign-in-ticket`, `HttpOnly`, `SameSite=Lax`, for
  `RELYING_PARTY_TICKET_LIFETIME_SECONDS`, 600); `location` is
  `<authorizationAddress>/<locale>/authorization?response_type=code&client_id=…&redirect_uri=…&state=…&code_challenge=…&code_challenge_method=S256`.
- `completeSignIn(server, { url, cookies, sealKey, applicationIdentifier, applicationSecret?, returnAddress,
cookieDomain, environment, allowedBackOrigins, home, clientAddress, now? })` → `SignInCompletion`: `{ signedIn: true,
accessId, accountId, back, setCookies }` or `{ signedIn: false, reason, retryAfterSeconds?, back: home, setCookies }`,
  `reason` one of `ticket` (none, broken, expired, another Application's or callback's), `state`, `denied` (the
  person said no: `error` in the callback), `code`, `application`, `secret`, `rate-limit`, `unavailable` (the
  database failed): never a throw. It opens the ticket, checks `state` in constant time, exchanges the code in-process
  (`exchangeAuthorizationCode`, the token endpoint's rules), and answers the `Set-Cookie` headers: `access` with the
  new token added (the oldest past five signed out for good, its Access deleted), `current` the new Access, the ticket
  cleared (on a refusal too). `back` is the ticket's back address when it is a path of this site or an https address
  of one of `allowedBackOrigins` (exact origins: the site's own hosts on the same branch, never production from a
  preview), else `home`.
- `readSignedInAccess(server, { cookies, environment, applicationIdentifier, now? })` → the `Access` in use (the
  `current` cookie's, else the newest valid one) or null, read from the database at every request, so an Access
  deleted on the account site, a deleted account or the other environment's cookie reads nothing at once.
- `listSignedInAccesses(server, { … })` → every valid sign-in on the browser, newest first (an account menu; switching
  writes `current` with `cookieHeader(names.current, access.id, accessCookieAttributes({ domain }))`).
- `signOut(server, { cookies, environment, applicationIdentifier, cookieDomain, all?, now? })` → `{ signedOut,
setCookies }`: deletes the Access in use (`deleteAccess`; with `all`, every one on the browser), keeps the others
  (the newest then in use) and clears both cookies when none is left. The account site's own session stays.
- `requestCookies(request)` → a `CookieReader` of a `Request`'s `Cookie` header (percent-decoded, the first of a
  repeated name), so a gate taking `readAccess: (request) => Promise<Access | null>` uses
  `(request) => readSignedInAccess(server, { cookies: requestCookies(request), environment, applicationIdentifier })`.
- Types (`/relying-party/type`): `RelyingPartyServer` (`Pick<AccountServer, "database" | "secret" | "limits">`: a
  whole `AccountServer` is one; `exchangeAuthorizationCode` and `limitApplicationRequest` take it too), `CookieReader`
  (`get(name)`, as Next.js's `cookies()` and `request.cookies`), `SignInStart`, `SignInStarted`, `SignInTicket`,
  `SignInCompleteInput`, `SignInCompletion`, `SignInRefusal`, `SignedInRead`, `SignOutInput`, `SignOutResult`.

```ts
// src/app/api/sign-in/start/route.ts
export function GET(request: NextRequest) {
  const { location, ticketCookie } = startSignIn({
    applicationIdentifier: "micael-pires-application",
    authorizationAddress: "https://account.sharadox.com",
    returnAddress: "https://application.micaelpires.com/api/sign-in/complete",
    locale: "en",
    back: request.nextUrl.searchParams.get("return") ?? "/en",
    sealKey: process.env.SIGN_IN_SEAL_KEY!,
  });
  return new Response(null, { status: 307, headers: { location, "set-cookie": ticketCookie } });
}

// src/app/api/sign-in/complete/route.ts
export async function GET(request: NextRequest) {
  const completed = await completeSignIn(server, {
    url: request.url,
    cookies: request.cookies,
    sealKey: process.env.SIGN_IN_SEAL_KEY!,
    applicationIdentifier: "micael-pires-application",
    returnAddress: "https://application.micaelpires.com/api/sign-in/complete",
    cookieDomain: "micaelpires.com",
    environment: deploymentEnvironment(process.env.VERCEL_ENV),
    allowedBackOrigins: ["https://application.micaelpires.com", "https://micaelpires.com"],
    home: "https://application.micaelpires.com/en",
    clientAddress,
  });
  const headers = new Headers({ location: completed.back });
  for (const cookie of completed.setCookies) headers.append("set-cookie", cookie);
  return new Response(null, { status: 303, headers });
}
```

## The account

- `/account-name`: `checkAccountName(name)` (1–50 characters, `ACCOUNT_NAME_MAXIMUM_LENGTH`). `/account-name-set`:
  `setAccountName(database, { keyring, accountId, name })`.
- `/identifier`: `checkIdentifier(value)`, `identifierKey(value)`, `IDENTIFIER_MAXIMUM_LENGTH` (letters, digits, single
  `-`, `_` or `.` between them, 1–50). `/identifier-availability`: `identifierStatus`, `identifierAvailability(database,
{ keyring, value, accountId?, contactIds? })` → `{ available: true }` or `{ available: false, reason: "invalid" | "taken" |
"punishment" }`. `/identifier-claim` `claimIdentifier`; `/identifier-set` `setAccountIdentifier(database, { keyring, accountId,
value })` (any time, a Ban too: every issued Punishment on the old Identifier moves to the new one, and the old one
  goes).
- `/account-create`: `createAccount(database, { keyring, name, identifier, contactId, applicationIdentifier? })`.
  `/account-read`: `readAccount(database, { keyring, accountId })` → Name, Identifier, creation date.
- `/email-address` `normalizeEmail(address)`; `/email-hint` `hintEmail(address)` (`a•••@g•••.com`);
  `/email-contact` `findEmailContact(database, keyring, address)`, `findOrCreateEmailContact(database, keyring, address)`
  (by the Email's blind index); `/contact-link` `linkContact(database, { accountId,
contactId, required? })`.
- `/contact-add`: `requestContactAdd(server, { accountId, address, clientAddress, solution })`,
  `confirmContactAdd(server, { accountId, contactId, code, required?, clientAddress })` (the code and the account's
  other Emails' "contact-added" notice, a required Communication, go in the account's language).
- `/account-language`: `serverLanguages(server)`, `supportedLanguage(server, requested?)` (the requested one when the
  server's Application speaks it, else `"en"`), `readAccountLanguage(server, { accountId })` → `{ chosen, language }`,
  `accountLanguage(server, { accountId })`, `setAccountLanguage(server, { accountId, language })` → `{ changed: true }`
  or refused `language-unsupported`, `contactLanguage(server, { contactId, requested? })`. `/contact-remove`: `removeContact(database, { accountId, contactId })`
  (never the last Email).
- `/authentication-method`: `listAuthenticationMethods(database, { keyring, accountId })`. `/authentication-method-require`:
  `setAuthenticationMethodRequired(database, { accountId, authenticationMethodId, required })`.
- `/authenticator-application-set-up`: `startAuthenticatorApplication(server, { accountId, issuer })` → `{ ticket, uri,
secret }` (the secret lives only in the sealed ticket until confirmed), `confirmAuthenticatorApplication(server, {
accountId, ticket, code, required? })`. `/authenticator-application-verify` `verifyAuthenticatorApplication`;
  `/authenticator-application-delete` `removeAuthenticatorApplication` (Email methods go with their Email, through `removeContact`).
  `/authenticator-application-add`: `addAuthenticatorApplication(transaction, { rootSecret, accountId, secret,
lastUsedStep?, required? })`, the rows both of the above write.
- Agents signing in on development as test accounts, without a mailbox: `/test-authenticator-secret`
  `readTestAuthenticatorSecrets(text)` reads `<identifier>:<base 32 secret>` entries separated by commas (an
  environment variable; malformed throws without repeating a secret), and `testAuthenticatorCode(text, identifier,
now?)` makes an account's current code inside the process, for a browser test to type (never print it; a code works
  once). `/test-authenticator-prepare` `prepareTestAuthenticators(server, secrets)` → `{ status: "prepared", added,
kept, missing }` gives each seeded account an Authenticator Application (not Required) with its secret, idempotent,
  after the seed; refused `branch-protected` on `index`.
- Products signing in as themselves on development after every test data reset: `/test-application-secret`
  `readTestApplicationSecrets(text)` reads the variable `TEST_APPLICATION_SECRETS`, a JSON list
  `[{ "identifier": "sharadox-calendar-web-application", "secret": "<32 characters or more>" }]` (each Application
  once, no other field; malformed throws `TEST_APPLICATION_SECRETS: …` naming only the entry's place, never the
  value). `/test-application-secret-prepare` `prepareTestApplicationSecrets(server, secrets)` → `{ status:
"prepared", set, kept, missing }` stores each Application's secret as `hashApplicationSecret` does (so
  `verifyApplicationSecret` and `client_credentials` take it); idempotent; an identifier without an Application is
  skipped; refused `branch-protected` on `index` (the site checks the database is the development one too).
  **Order:** run it in the seed after `prepareAccountSystem`, whose `subApplications` makes the products'
  sub-Applications, so after a reset the seed brings back the Applications, then their secrets; a product's own
  deploy step (`setUpSubApplication`) never touches `application_secret`, so it may run before or after.
- `/avatar-set`: `setAvatar(server, { accountId, bytes, contentType, fileName?, maximumBytes?, maximumWidth?,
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
- **The file modules live in `@sharadox/file-web-library`** (since 0.27.0): `/amazon-s3-file-storage`, `/branch-check`,
  `/file-key`, `/file-storage/type`, `/foreign-signature`, `/image-end`, `/image-type`, `/memory-file-storage`,
  `/svg-check`, `/test-image` and `/upload-check` re-export it under the same names, so these imports keep working;
  new code imports from file-web-library, whose README has the full API (HEIC and PDF checks, presigned uploads).
- `/file-record`: `insertFile(database, { applicationId, branch, area, thing, contentType, extension, byteSize })` →
  `{ fileId, key }` (its type and use become rows of their tables), `readFiles(database, { fileIds } | { branch } | { applicationId })` →
  `StoredFile[]` with their keys, `deleteBranchRow(database, branch)`.
- `/file-delete`: `removeFiles(server, { fileIds })` → objects deleted and confirmed gone first, then the rows that
  point to them and the `file` rows (refused `file-storage` when an object stays). `/file-sweep`:
  `sweepOrphanFiles(server, { now? })` deletes objects under the server's branch's account area (`<branch>/account/`, `ACCOUNT_FILE_AREA`) with no `file` row, older than a day.
  `/branch-file-delete`: `deleteBranchFiles(server, { branch })` → for a deleted branch, its file rows through
  `removeFiles`, then any objects left under its prefix, then the branch's row (refuses `index`, `development` and the server's own branch:
  `branch-invalid`, `branch-protected`, `file-storage`).
- `/account-export`: `exportAccount(database, { accountId, now?, contributions? })` → everything the account holds, as JSON (with
  `lastActiveOn` and `language`, English until another is chosen), and `contributions`: what other Applications keep
  about it (each `AccountExportContribution`, `{ applicationIdentifier, read: ({ accountId, now }) => data }`, given
  back as `{ applicationIdentifier, data }` in order; one that fails fails the download).
- `/account-delete`: `deleteAccount(server, { accountId })`: every Application the account owns goes too
  (`deleteApplication`, other accounts' Avatars in it included), then its Avatar, then the account; external files
  first and confirmed (refused `account`, `file-storage`). Deleting the owner of the site's own Application deletes
  that Application.
- `/account-activity`: `recordActivity(database, { accountId, now? })` (at most one write per account per day; Sign Ins
  and the first use of an Access each day), `readLastActiveDay`, `activityDay(now)`. `/account-inactivity`:
  `handleInactiveAccounts(server, { now? })`, `INACTIVITY_WARNING_COMMUNICATION` (`inactivity-warning`): 2
  years without activity deletes the account (Application owners too); warnings by email at each
  `INACTIVITY_WARNING_STAGES` (6, 3 and 1 months before, a table each), each sent once (a long gap sends only the most urgent), in
  the account's language, not sent when the account turned them off.
- `/communication-disable-link`: `COMMUNICATION_DISABLE_PATH` (`/communication-disabling`),
  `sealCommunicationDisable(server, { accountId, identifier })` (a sealed ticket, 60 days),
  `communicationDisableLink(siteAddress, ticket)`, `disableCommunicationFromLink(server, { ticket })` → `{ disabled:
true, identifier } | { disabled: false, reason: "ticket" | "required" | "system-identifier-invalid" }`, with no Sign
  In; each Email's link turns the Communication off for that Email only. The site's route shows a confirm button on GET (mail scanners open links) and calls it on POST (ticket from
  the query or the form, so a one-click POST works too).
- `/communication`: `communicate(server, { accountId, content, exceptContactIds?, now? })` → `{ application, contacts }`
  (each enabled Email first, each with its own turning-off link unless required, then the bell in the server's own
  Application), `createApplicationCommunication(database, { accountId, applicationId, identifier })`,
  `listApplicationCommunications(database, { accountId, applicationId })` (each with its `applicationIdentifier`; the
  bell of the Application, its parent and their sub-Applications together), `countUnreadApplicationCommunications`
  (the same bell), `markApplicationCommunicationRead`,
  `deleteApplicationCommunication`. `/communication-disabled`: `disableCommunication` and `enableCommunication`
  (`{ accountId, identifier, type: "application", applicationId } | { …, type: "contact", contactId }`),
  `listCommunicationSettings(database, { accountId, applicationId })` → `{ identifier, required, application:
boolean | null, contacts: { contactId, address, enabled }[] | null }[]`, `isCommunicationEnabled`,
  `isCommunicationRequired`, `AUTHENTICATION_CODE_COMMUNICATION` (the only required one), `CONTACT_ADDED_COMMUNICATION`,
  `PUNISHMENT_ISSUED_COMMUNICATION`, `PUNISHMENT_REVIEW_DECIDED_COMMUNICATION`.
- `/communication` also takes `applicationIdentifier?` (the Application whose bell entry it is: a sub-Application
  sending its own) and a declared Communication's content (`declaredCommunicationContent`), worded by the Email
  channel from its own `message` in the account's language (its subject as the heading, its text, its button as a
  link, then the turning-off link "Turn Off These Emails").

### Communications from products (`POST /api/communication/send`)

A product (a sub-Application: Sharadox Calendar's reminders) tells an account something without ever holding its
Email, which stays encrypted on the account site. The product declares its Communications once, in content both it and
the account site import (its brand's or product's library, never this one):

```ts
import { declareCommunication } from "@sharadox/account-web-library/declared-communication";
import {
  communicationAddressShape,
  timeZoneShape,
  utcInstantShape,
} from "@sharadox/account-web-library/communication-value-shape";
import { z } from "zod";

export const EVENT_REMINDER = declareCommunication({
  identifier: "event-reminder",
  // Strict, and its addresses only to the product's own origins on this branch. Never what the event is.
  values: ({ origins }) =>
    z.strictObject({
      startsAt: utcInstantShape,
      timeZone: timeZoneShape,
      allDay: z.boolean(),
      address: communicationAddressShape(origins),
    }),
  words: {
    en: ({ startsAt, timeZone, allDay, address }) => ({
      subject: "…",
      text: "…",
      button: { label: "Open Your Calendar", address },
    }),
    pt: (values) => ({ subject: "…", text: "…", button: { label: "Abrir o Seu Calendário", address: values.address } }),
  },
});
```

The product sets it up with its sub-Application (`setUpSubApplication(server, { …, communications: [EVENT_REMINDER] })`),
gets its own Access from the token endpoint (`grant_type=client_credentials` with its key and secret, an hour), and
calls the account site:

```http
POST https://account.<domain>/api/communication/send
Authorization: Bearer <access_token>
Content-Type: application/json

{ "accountId": "<uuid>", "communication": "event-reminder",
  "values": { "startsAt": "2027-01-04T14:00:00Z", "timeZone": "Europe/Lisbon", "allDay": false,
              "address": "https://calendar.<domain>/en/calendar/day" } }
```

→ `200 { "status": "done", "result": { "application": true, "contacts": 1 } }` (in the bell or not, to how many Emails,
as the account's Communication settings allow), or `{ "status": "refused", "reason" }`: `method` 405, `access` 401,
`application` 403, `input` 400, `rate-limit` 429 (with `retryAfterSeconds` and `Retry-After`), `communication` 422,
`application-account` 422 (the same whether the account exists or not), `values` 422.

- `/declared-communication`: `declareCommunication(declaration)` (checks it: a system identifier, not one of
  `SYSTEM_COMMUNICATIONS`, English words), `readCommunicationValues(declaration, input, { origins })` → the values, or
  undefined unless the schema takes exactly them (a field the schema doesn't keep refuses them too),
  `declaredCommunicationContent(declaration, values)` → `{ type, message(language) }` (the language, else its base,
  else English), `SYSTEM_COMMUNICATIONS`. Types `DeclaredCommunication<Values>` (`identifier`, `values(context)`,
  `words`), `DeclaredCommunicationMessage` (`subject` in Title Case, `text`, `button?: { label, address }`),
  `DeclaredCommunicationContent`, `CommunicationValuesContext` (`origins`).
- `/communication-value-shape`: `communicationAddressShape(origins)` (https, no user or password, origin among
  `origins`, at most 2,048 characters), `utcInstantShape` (ISO 8601 ending in `Z`), `timeZoneShape` (an IANA name the
  platform knows, never an offset).
- `/communication-send-answer`: `answerCommunicationSend(server, request, { applications, now? })`, mounted at
  `COMMUNICATION_SEND_PATH` (`/api/communication/send`): `applications` lists each product allowed to send (`{
identifier, origins, communications }`: its identifier, `productOrigins(accountOrigin, [<product>])`, and the same
  declarations it sets up); it must be a sub-Application of the site's Application, its token its own Access
  (`client_credentials`) and the Communication declared by it in the database and here. Limits:
  `communicationsPerApplication` (1,000, then ten a second) and `communicationsPerAccount` (20, then one every 3
  minutes). `COMMUNICATION_SEND_OPENAPI`: its OpenAPI 3.1 path item for the site's API document (security scheme
  `applicationAccess`, HTTP Bearer). Type `CommunicationSendOptions`, `CommunicationSendApplication`.
  An optional `channels: { application, contacts }` (two booleans, not both false) narrows one sending to the bell,
  the Emails, or both; it never goes past the account's own Communication settings, and leaving it out sends on both
  (`communicate` takes the same `channels`).
- `/test-communication`: `TEST_EVENT_REMINDER`, for tests only: the event reminder as Calendar declares it.

- `/application-account`: `listApplicationAccounts(server, { accountId })` → `{ applicationId, identifier, createdAt,
hosting, owned }[]`, `deleteApplicationAccount(server, { accountId, applicationId })` (its files first, then its
  Roles, Accesses, codes, bell and switches in that Application; never its issued Punishments; the hosting
  Application's goes only with Delete Account).
- `/application-language`: `readApplicationLanguages` and `setOwnedApplicationLanguages` (owner only), besides
  `listApplicationLanguages` and `setApplicationLanguages`. `/punishment-issue`, `/punishment-lift` and `/punishment-review-decide` take the
  server and answer `deliver`, which tells the account.
- `/account-maintenance`: `runAccountMaintenance(server, { now? })` daily, idempotent: inactive accounts (each
  warned in its language), expired codes, Accesses, authorization codes, ended issued Punishments,
  rate limits, used challenges, orphan objects. The report: `authenticationCodes`, `accesses`, `authorizationCodes`,
  `issuedPunishments`, `contacts`, `identifiers`, `rateLimitBuckets`, `usedChallenges`, `inactiveAccountsDeleted`,
  `inactivityWarnings`, `inactivityWarningsFailed`, `orphanObjects`.

## Passkeys and the account's keys (end-to-end encryption, server side)

The server half of the workspace plan `2026-12-26-privacy-encryption` ("Key hierarchy", "Data model"): passkeys with
the PRF extension, and the account's end-to-end keys, which the server stores but can never open. Every value a client
sends is checked for its shape only (`/encrypted-value-shape`: `PUBLIC_KEY_SHAPE`, 32 bytes in base64url;
`RANDOM_KEY_SHAPE`; `SEALED_SHAPE`, `e2e1.<key identifier>.<nonce>.<ciphertext and tag>`; `PUBLIC_KEY_WRAP_SHAPE`,
`p1.<ephemeral public key>.<sealed>`). Migration `0019-passkey-and-account-key` adds the tables: `passkey` (a second
Device type: every `device_authentication_method` is now exactly one of `authenticator_application` and `passkey`,
checked at commit), `passkey_prf`, `passkey_transport_<ble|cable|hybrid|internal|nfc|smart_card|usb>` (presence
tables), `account_key` (one per generation, the newest current), `account_key_passkey_wrap` (one per passkey, of the
same account), `account_key_recovery_wrap`, `access_device_share`, `access_key`, `passkey_challenge` and
`passkey_challenge_account`.

Passkeys (`relyingParty`: `PasskeyRelyingParty` from `/passkey-relying-party/type`, `{ identifier, name, origins }`:
the registrable domain, so one passkey works on every application of the domain).

**Algorithms**: the library offers and accepts its own list, never a dependency's default (`/passkey-algorithm`:
`PASSKEY_ALGORITHM`, `passkeyAlgorithms(postQuantum?)`), most preferred first: post-quantum ML-DSA-44 (-48),
ML-DSA-65 (-49) and ML-DSA-87 (-50) when the runtime verifies ML-DSA (WebCrypto, Node 24.7 and later; checked by
`@simplewebauthn/server`'s `SettingsService.runtimeSupportsPQC()`), then EdDSA (-8), ES256 (-7), ES384 (-35) and
RS256 (-257). An authenticator takes the first it supports (Chrome's takes ML-DSA-44). The answers' size caps
(`PASSKEY_RESPONSE_MAXIMUM_BYTES`, in bytes before base64url) fit the largest, ML-DSA-87 (4 627-byte signatures,
2 592-byte public keys): signature 8 KiB, client data 8 KiB, an assertion's authenticator data 8 KiB, a registration's
public key 8 KiB, its attestation and authenticator data 64 KiB each, the user handle 64 bytes, a credential id 1 023
bytes. The COSE public key is stored as it came (`passkey.public_key`, `bytea` with no length limit).

Every function that writes runs in the caller's transaction when given one (`asActor`, so the rows record the acting
Application Account), or in its own (database-web-library's `inTransaction`).

- `/passkey-registration-start`: `startPasskeyRegistration(server, { accountId, relyingParty, now? })` →
  `PublicKeyCredentialCreationOptionsJSON` (discoverable, user verification required, attestation `none`, PRF asked
  for, the account's passkeys excluded; a single-use challenge kept by its hash for 5 minutes, for this account);
  `passkeyUserHandle(rootSecret, accountId)` (the opaque user handle).
- `/passkey-registration-complete`: `completePasskeyRegistration(server, { accountId, relyingParty, response,
required?, now? })` → `{ added: true, authenticationMethodId, passkeyId, prf }` or `{ added: false, reason:
"challenge" | "invalid" | "known" }`. An answer carrying a PRF output is refused: it never leaves the browser.
- `/passkey-authentication-start`: `startPasskeyAuthentication(server, { relyingParty, clientAddress,
credentialIdentifiers?, now? })` → `{ started: true, options }` or `{ started: false, reason: "rate-limit",
retryAfterSeconds }` (`server.limits.passkeyAuthenticationsPerAddress`, per address group; `credentialIdentifiers`
  restricts which passkeys may answer, none: any discoverable one).
- `/passkey-authentication-verify`: `verifyPasskeyAuthentication(server, { relyingParty, response, now? })` →
  `{ verified: true, accountId, authenticationMethodId, passkeyId, prf }` or `{ verified: false }` for any refusal
  (unknown credential, spent or expired challenge, a registration's challenge, a counter gone back, another origin or
  relying party, a user handle of another account). It signs nobody in: the sign-in flow goes on with what it proves.
- `/passkey-list`: `listPasskeys(database, { accountId, cursor?, limit? })` → `Page<Passkey>` (newest first;
  `{ authenticationMethodId, passkeyId, createdAt, prf, required, transports }`). `/passkey-delete`:
  `deletePasskey(database, { accountId, authenticationMethodId })` → `{ deleted }` (its wrap goes with it).
- `/passkey-browser` (browser only): `registerPasskey(options)`, `authenticateWithPasskey(options, { browserAutofill?
})` → `{ response, prfOutput }`: the ceremony with PRF evaluated on `PASSKEY_PRF_INPUT` (SHA-256 of
  `sharadox-account-key-v1`), the output taken out of the answer before it is sent.
- Building blocks: `/passkey-challenge` (`createPasskeyChallenge`, `spendPasskeyChallenge`,
  `PASSKEY_CHALLENGE_LIFETIME`), `/passkey-response-shape` (`REGISTRATION_RESPONSE_SHAPE`,
  `AUTHENTICATION_RESPONSE_SHAPE`, `PASSKEY_RESPONSE_MAXIMUM_BYTES`, `readClientChallenge`), `/passkey-transport` (`PASSKEY_TRANSPORTS`,
  `addPasskeyTransports`, `readPasskeyTransports`), `/passkey-owner` (`readOwnPasskey`).

The account's keys (every function takes the signed-in account's id; the Access ones the id of the Access the
request's own token gives):

- `/account-key-create`: `createAccountKey(database, { accountId, encryptionPublicKey, signingPublicKey,
privateKeyCiphertext, recoveryWrappedKey, passkeyWrap?: { passkeyId, salt, wrappedKey }, now? })` →
  `{ created: true, accountKeyId, generation: 1 }` or refused `invalid` | `passkey` | `exists`, all in one
  transaction (the recovery wrap is required).
- `/account-key-read`: `readAccountKey(database, { accountId })` → `{ accountKeyId, generation, encryptionPublicKey,
signingPublicKey, privateKeyCiphertext, recoveryWrappedKey, passkeyWraps: { passkeyId, salt, wrappedKey }[] }` or
  undefined; `readCurrentAccountKey`.
- `/account-key-passkey-wrap-add`: `addAccountKeyPasskeyWrap(database, { accountId, passkeyId, salt, wrappedKey })`
  (replaces that passkey's wrap; marks it as giving PRF). `/account-key-passkey-wrap-delete`:
  `deleteAccountKeyPasskeyWrap(database, { accountId, passkeyId })`. `/account-key-recovery-set`:
  `setAccountKeyRecovery(database, { accountId, wrappedKey })` (the old phrase stops working).
- `/account-public-key-read`: `readAccountPublicKey(server, { accountId, identifier } | { accountId, account, now? })`
  → `{ allowed: true, publicKey: { accountId, identifier, generation, encryptionPublicKey, signingPublicKey,
fingerprint } | null }` or `{ allowed: false, retryAfterSeconds }`: one account's current keys, by its Identifier
  (without regard to case, through its blind index `identifier.value_index`) or by its id (`account`, a UUID), with
  its Identifier (decrypted with the server's keyring) and the keys' fingerprint (end-to-end-encryption-web-library's
  own `fingerprint`, as its folder client shows it). Never the account's Name: that is personal data, and the
  Identifier is the handle people share. Both lookups share the caller's `server.limits.publicKeyReadsPerAccount`;
  nobody, a malformed id and an account without keys look the same (null). `findAccountPublicKey(server, { identifier }
| { account })` is the same lookup without the limit (the caller's own keys).
- `/account-public-key-batch-read`: `readAccountPublicKeysById(database, accountIds)` →
  `Map<accountId, { accountId, generation, encryptionPublicKey, signingPublicKey }>` (`AccountPublicKeyById`): the
  current keys of many accounts in one query, the folder servers' `readPublicKeys` for the members a folder already
  names. Accounts without keys, unknown and malformed ids are left out; at most `ACCOUNT_PUBLIC_KEY_BATCH_MAXIMUM`
  (500) different ids per call (more throws a `RangeError`). No rate limit (public keys are public, and the ids come
  from the folder's own members; the limit stays on lookups by Identifier, which could walk them). It returns no
  Identifier: that column is encrypted, and a folder needs only the id and the keys.
- `/access-key-set`: `setAccessKey(database, { accessId, encryptionPublicKey, signingPublicKey })` (an
  artificial-intelligence Access only, else `type`), `readAccessKey(database, { accountId, accessId })`.
- `/access-device-share-create`: `createAccessDeviceShare(server, { accessId, share })` (encrypted with
  `deriveSecret(server.secret, "device-share")`; goes with its Access). `/access-device-share-read`:
  `readAccessDeviceShare(server, { accessId })`.

- `/passkey-unlock-start`: `startPasskeyUnlock(server, { accountId, passkeyId?, clientAddress, now? })` → `{ started:
true, options }` (only the account's own passkeys, or the one named, may answer) or refused `passkey` (none, or no
  `server.relyingParty`) | `rate-limit`; `/passkey-unlock-verify`: `verifyPasskeyUnlock(server, { accountId, response
})` → `{ verified: true, passkeyId }` or `{ verified: false }`: a signed-in account proves a passkey again to unwrap
  its key with that passkey's PRF output (which stays in the browser).
- `/encryption-state-read`: `readEncryptionState(database, { accountId })` → `{ accountId, setUp, generation,
recoveryPhraseMadeAt, passkeys: { passkeyId, authenticationMethodId, createdAt, prf, opensData }[] }` for the
  Encryption area. `/account-stored-data`: `ACCOUNT_STORED_DATA` (`StoredData[]`: every piece the account system
  stores and how, `end-to-end`, `server` or `none` with its reason), made from `ACCOUNT_FIELD_REGISTRY` with the
  words of `ACCOUNT_WORDS.fieldReason`, so the list and the columns' protection have one source.
  `/registry-stored-data`: `registryStoredData(registry, { columns, labels, reasons, reasonLabels })` makes such a
  list from any application's field registry (encrypted columns grouped by `columns` into labeled pieces, readable
  ones one piece per reason; throws on anything without words). `not-yet` stays for applications whose encryption
  hasn't landed.
- **The routes, for pages and programs alike:** `/key-route-answer`: `answerKeyRoute(request, { server, path, origins,
cookieNames?, clientAddress, applicationIdentifier?, now? })` answers every path of `KEY_ROUTE_PATHS` under
  `/api/`: `passkey/registration/start|complete`, `passkey/authentication/start|complete` (Sign In With a Passkey
  for programs: it answers the Access token, or the next step when Required methods remain), `passkey/delete`,
  `account/key/create`, `account/key/wrap/add|delete`, `account/key/recovery/set`, `account/public-key/read`
  (without `identifier`: the caller's own), `access/key/set` (the calling Access's own public keys, an artificial
  intelligence's only, `account-key` create; setting them again replaces them, and touches nothing of the account's;
  answers `{ set: true, accessId }`), `access/self/read` (the caller's own Access as its token says: `{ accessId,
accountId, applicationIdentifier, type, createdAt, expiresAt }`, never a secret; any Access that may do Actions), and
  `account/key/…` of `ACCOUNT_KEY_PATHS` (read, device-share, the passkey that opens the data), which it hands to
  `answerAccountKey`. The Access is `readCallerAccess`'s: a Bearer token of the site's own Application or of any of
  its sub-Applications (a domain's product: `calendar`), else the site's own session cookie, which needs an Origin
  among `origins` (a GET read without one is the site's own page); a token of an Application outside that tree is
  no Access (401), and a `noAction` one (`client_credentials`) is refused everywhere (403). Each route checks its way
  with `may` in the Access's own Application (a product's for its token: Actions `passkey` create and delete, after a
  recent Authentication; `account-key` create, read, write, delete). A product's token reaches only
  `access/key/set`, `access/self/read`, `account/public-key/read` and `ACCOUNT_KEY_PATHS`: every route that changes
  the account's keys, wraps or passkeys answers it 403 `authorization`, whatever the product declares. Answers `{ status: "done", result }` (200) or `{ status: "refused", reason,
retryAfterSeconds? }`: 400 input, 401 access, 403 not allowed, 404 no route, 429 with `Retry-After`, 422 otherwise;
  `private, no-store`. A site mounts one catch-all per prefix (`src/app/api/[...path]/route.ts`, or one per route).

**For the domain's products** (`calendar.<domain>`, `credentials.<domain>`): the keys stay on the account site. A
product keeps no root secret, account server or database for them: its pages call the account site's key routes on
the same branch, cross-origin, with the browser's cookies (the `answerSession` model: simple requests only, GET or a
POST with a plain-text JSON body, so no preflight, which Vercel's protection would refuse).

- `/product-origins`: `productOrigins(accountOrigin, ["calendar", "credentials"])` → the products' exact origins on
  the account site's branch (`development.account.sharadox.com` → `development.calendar.sharadox.com`, …): never
  another branch's, never a wildcard, so production never trusts a preview. The account site passes
  `[accountOrigin, ...productOrigins(…)]` as `origins` to `answerKeyRoute` / `answerAccountKey`, and the same
  products to its relying party: `passkeyRelyingParty({ address: accountOrigin, name, origins: productOrigins(…) })`
  (`/passkey-relying-party`: the rp id is the registrable domain, `sharadox.com`, so the account site's passkeys work
  on every product, and the ceremony, which runs on the product's page, verifies with the product's origin).
- `/account-key-answer`: `answerAccountKey(request, { server, path, origins, cookieNames?, applicationIdentifier,
parentApplicationIdentifier, clientAddress, now? })`, mounted on the account site at
  `src/app/api/account/key/[...path]/route.ts` (as `GET` and `POST`; `answerKeyRoute` also hands it these paths),
  serving `ACCOUNT_KEY_PATHS`: `read` (GET: `{ accountId, accessId, key }`), `device-share/create` (POST `{ share }`),
  `device-share/read` (GET), `passkey/authentication/start` (POST `{ passkeyId? }` → `{ options }`) and
  `passkey/authentication/verify` (POST `{ response }` → `{ passkeyId }`). Refused in order 401, 404, 405 (with
  `Allow`), 400; a POST from an origin off the list, or with the cookie and no Origin, is refused (403); then the
  Access must be allowed the `account-key` Action (`may`, 403 with its reason): `read` for `read`,
  `device-share/read` and the passkey routes, `create` for `device-share/create`, in the Access's own Application
  (the account site's for its session cookie; the product's for a Bearer token of the product, so **a product
  declares `account-key` with `create` and `read`**, permitted by its Index Role, for its agents' and programs'
  Accesses; an Access narrowed to other Authorizations, or under a Role prohibiting it, gets nothing). CORS with
  credentials only for a listed origin; answers `private, no-store`. On the account site, `applicationIdentifier` and
  `parentApplicationIdentifier` are both its own Application.
- **Sharing with someone, from a product's page:** resolve the Identifier the person typed (or a member's account
  id) to the account to share with through the account site's `GET /api/account/public-key/read?identifier=<identifier>`
  (or `?account=<account id>`, a UUID, else 400; never both) on the same branch,
  with the browser's cookies (`fetch(url, { credentials: "include" })`: a simple request, no preflight; the product's
  origin is in `origins`, so it gets CORS; any other origin with the cookie is refused, 403). The answer is
  `{ status: "done", result: { publicKey: { accountId, identifier, generation, encryptionPublicKey, signingPublicKey,
fingerprint } | null } }` (null: nobody has it or that account has no keys, alike; never a Name), or 429 with
  `Retry-After` past the caller's `publicKeyReadsPerAccount` (both lookups count). Show the Identifier and the
  fingerprint, then share to `{ kind: "account", identifier: accountId }`. Without either parameter it answers the
  caller's own keys, unlimited.
- `/access-caller-read`: `readCallerAccess(request, { database, applicationIdentifier, parentApplicationIdentifier,
cookieNames?, now? })` → `{ access: Access | null, cookie }`: a Bearer token of `applicationIdentifier`, else the
  session cookie's sign-ins of `parentApplicationIdentifier` (the account chosen in `current`, else the newest).
- `/account-key-unlock` (browser): `unlockAccountKey({ method: "passkey" | "recovery-phrase" | "device", phrase?,
keepUnlocked?, origin, token?, fetch? })`, where `origin` is the account site's
  (`accountSiteAddress(location.origin)`), → `{ identifier, keypairs }`: exactly the identity
  `createFolderClient({ identity: { kind: "account", identifier, keypairs } })` takes. `identifier` is the account's
  id, the folder identity's identifier for accounts: stable, so renaming an Identifier never breaks a wrap. The
  private keys are checked against the public ones. `lockAccountKey({ origin })` forgets this device; failures throw
  `AccountKeyUnlockError` with `reason` `access` | `not-set-up` | `passkey` | `phrase` | `device` | `refused`. It
  uses `@sharadox/end-to-end-encryption-web-library` (account-key, passkey-key, recovery-phrase, device-key,
  device-store).
- `/encryption-unlock`: `EncryptionUnlock({ locale, applicationOrigin, onUnlock(result) })`, the "Your Data Is
  Locked" screen of a product: it asks the account site on the same branch; a device kept unlocked opens at once;
  else Unlock With a Passkey, Use Your Recovery Phrase (24 boxes; a pasted phrase fills them), Keep This Device
  Unlocked, and the plain warning that losing every passkey and the phrase loses the data. A passkey the passkey app
  couldn't use (`passkey`) opens the recovery phrase at once, saying why there with an Account Settings button; a
  closed ceremony (`canceled`, the browser's `NotAllowedError`) says nothing; without keys, Set Up
  Encryption in the account site's Encryption area (`/account-site-address`: `accountSiteAddress(origin)` →
  `<prefix>account.<domain>`). A site on another domain that serves `answerAccountKey` itself with its own cookies
  (application.micaelpires.com, signed in with the Sharadox Account) passes `keyOrigin` (its own origin: where
  `/api/account/key/…` is asked) and `accountOrigin` (the account site on the paired branch,
  `https://development.account.sharadox.com`, for Set Up Encryption and Account Settings); by default both are
  `accountSiteAddress(applicationOrigin)`. A passkey only works where its relying party (the registrable domain) is:
  the site's own key routes need a passkey of its own domain, the recovery phrase and this device work everywhere.
- `/route-answer`: `routeResponse`, `done`, `refused`, `ROUTE_STATUS`, `corsHeaders`, `readRouteBody`,
  `readRouteTexts`, the pieces both answers share.

What the account site passes: `origins` (its own origin and `productOrigins`), `cookieNames` (its session cookies),
and `relyingParty` with the products' origins. What a product does: render `EncryptionUnlock` (or call
`unlockAccountKey` with `accountSiteAddress(location.origin)`), then `createFolderClient`.

For tests: `/test-passkey` (`createTestPasskey(algorithm?)`: a software authenticator, P-256 (`"es256"`, the default)
or post-quantum `"ml-dsa-44"`, `"ml-dsa-65"`, `"ml-dsa-87"`, whose attestations and assertions are built byte for
byte, `registerTestPasskey(server, accountId, { prf?, algorithm?, … })`, `TEST_RELYING_PARTY`, `encodeCbor`),
`/test-account-key` (`TEST_ACCOUNT_KEY`, `TEST_ACCOUNT_SETUP`, `testSealed`).

## Punishments

- `/punishment`: `createPunishment`, `deletePunishment` (its issued Punishments go too), `addPunishmentRole`,
  `removePunishmentRole` (each `{ actorAccountId, applicationId, … }`), `listPunishments(database, { applicationId })`
  → `{ id, identifier, roleIdentifiers }[]`. A Punishment has no type: what it does is the Roles it gives while issued
  and in force.
- `/rule`: `defineRule(database, { actorAccountId, applicationId, identifier, punishments?: { identifier, seconds }[] })`
  (each the Application's own Punishment, once; `seconds`: how long once issued; null: permanent; with `punishments`
  the Rule carries exactly those), `setRulePunishment({ …, ruleIdentifier, punishmentIdentifier, seconds })`,
  `deleteRulePunishment`, `deleteRule`, `listRules` → `{ id, identifier, punishments }[]`. Refusals: `owner`,
  `defined-identifier-invalid`, `duration-invalid`, `punishment-invalid`, `none`.
- `/punishment-issue`: `issuePunishment(server, { actorAccountId, ruleId, accountId, now? })` → `{ issued: true,
punishments: { issuedPunishmentId, punishmentIdentifier, endsAt }[], deliver }` (every Punishment the Rule carries) or
  refused (`owner`, `none`, `punishment`: the Rule carries none). Each holds the account's Identifier and Emails, so a
  new account can't take them back; changing the Identifier moves them all to the new one.
- `/punishment-lift`: `liftPunishment(server, { actorAccountId, issuedPunishmentId })` (deleted, with its reviews).
- `/punishment-list`: `activeIssuedPunishments(database, { accountId, applicationId?, now? })` → `{ issuedPunishmentId,
applicationIdentifier, punishmentIdentifier, ruleIdentifier, roleIdentifiers, createdAt, endsAt, reviewCount }[]`;
  `listIssuedPunishments(database, { actorAccountId, applicationId })` (owner only). `BAN_ROLE` and `BAN_PUNISHMENT`
  (both `ban`, `/account-application`) are only what the server's Application is set up with: nothing treats them
  apart; what an account under a Ban may do is decided by `may`, like any Role's Prohibitions.
- `/way-answer-list`: `listWayAnswers(database, { access, applicationIdentifier, now? })` → `{ actionIdentifier, way,
allowed, reason? }[]`: what `may` answers for every way of every Action of the Application, in a few queries (the
  same checks, in `listActions` order). For screens that disable what the account may not do, and the API operation that
  tells programs (the `authorization` Action's `read` way, among `BAN_EXCEPTIONS`).
- `/punishment-review`: `requestPunishmentReview(database, { accountId, issuedPunishmentId, statement })`
  (`PUNISHMENT_REVIEW_LIMIT` 2, `PUNISHMENT_REVIEW_STATEMENT_MAXIMUM_LENGTH`), `listPunishmentReviews(database, {
actorAccountId })`. `/punishment-review-decide`: `decidePunishmentReview(database, { actorAccountId,
punishmentReviewId, outcome: "upheld" | "lifted" })` (lifted: the issued Punishment is deleted).
- `/punishment-description`: `describePunishments(punishments, locale, name?)` ("Ban for 7 days", "Permanent Ban"),
  `punishmentWord(words, identifier, locale, applicationIdentifier?)`.

## Paging

Every list is read a page at a time, never whole: `listAccesses`, `listApplicationAccounts`, `listAuthenticationMethods`
(`type: "email" | "authenticator-application"` for one type), `listApplicationCommunications`,
`listCommunicationSettings`, `listAccountRoles`, `listOwnedApplications`, `listActions`, `listApplicationRoles`,
`listRoleMembers` (new: a Role's accounts given by hand, owner only), `listPunishments`, `listRules`,
`listIssuedPunishments`, `listPunishmentReviews` and `listApplicationAddresses` take `{ cursor?, limit? }` beside their
input and return `Page<Item>` (`/page/type`): `{ items, nextCursor }`, `nextCursor` null after the last page. A page holds
100 items (`PAGE_SIZE`) unless `limit` asks for fewer; a `limit` outside 1–100 or a cursor that isn't the list's throws
`PageInputError` (`reason: "limit" | "cursor"`; check a caller's cursor first with `isCursor`). The cursor is opaque
(base64url of the last item's order keys); each list keeps its order (newest first, or by identifier), with the
UUIDv7 id last so it never ties, and times exactly as Postgres keeps them. `/page` also has `readPage(query, keys,
input)` for any Kysely query and `readEveryPage(read)` for what truly needs a whole list (an export, the methods that
confirm it's you). Not paged: an Application's languages (never more than the system knows), and the small lists
inside one item (a Role's links to ways, a Rule's Punishments, an Access's Actions, a Communication's Emails).
`countUnreadApplicationCommunications(database, { accountId, applicationId })` gives the bell's badge whatever page
it shows.

On screen every list shows its first page and loads the next as its end scrolls near: `usePagedList(page, readPage,
identify)` (`/paged-list`) → `{ items, loading, complete, sentinel }` (`complete`: every page there) (a refreshed first page keeps the pages after it), with
`PageSentinel` (`/page-sentinel`, an IntersectionObserver mark) at the list's end and a skeleton shaped like the list's
cards while a page is on its way. Each list component takes its first page as a `Promise<Page<Item>>` and a server
action for the next: `readAccessPage`, `readApplicationAccountPage`, `readEmailPage`,
`readAuthenticatorApplicationPage`, `readCommunicationPage`, `readCommunicationSettingPage`, `readAccountRolePage`,
`readRulePage`, `readPunishmentReviewPage`, `readApplicationPage`; an Application's parts take `readActionPage`,
`readRolePage`, `readRoleMemberPage`, `readPunishmentPage`, `readRulePage`, `readIssuedPunishmentPage`,
`readReturnAddressPage` (`{ applicationId, cursor }`), and the parts that choose from another list (a Role's ways, a
Punishment's Roles, a Rule's Punishments) choose from what is loaded of it.

## Building blocks

`/one-time-code` (`createOneTimeCode`, `hashOneTimeCode`, `matchesOneTimeCode`), `/totp` (`createTotpSecret`,
`totpCode`, `verifyTotp`, `totpUri`), `/base-32`, `/secret-derive` (`deriveSecret`, HKDF-SHA-256),
`/secret-encrypt` (`encryptSecret`, `decryptSecret`), `/file-key`,
`/file-storage/type` (`put`, `get`, `copy`, `remove`, `list(prefix)` → `{ key, lastModified, byteSize }[]`,
`createUploadAddress`, `createReadAddress`), `/memory-file-storage`
(`createMemoryFileStorage({ now? })`), `/amazon-s3-file-storage` (`createAmazonS3FileStorage({ bucket, region?,
roleArn? })`, `amazonS3FileStorageFromEnvironment`, `fileStorageBranch`), `/email-channel` (`createEmailChannel({
sender, from, design, siteAddress, logos? })` → `ContactChannel { send, communicate }`; Communications: `contact-added`,
`inactivity-warning`, `punishment-issued`, `punishment-review-decided`, `punishment-lifted`).

For unit tests only (never a deployment): `/test-database` `createTestAccountDatabase()` (encrypted with
`TEST_FIELD_KEYRING`, field-encryption-web-library's fixed public test keys, which `/test-server`'s server and
`createTestAccount` use too), `/test-plain-database` `createPlainTestAccountDatabase()` and
`createPlainTestAccount(database, identifier)` (a database and an account as they were before `0020-field-encryption`,
for testing migrations over existing data; type `PlainAccountServerDatabase`), `/test-stored-value` `readTestNames`,
`readTestIdentifiers`, `readTestEmails`, `readTestStatements` (every stored value of a column, opened, sorted), `/test-server`
`createTestServer()` → `{ server, codes, communications, close }` (Application `example` on `development`), `/test-account`
`createTestAccount(database, identifier, { keyring? })`, `/test-application` `createTestApplication(database, ownerAccountId)`,
`/test-application` `createTestAction(database, { applicationId, identifier, ways?, requiring? })`, `/test-rule`
`createTestRule(database, { applicationId, identifier, punishment?, seconds? })` (the Punishment and its same-named Role
made when missing), `issueTestPunishment`, `/test-file`
`createTestFile(server, { applicationId, branch?, accountId? })`, `/test-image` `createTestImage(format)`,
`/test-solution` `createTestSolution(server)`, `/test-authentication` `signInByEmail({ server, codes }, address)`.
Preview accounts go through `prepareAccountSystem`'s `previewAccounts`, made on development branches only, and a
sub-Application's through `setUpSubApplication`'s `previewAccounts`, with their Roles there.

## Screens (React, for every company's site)

The account's interface, rendered by the site's thin routes: a company brings only its look (`AccountTheme`), its
words for its own identifiers and its server actions (passed as props; each answers `ScreenAnswer` from
`/screen-action/type`, `null` once done or `{ reason, retryAfterSeconds? }`). The generic screen helpers live in
`@sharadox/interface-web-library` (`screen-action`, `optimistic-list`, `page`, `paged-list`, `page-sentinel`,
`editable-field`, `identifier-words`), so every application uses them; this library's modules of the same names
re-export them, `useScreenAction(locale)` and `EditablePanel({ locale, way?, … })` with the account system's words and
its `WayButton`, so nothing that imports them from here changes. The rules every screen follows:

- **Speed:** nothing awaits all the data. Data props are unawaited Promises (`Promise<T>`), each read inside its own
  `Suspense`; the fallback is the real card without the data (labels and buttons at once, a value skeleton the size
  of each value, everything disabled). Dates are ISO strings.
- **Instant changes:** a change shows at once with a loader on the thing, and goes back if the server refuses;
  every result is a toast (`useScreenAction`), so the site wraps the screens in the interface's
  `ToastProvider`.
- **Words:** English and European Portuguese (`ACCOUNT_WORDS`, `say`, `explainRefusal`: `unavailable` when sending
  is paused, `unconfirmed` when a bot check couldn't confirm a person), Title Case for labels,
  buttons and headings. Rules, Actions, Roles, Punishments and Communications are
  identifiers: their words come from the Application as an `IdentifierWords` dictionary (`/identifier-words/type`:
  `"<application identifier>.<identifier>"` or `"<identifier>"` → words, matched without regard to case;
  `identifierWord(words, identifier, applicationIdentifier?)`; `accountIdentifierWords(locale, applicationIdentifier?)`
  gives the account system's own Actions, ways, Roles, Communications and the Ban Punishment in English and Portuguese).

### Authentication: `/<locale>/authentication` (on `account.<domain>`)

- `AuthenticationScreen({ locale, returnAddress, rulesHref?, challenge, start, startAction?, requestCode, prove,
complete, identifierAvailability, createAccount })`: the one place for every Authentication. Signed out: "Identifier" or
  "Email" to pick, then the field. Then the Authentication Methods of the view (`rule` "all": every one, each its own
  card; "any": the same, every one at once, any one of them enough: nothing to open first): an Email card sends its code only on Send Code, then the code goes
  in a dialog of 6 boxes with its expiry (10 minutes) and the wait before a new code (60 seconds) counted down; an
  Authenticator Application takes a code without sending. Step "create-account": Name and Identifier (availability
  checked live), stored only once both are valid. Step "complete": `complete`, then back to `returnAddress`
  (`goToReturnAddress`). Sign In
  and Create Account show an unchecked "Delete this Access after 30 days" box, sent as `deleteAfterThirtyDays`. With
  `startAction` (an Action's Authentication, `startActionAuthentication`): it starts in the browser (it needs a
  solution), no pick buttons and no box; refused, the card says why with Try Again. Keep `startAction` the same
  function between renders. The actions mirror the server
  functions with ISO dates (`AuthenticationScreenActions` at `/authentication-screen/type`); the token never
  reaches the browser (the site sets the cookie in `complete`/`createAccount`; a null `expiresAt` takes the longest
  cookie lifetime browsers keep, 400 days). Every action takes its own `solution`.
  `authenticationScreenView(view)` (`/authentication-screen-view`, server) converts an `AuthenticationView`. Proof of
  work is solved in the background from the person's first touch, click, key or focus on the page, or the first step
  asking for a solution, never while the page only loads (each challenge is a server action, which wakes the form's
  bot check, and the work keeps the processor busy) (`useSolutions(challenge, { ready? })`, `/solution-prepare`:
  `SOLUTIONS_READY` 3 kept ready, each renewed after `CHALLENGE_RENEWAL_SECONDS`), so the `challenge` action must
  return a new `issueChallenge(server)` on every call.
- `AuthenticationScreenFallback({ locale, onPick?, passkey?, onPasskey?, passkeyPending? })`
  (`/authentication-screen-fallback`): the sign-in screen's first view (its heading, then Identifier or Email, and
  Sign In With a Passkey with `passkey`: pass it whenever the screen gets `startPasskey`), which `AuthenticationScreen` draws itself. Pass it, without
  `onPick`, as the `Suspense` fallback around the screen: its buttons are disabled and it holds the screen's exact
  size, so nothing below (the footer) moves when the screen streams in.

  ```tsx
  <Suspense fallback={<AuthenticationScreenFallback locale={locale} passkey />}>
    <Authentication locale={locale} searchParams={searchParams} />
  </Suspense>
  ```

- `goToReturnAddress(address, router, place?)` (`/return-address-go`, browser): goes to a return address after
  signing in, creating or adding an account: this site's own path through the client router (`replace`, then
  `refresh`), another site of the domain (an application, the main site) as a plain navigation from the start
  (`location.replace`), never the router, whose first try fetches that site's page data across origins and is refused
  by CORS. `ReturnAddressJump({ address })` (`/return-address-jump`, client) does it at once for someone already
  signed in who opens the sign-in page: render it in place of a `redirect()` (inside a `Suspense`, the browser's router
  would follow the redirect across origins).
- **Passkeys:** with `startPasskey({ solution }) → { status: "started", view } | refusal` the screen shows "Sign In With
  a Passkey" (no Identifier needed: `startAuthentication` with `identification: { type: "passkey" }`, giving
  `view.passkeyOptions`); every passkey among an identified account's methods is a card with Use Passkey, which asks
  `startAuthenticationPasskey(server, { ticket, reference, clientAddress, solution })` (`/authentication-passkey-start`)
  for its options; `prove` takes the device's `response` in place of a `code`. `onPasskeyUnlock(prfOutput, accountId)`
  gets the PRF output in the browser, to open the account key at once: it is never sent. Required methods, proof of
  work, rate limits and decoys work as for every other method.
- `CodeDialog({ locale, open, onClose, title, text, onSubmit, expiresAt?, resendAt?, onResend? })`, `useCountdown(until)`
  and `formatClock(seconds)` (`/account-countdown`).

### Account Settings: `/<locale>` (on `account.<domain>`)

- Layout: `accountAreas({ locale })` (Profile at `/<locale>`; Authentication `/authentication-methods` (Emails,
  Passkeys, Authenticator Applications), Encryption `/encryption` (`encryption-keys`, `encryption-passkeys`,
  `stored-data`), Access `/access`, Communications `/communications`, Applications `/applications`, Punishments `/punishments`, Data `/data`
  under it; each area has a `description` saying what it is, shown under its title),
  `accountSectionPath(locale, area, section?)`, `accountAreaOfPath(path)`, `isAccountSection(area, section)`,
  `accountAuthenticationPath(locale, returnAddress?)`, `accountAddPath(locale, returnAddress?)` (Add Account:
  `?add`, `ADD_ACCOUNT`, which signs in another account while one already is), `CHOOSE_ACCOUNT`; `AccountShell({ locale, areas })` (in a
  layout: the areas across the top, a sticky side menu that glides to each section and marks the one being read) and
  `AccountSection({ id, title, description, hideTitle?, read? })` (`description` is required: every section says what
  it is, in plain words, from `ACCOUNT_WORDS.sectionText`; `read`: the way that reads its content; a notice takes its
  place when the account may not). A titled `IdentifierList` needs its `description` too. The words of every area and
  section are `ACCOUNT_WORDS.areaText` and `ACCOUNT_WORDS.sectionText`; a unit test runs interface-web-library's
  `checkHeadingDescriptions` over the source so no titled card, section or list goes without one.
- **Profile:** `AvatarCard({ locale, account: Promise<{ name, avatarUrl }>, changeAvatar(form /* "avatar" file */),
removeAvatar() })` (PNG, JPEG, GIF, WebP, AVIF or SVG, shown as uploaded; the site's `changeAvatar` passes the file's
  `name` as `fileName` and its `type` as `contentType` to `setAvatar`); `NameCard({ locale, name: Promise<string>,
changeName(name) })`; `IdentifierCard({ locale, identifier: Promise<string>, identifierAvailability(value),
setAccountIdentifier(value) })` (copy button, live availability); `LanguageCard({ locale, language: Promise<{ language,
languages }>, changeLanguage(language) })` (the account's one language for everything sent to it, chosen among
  the current Application's; `languageName(identifier, locale)`); `RoleList({ locale, roles:
Promise<Page<AccountRole>>, readAccountRolePage, words })` (the account's Roles in each Application; never the Index one).
- **Authentication:** `EmailList({ locale, emails: Promise<Page<ListedEmail>>, readEmailPage, challenge, requestEmail({ address, solution
}) → { status: "sent", contactId, expiresAt, resendAt } | refusal, confirmEmail({ contactId, code, required }),
removeEmail(contactId), setRequired({ authenticationMethodId, required }) })` (the last Email's Remove is disabled, with the tip "You Must Keep at Least One Contact Authentication Method");
  `AuthenticatorApplicationList({ locale, authenticatorApplications: Promise<Page<{ authenticationMethodId, required,
createdAt }>>, readAuthenticatorApplicationPage, startAuthenticatorApplication() → { ticket, uri, secret } | refusal,
confirmAuthenticatorApplication({ ticket, code, required }), removeAuthenticatorApplication(id), setRequired })`
  `PasskeyPanel({ locale, passkeys: Promise<Page<ListedPasskey>>, readPasskeyPage, startPasskeyRegistration() → {
options } | refusal, completePasskeyRegistration({ response, required }), deletePasskey(authenticationMethodId),
setRequired, onPasskeyAdded?(prfOutput) })` (`/passkey-panel`; Add Passkey runs the browser's ceremony, each passkey
  says whether it can open encrypted data, Delete asks first; optimistic with rollback);
  (QR code from `QrCode({ value, label })`, `/qr-code`, which re-exports `@sharadox/qr-code-web-library/qr-code`, the key with a copy button). Each method one card with a
  Required switch and Remove.
- **Encryption:** `EncryptionPanel({ locale, applicationName, state: Promise<EncryptionScreenState>, encryption?,
readAccountKey, createAccountKey, setAccountKeyRecovery, addAccountKeyPasskeyWrap, startPasskeyUnlock,
verifyPasskeyUnlock, onUnlock?, onLock? })` (`/encryption-panel`, types at `/encryption-panel/type`): the keys'
  state (set up or not, generation, the phrase's date, locked or unlocked on this device), Set Up Encryption, Unlock
  With a Passkey, Use the Recovery Phrase, New Recovery Phrase, Lock, and each passkey's "Let It Open Your Data". The
  cryptography is `@sharadox/end-to-end-encryption-web-library`'s own (`encryption`, `EncryptionFunctions`, replaces
  it, for tests). `RecoveryPhraseDialog({ locale, applicationName, open,
phrase, onSave, onClose })` (`/recovery-phrase-dialog`): the warning with the Application's name, "I Understand That
  <Name> Can't Recover My Data", the words (copy, download as a text file), then three of them typed back before
  saving. `StoredDataList({ locale, applicationName, fields? })` (`/stored-data-list`): what is stored, field by field,
  in three groups (end-to-end, encrypted by the server, not encrypted) with why. Words: `sayNamed(words, locale, name)`
  (`/account-words`) puts the Application's name in.
- **Access:** `AccessPanel({ locale, accesses: Promise<Page<ListedAccessView>>, readAccessPage, words, deleteAccess(accessId),
deleteAllAccesses() })` (its type as a label, edited with Edit, Save and Cancel (`setAccessType`, asking for a recent Authentication), Delete beside Edit in one group of actions, centered on the card, its Access ID with a copy button and what it is for (an agent registers its keys with it, a person shares a folder with it), creation date, expiration, "Current", Sign Out of All; the details are one grid of labels and values per card, so no
  pair reflows on its own, and on a phone every label sits above its value); `AccessCreatePanel({ locale,
actions: Promise<{ applicationIdentifier, actionIdentifier, way }[]>, words, createAccess({ type, applicationIdentifier,
authorizations: { actionIdentifier, way }[], expiresAt: string | null }) → { status: "created", token } | refusal })`
  (its type first, any of the three with no default (refused here, `access-type`, until one is chosen), then the Access's one Application, then its specific Authorizations (Action · way) or none, no expiration or a date and time; the token shown once with
  a copy button).
- **Communications:** `CommunicationInbox({ locale, communications: Promise<Page<{ id, identifier, createdAt, readAt }>>, readCommunicationPage,
words, markRead(ids), deleteCommunication(id) })`; `CommunicationList({ locale, communications:
Promise<Page<CommunicationView>>, readCommunicationSettingPage, words, setCommunication({ identifier, enabled, type: "application" } | { …, type:
"contact", contactId }), groups?: { title, description, identifiers }[], descriptions?: IdentifierWords })` (grouped by
  category, one card each: the site's `groups` in order, then the account's own under Your Account, then Other
  Communications for the rest; each Communication its own row with its name, one line saying what it is
  (`descriptions`, the account's own built in: `ACCOUNT_WORDS.communicationDescription`) and its switches: one for the
  Application and one per Email, for the types each goes on; Authentication Codes locked on; the site passes
  `listCommunicationSettings`). Each card is a grid: a header row names the columns once (In This Application, then
  each Email: "Email" with its address on one line below, cut with an ellipsis, and the full address in a tip that
  names the column), each row holds a switch per column named after the Communication and the column ("Quotation Sent:
  ana@example.com"); on a phone two compact switches with short words (Application, Email), and with several Emails a
  select (Email Shown) chooses which column shows. A category with nothing in it shows no card (a site leaves
  out of `communications` what an account can't get, as a client the team's).
- **Application Accounts:** `ApplicationAccountList({ locale, applicationAccounts: Promise<Page<ListedApplicationAccount>>, readApplicationAccountPage,
deleteApplicationAccount(applicationId) })` (Delete asks first; none for the hosting Application).
- **Applications:** `ApplicationList({ locale, applications: Promise<Page<ApplicationDetail>>, readApplicationPage, words, createApplication(identifier),
deleteApplication(applicationId), …ApplicationActions })` (`/application-list/type`: Actions with their ways
  and each way's Authentication, Roles with a Permission, a Prohibition or neither per Action · way and the accounts
  given them, Punishments with the Roles they give, Rules with their Punishments and durations, the Punishments it
  issued (issue by Identifier and Rule, lift), its languages, return addresses, the secret shown once), built from
  `ApplicationDetailPanel`, `ApplicationActionList`, `ApplicationRoleList`,
  `RoleActionList`, `RoleMemberList`, `ApplicationPunishmentList`, `ApplicationRuleList`,
  `ApplicationIssuedPunishmentList`, `ApplicationLanguageList`, `ApplicationAddressList`,
  `ApplicationSecretCard`, `IdentifierList` (`/identifier-list`) and `useOptimisticList(base, identify)` (`/optimistic-list`).
  Add is never silent: a value the list's check refuses stays with the refusal on its field and as a notification
  (one already listed where the server would change nothing or redefine it: Actions and Rules "taken", return
  addresses, languages and Role accounts `listed`), and the server's refusal (a Role, Punishment or Application
  identifier taken) brings the form back as typed with it on the field: `IdentifierList`'s `onAdd` may answer the
  refusal's words, which `useListAdd(locale)` (`/list-add`) gives:
  `listAdd((send) => list.add(item, send), () => createRole(…), ACCOUNT_WORDS.common.added)` → `Promise<words | null>`;
  `PunishmentReviewList({ locale, punishmentReviews: Promise<Page<PunishmentReviewView>>, readPunishmentReviewPage, words, decidePunishmentReview({
punishmentReviewId, outcome: "upheld" | "lifted" }) })`.
- **Data:** `DownloadPanel({ locale, href })` (the interface's primary `Button`, a plain download link); `AccountDeleteCard({ locale, identifier: Promise<string>,
deleteAccount() })` (the Identifier typed to confirm; the Applications it owns go too).
- **Punishments:** `AccountPunishmentList({ locale, punishments: Promise<AccountPunishmentView[]>, words,
requestPunishmentReview({ issuedPunishmentId, statement }) })`: the account's Punishments in force, each with its Rule,
  the Punishment, a countdown to its end (or Permanent) and "Ask for a Punishment Review" (two at most).
- **What the account may do:** `WayRefusalProvider({ locale, answers: Promise<WayAnswer[] | null>, children })` (the
  page computes `listWayAnswers` on the server) gives every control below it what the account may not do:
  `WayButton` (`Button` with `way: { action, way }`, and an optional `reason` of its own to be disabled, said in its tip), `WaySwitch`, `WayTip` (any control and its refusal) and
  `useWayRefusal(way)` → `{ disabled, refusal? }` disable themselves up front with a tip saying why (a Prohibition,
  or no Permission; a way that asks for a recent Authentication stays enabled); `WayGate({ way, children })` and
  `AccountSection`'s `read` put a short notice where content the account may not read would be. Every list and card
  passes its ways (`IdentifierList`'s `addWay`, `deleteWay`; `EditablePanel`'s `way`). The server still refuses
  every operation with `may`; this is a courtesy.
- Pieces: `EditablePanel` (`/editable-field`), `AccountAvatar({ name, avatarUrl, size?, preview?, empty? })` (`empty`: what shows without a picture in place of the initials; a new picture crossfades in over the old, 250 ms, at once with reduced motion; `preview`: the account in use's own, showing a picture just chosen, `setAvatarPreview` / `useAvatarPreview` in `/avatar-preview`, everywhere at the same moment), `formatAccountTime(iso,
locale)`, `AccountTheme({ theme })`.

### Navigation, Rules, Sign In with an Application

- An account under a Ban (or any Prohibition) uses the same pages and navigation as any other: a section it may not
  read shows a notice, a control it may not use is disabled with a tip. The Punishments area (`/<locale>/punishments`)
  is where every account sees its Punishments and asks for Punishment Reviews.
- `AccountButton({ locale, href, signedIn: Promise<boolean>, returnHere? })`: "Sign In" ("Iniciar Sessão"), before the site's main action button,
  only when signed out; with `returnHere`, its link carries this page's whole address (path and query) as `return`
  (`usePageAddress()`, `/page-address`; `withReturn(href, here)`), so signing in comes back here. `AccountMenu({ locale, accounts: Promise<SignedInAccounts | null>, words, settingsHref,
addAccountHref, switchAccount(form), signOut(form) })`: the Avatar to the right of the main action button, in the Sign In button's box (the interface's secondary Button at the bar's `--interface-button-height`, its outline kept around the picture, the account icon without one, active while open; the bell's and its icons 14 px), opening
  Account Settings, the other accounts of this browser to switch to, Add Account, Sign Out, Sign Out of All Accounts (only with more than one account signed in)
  and the account's Roles (never the Index one); forms post `account` (empty: every account). `AccountMenuWaiting({ locale })`
  is its waiting circle alone.
  `CommunicationBell({ locale, unread: Promise<number>, words, load, markRead(ids?), deleteCommunication(id),
inboxHref })`: one bell from the start, so opened while `unread` is still on its way it stays open as the count
  comes in.
- **On the domain's other sites** (the company's main site, one sign-in for the whole domain):
  `RemoteAccountButton({ locale, address })` and `RemoteAccountBar({ locale, address, words })` (`/remote-account`)
  are the same Sign In button, bell and Avatar menu, read from the account site at `address` (its origin on the same
  branch) with the browser's cookies, and every change sent to it: `REMOTE_ACCOUNT_PATH` lists its session routes
  (`/api/session/read`, `/account/switch`, `/sign-out`, `/communication/list`, `/read`, `/delete`; changes are POSTs
  of JSON as plain text, so no preflight). The account site answers them with `answerSession(request, origins,
answer)` (`/session-answer`): CORS with credentials only for the exact `origins` (the domain's sites on the same
  environment), changes only from them, 403 otherwise, never cached. Signing out or switching accounts there reads the
  site's page again (`router.refresh()`, dropping the pages the browser keeps), so nothing drawn for the account before
  stays on screen.
  Rendered on the server (and while hydrating) they ask nothing and wait on nothing: the Avatar's waiting circle, no
  bell, no button, and the render ends (a per-request page's response never stays open); the browser reads the
  session right after hydration, with the same first markup (no mismatch).
- `RuleList({ locale, applicationIdentifier, rules: Promise<Page<{ id, identifier, punishments }>>, readRulePage, words })`: the public
  Rules of an Application with their Punishments (`describePunishments(punishments, locale)`,
  `/punishment-description`: "No Punishment" / "Sem Punição", or each joined by " · ").
- `AuthorizationScreen({ locale, request: Promise<{ applicationIdentifier, returnHost, account: { name, identifier,
avatarUrl } }>, words, proceed(), cancel(), addAccountHref })`: Sign In with an Application, which account and what
  Application, Continue or Cancel (`{ status: "leave", address }` sends the page there).

## License

Licença Sharadox de Código Aberto (Sharadox Open Source License), versão 0.2.0. See [LICENSE.md](LICENSE.md): the
[Portuguese text](source/license/portuguese.md) is the binding one, the [English translation](source/license/english.md)
is for convenience. Versions up to 0.5.2 were published under version 0.1.0 of the same license.
