# Changelog

What changed in each version of `@sharadox/account-web-library`, newest first.

## 0.48.0

ApplicationClosedPage and ApplicationBannedPage: the closed and banned notices as whole pages (the notice's title as the page's h1, why under it, a What You Can Do card with the buttons) in a centered column clearing the site's fixed bar, from the new ApplicationNoticePage layout; both cards and pages share ApplicationNoticeAction. ApplicationClosed and ApplicationBanned are unchanged.

## 0.47.0

EncryptionUnlock takes keyOrigin (where /api/account/key/… is served, for a site on another domain serving answerAccountKey itself) and accountOrigin (the account site for Set Up Encryption and Account Settings); both default to accountSiteAddress(applicationOrigin) as before. A test shows setUpSubApplication without previewAccounts keeps the preview accounts, their Roles and the entry Role a seed gave them.

## 0.46.0

readApplicationBan and the ApplicationBanned card: an application shows a banned account why it is closed to it (Punishments, Sign Out); ApplicationSignOutButton shared with ApplicationClosed.

## 0.45.0

setUpSubApplication takes returnAddresses: each missing exact address or branch pattern (https://*.development.<host>/<path>) added through addApplicationAddress's validation (an invalid one throws, writing nothing), none removed; isApplicationAddress(text) exported from application-address.

## 0.44.0

Sign in from another domain: the relying-party module (startSignIn, completeSignIn, readSignedInAccess, listSignedInAccesses, signOut, requestCookies), access-cookie (accessCookieNames, accessCookieAttributes, accessCookieDomain, cookieHeader, parseAccessTokens), branch-pattern return addresses (return-address-pattern, isRegisteredReturnAddress, issueAuthorizationCode's environment) and deployment-environment; exchangeAuthorizationCode and limitApplicationRequest take only the database, secret and limits.

application-gate: answerApplicationGate closes a whole site to the accounts its account system doesn't let in, on any domain with its own cookies and account site (sign-in 307, API 401/403, Not Open Yet or the banned notice drawn as the application's home, only security.txt, robots.txt and the icons public).

## 0.43.3

An Application that isn't there yet (not set up: a production database before its owner's first sign-in) is closed to everyone: readApplicationEntry and readAccountApplicationEntry answer closed, so a gate never opens by being missing.

## 0.43.2

Anonymous former members and unverified items (through end-to-end-encryption-web-library).

## 0.43.1

end-to-end-encryption 0.5.0 (folderRotate), one copy with the products.

## 0.43.0

communication/send and communicate take channels: one sending narrowed to the bell, the Emails, or both, never past the account's settings.

## 0.42.1

A passkey the passkey app can't use opens the recovery phrase at once, saying why with Account Settings; a closed ceremony is canceled and says nothing.

## 0.42.0

setUpSubApplication takes banExceptions: ways a sub-Application's Ban Role leaves alone, so a banned account can still read and export its own data.

## 0.41.0

Closed Applications (owner's decision, 2026-12-27): migration 0022-application-closed adds application_closed and role_entry; setUpSubApplication's closed option admits only the entry Role <rolePrefix>-entry (the owner on every branch, the preview accounts off index, those the owner lets in through Roles); may, mayEach and listWayAnswers answer closed to everyone else (403 on every route), Create Access refuses them (findGrantableApplication), and readApplicationEntry with ApplicationClosed shows the Not Open Yet page. deleteRole refuses an entry Role (reason entry), as it refuses the Index Role.

## 0.40.0

Products keep signing in as themselves on development after a test data reset: readTestApplicationSecrets reads TEST_APPLICATION_SECRETS (a JSON list of Application identifiers and secrets), prepareTestApplicationSecrets puts those secrets back in the seed (never on index), and hashApplicationSecret is the one hash every Application secret is stored with.

## 0.39.0

The key routes accept a Bearer token of any sub-Application of the site's Application (a domain's product), checked in its own Application; a product's token reaches only access/key/set, access/self/read, account/public-key/read and the account/key paths products use, and every route that changes the account's keys, wraps or passkeys refuses it. access/key/set asks account-key create (not write), sets only the calling Access's own keys, replaces them when set again, and answers its accessId. New GET /api/access/self/read: the caller's own Access (accessId, accountId, applicationIdentifier, type, createdAt, expiresAt), never a secret. AccessPanel shows each Access ID with a copy button.

## 0.38.0

Create Access can make keys for an Application's sub-Applications: listGrantableActions and findGrantableApplicationId (/grantable-application). The refusal reason unconfirmed has its words (a bot check that couldn't confirm a person).

## 0.37.0

Products send Communications through the account site without ever holding an account's Email: a sub-Application declares its Communications (declareCommunication: a strict values schema and its words per language; setUpSubApplication's communications, migration 0021-declared-communication), gets its own Access from the token endpoint's new grant_type=client_credentials, and calls POST /api/communication/send (answerCommunicationSend, with COMMUNICATION_SEND_OPENAPI), which checks the token, the Application, the declaration, the account's Application Account, the values and the rate limits per Application and per account, then sends through communicate (the product's bell, the Emails, the account's settings, the turn-off link and its language). A client_credentials Access only sends Communications for now (scoped tokens later): it is marked as doing no Action (access_no_action, Access.noAction), so may() refuses it everything whatever its owner's Roles, the key routes included, and introspection answers it inactive. New value shapes for addresses on the product's own origins, UTC instants and IANA time zones. @sharadox/end-to-end-encryption-web-library moves to 0.3.0-development.17, development's build.

## 0.36.0

Post-quantum passkeys work: ML-DSA-44, -65 and -87 signatures fit the size caps (8 KiB signatures, PASSKEY_RESPONSE_MAXIMUM_BYTES), and the offered algorithms are the library's own list (passkeyAlgorithms: ML-DSA first, then EdDSA, ES256, ES384, RS256). completePasskeyRegistration, createAccountKey and addAccountKeyPasskeyWrap join the caller's transaction (asActor), so their rows record the acting Application Account.

New: readAccountPublicKeysById (/account-public-key-batch-read), the current public keys of up to 500 accounts by id in one query, for folder servers. readAccountPublicKey and the public-key read route look up by Identifier (blind index) or by account id (`?account=<uuid>`, one rate limit for both) and answer `{ accountId, identifier, generation, encryptionPublicKey, signingPublicKey, fingerprint }` (the Identifier decrypted, the fingerprint end-to-end-encryption-web-library's; never the Name), so products show the handle and fingerprint and share to the account's id; findAccountPublicKey is the same lookup without the limit.

Uses @sharadox/interface-web-library 0.7.1-development.134 (exact): ButtonGroup measures each button's words, so EncryptionUnlock's buttons no longer turn to icons only after an unlock attempt under the pointer.

**Breaking for products' own tokens:** answerAccountKey now asks may() for the account-key Action (read for read, device-share/read and the passkey unlock; create for device-share/create) in the Access's own Application. Session cookies use the account site's Application (its Index Role permits it); a product's Bearer tokens need the product to declare account-key (create, read) and permit it in its Index Role. An Access narrowed to other Authorizations, or under a Role prohibiting it, is refused (403).

## 0.35.0

**Breaking:** migration 0020-field-encryption refuses to run without the field keyring (FIELD_ENCRYPTION_KEYS and FIELD_INDEX_KEY, read with field-encryption-web-library's readFieldKeyring and passed as migrateAccountSystem(database, { keyring })), AccountServer.keyring is required, and every function reading or writing the encrypted columns takes the keyring (see the README's Field encryption section for the full list of changed signatures).

Field encryption: account.name, identifier.value, email.address and punishment_review.statement are stored encrypted (0020-field-encryption, a code migration run with the server's field keyring; blind indexes for Identifier and Email lookups and uniqueness). AccountServer takes a keyring (readFieldKeyring: FIELD_ENCRYPTION_KEYS, FIELD_INDEX_KEY); migrateAccountSystem(database, { keyring }) refuses without one; every function reading or writing these columns takes the keyring. New: the four field modules, account-field-encrypt, account-field-decrypt (the tested way back), account-field-registry, test-plain-database, test-stored-value. ACCOUNT_STORED_DATA (the Encryption area's list) is now made from ACCOUNT_FIELD_REGISTRY and ACCOUNT_WORDS.fieldReason by the new registryStoredData (/registry-stored-data), so the Name, Identifier, Emails and Punishment Review statements show as Encrypted on Our Servers and every readable column has its reason; the stored-data words idsReason, timesReason, hashesReason, publicKeysReason, settingsReason and notYetReason are gone (replaced by fieldReason).

## 0.34.0

Passkey sign-in (Sign In With a Passkey without an Identifier, and passkeys among an account's methods), the Passkeys card, the Encryption area (keys, passkeys that open the data, the recovery phrase, what is stored and how), the key routes (answerKeyRoute, which hands `account/key/…` to answerAccountKey), passkeys and encryption in the data download, and the passkey and public-key limits in AccountLimits. For the domain's products, whose keys stay on the account site (products keep no root secret or database for them): answerAccountKey (the account site's `/api/account/key/[...path]`, which products call cross-origin with the browser's cookies), productOrigins (the products' exact origins on the same branch, for the allowed origins and the relying party), readCallerAccess, unlockAccountKey and lockAccountKey (in the browser, with end-to-end-encryption-web-library; the identity's identifier is the account id), the EncryptionUnlock screen, passkeyRelyingParty (the registrable domain, so one passkey works on every product) and accountSiteAddress. The Encryption area now uses end-to-end-encryption-web-library itself. AuthenticationScreenFallback takes `passkey` (and `onPasskey`, `passkeyPending`) so the sign-in page's fallback shows Sign In With a Passkey too and keeps its size.

## 0.33.0

AuthenticationScreenFallback: the sign-in screen's first view as its Suspense fallback, the same size, so the page doesn't shift while the screen streams in (account.sharadox.com's desktop CLS 0.119).

## 0.32.0

Passkeys with the PRF extension and the account's end-to-end keys, server side: migration 0019-passkey-and-account-key (passkey as a Device type, PRF and transports as presence tables, account keys per generation with recovery and passkey wraps, Access device shares and public keys, single-use WebAuthn challenges), registration and sign-in verification with @simplewebauthn/server, passkey list and delete, account key create, read, wrap add and delete, recovery set, public key lookup by Identifier, artificial-intelligence Access keys, device shares, a browser helper keeping the PRF output in the browser, and software-authenticator test helpers. Not yet wired into the sign-in flow or any screen.

## 0.31.22

useSolutions starts its proof-of-work only at the person's first touch, click, key or focus (or the first step asking), never while the page loads: no challenge server action (which woke BotID's script) and no hashing during load, so the sign-in page is fast on phones.

## 0.31.21

Client pieces no longer carry the database into the browser: their constants come from browser-safe modules (role-identifier, access-type-list, punishment-review-limit, account-application-identifier), and a test fails if a client module reaches kysely or the database library.

## 0.31.20

The Avatar's button is the Sign In button's box (the interface's secondary Button): the account icon without a picture, the picture inside its outline with one, active while the menu is open; the bell's icon is 14 px; AccountAvatar takes empty.

## 0.31.19

A plain navigation already on its way to a return address isn't started again: the sign-in page, drawn again once signed in, no longer cancels the first navigation to the application.

## 0.31.18

After signing in, creating or adding an account, a return to another site of the domain (an application, the main site) is a plain navigation from the start, never the client router's cross-origin fetch that CORS refused: goToReturnAddress, and ReturnAddressJump for the already-signed-in jump.

## 0.31.17

Documentation: a domain's other applications live at application.<domain> (Luis Pires Decor's platform moved to application.luispiresdecor.com).

## 0.31.16

Communications on a phone: a column a Communication never goes on takes no room, so its switches start where the others do.
Each Email column's header says "Email", its address on one line below, cut with an ellipsis, and the full address in
a tip that names the column. An Access card's details are one grid of labels and values, so no pair reflows on its
own; on a phone every label sits above its value.

## 0.31.15

interface-web-library 0.5.13: on a phone a card's buttons share the row even when drawn wide.

## 0.31.14

Communications: each card a grid, the columns (In This Application, each Email) named once in a header, one switch per column named after the Communication and the column; on phones two compact switches and a select for the Email shown. The Access cards' own open-list workaround is gone: interface 0.5.12's Card rises above what follows it.

## 0.31.13

The Current mark stays while an Access's type is being edited; a card whose type list is open rises above Sign Out of All, so its last option can be tapped.

## 0.31.12

The shell's rule for plain links weighs nothing, so a link drawn as an interface Button (Download My Data) keeps its own colors.

## 0.31.11

Every area and section of Account Settings says what it is under its title, in plain words (English and Portuguese): AccountSection's description is required, areas carry a description, the bell, the account switcher, the Rules and every titled list say what they hold; a unit test checks no titled card, section or list goes without one. Interface 0.5.11, file 0.1.13, qr-code 0.1.10 (one copy of each library).

## 0.31.10

Access cards: Edit and Delete in one group of actions, centered on the card. Communications grouped by category, one card each, every Communication its own row with one line saying what it is. Download My Data is the interface's primary Button. Interface 0.5.11.

## 0.31.9

Signing out or switching accounts from the bar on another site of the domain (RemoteAccountBar) reads that site's page again (router.refresh), so nothing drawn for the account before stays on screen or in the pages the browser keeps.

## 0.31.8

interface-web-library 0.5.9 (notifications above dialogs) and the builds using it.

## 0.31.7

The Identifier card clears the server's refusal from its field as soon as the Identifier is changed.

## 0.31.6

Every list's Add with a value already listed shows a refusal on its field and as a notification (the server's for Roles, Punishments and Applications; Actions and Rules taken, return addresses, languages and Role accounts listed, never redefined or silently added); the Identifier, Name and Email refusals show once, on their field, and as a notification; useListAdd.

## 0.31.5

The bell opened while its unread count was still on its way closed again as the count came in (on a slow page a click seemed to do nothing): it is now one bell from the start, the count handed to it as it arrives. Uses interface-web-library 0.5.7-development.66, file-web-library 0.1.9-development.32 and qr-code-web-library 0.1.6-development.24.

## 0.31.4

Setting up a sub-Application again reads what is there and writes only what differs: unchanged, a few statements instead of one per Action, Role and way (the platform's start went from about 1,400 statements to a few dozen). `mayEach` answers many ways of one Access at once, as `may` answers each, in one read of the Actions and of the Roles' links per way and one of the Roles (a menu's every area in a few statements instead of three per way).

## 0.31.3

Uses the newest development builds (web-library 0.12.1-development.75, interface-web-library 0.5.5-development.59 and the libraries below them), so the Luis Pires Decor sites install one copy of each.

## 0.31.2

Uses interface-web-library 0.5.4-development.56, icon-web-library 0.9.1-development.94, file-web-library 0.1.7-development.25 and qr-code-web-library 0.1.4-development.17, so the sites install one copy of each.

## 0.31.1

Reset Test Data resets the sites built on the accounts too: `TestDataResetCard`'s new `dependentHrefs` (their reset routes on the same branch) are posted to from the browser before and after the site's own reset, stopping at the first refusal (`dependent-site`).

## 0.31.0

Agents sign in on development as test accounts through a known Authenticator Application secret: readTestAuthenticatorSecrets and testAuthenticatorCode (test-authenticator-secret), prepareTestAuthenticators (test-authenticator-prepare, never on index), and addAuthenticatorApplication (authenticator-application-add), which confirmAuthenticatorApplication now uses.

## 0.30.3

interface-web-library 0.5.3: one copy.

## 0.30.2

RemoteAccountButton and RemoteAccountBar render on the server (and while hydrating) without waiting: the Avatar's waiting circle, no bell, no button, and the render ends, so per-request pages' responses no longer stay open; the browser reads the session after hydration with matching markup. New AccountMenuWaiting, AccountMenu's waiting circle.

## 0.30.1

Moves to interface-web-library 0.5.2-development.50 (cards and editable panels put their buttons under the content when both don't fit), file-web-library 0.1.3-development.13 and qr-code-web-library 0.1.2-development.11: the one interface build every site shares.

## 0.30.0

A Role's identifier is unique across every Application, without regard to case (`0018-role-identifier-global`, owner's decision 2026-12-21), so a Role can be tagged anywhere (`@manager`) without saying whose it is. The Index Role is a type of Role (`role_index`, one per Application), no longer told by the identifier `index`: `findIndexRole`, `findOrCreateIndexRole`, and `listApplicationRoles`' items carry `index`. The server's Application keeps `index` and `ban`; `setUpSubApplication` takes a `rolePrefix` (required) and names the sub-Application's `<rolePrefix>-index` and `<rolePrefix>-ban` (the declaration names its Index Role so; ones set up before are renamed); an Application an account creates has `<identifier>-index` (`indexRoleIdentifier`). The migration keeps an identifier repeated between Applications for the first one and prefixes the others' with their Application's identifier. `createRole` answers `defined-identifier-taken` for an identifier any Application's Role has, and `findOrCreateRole` throws for one. The test Rules' Roles take `<application>-<punishment>` when another Application has the Punishment's identifier.

## 0.29.1

qr-code-web-library 0.1.1's and file-web-library 0.1.2's development builds, both on interface-web-library 0.5.0 like this library, so a site holds one interface copy and one notification context.

## 0.29.0

QrCode moved to @sharadox/qr-code-web-library: /qr-code re-exports its QrCode and QrCodeProperties under the same names, so imports from here keep working, drawn the same way. The qrcode package now comes through qr-code-web-library.

## 0.28.0

The file modules moved to @sharadox/file-web-library: /amazon-s3-file-storage, /branch-check, /file-key, /file-storage/type, /foreign-signature, /image-end, /image-type, /memory-file-storage, /svg-check, /test-image and /upload-check now re-export it, under the same names, so imports from here keep working. They come with what it added: HEIC and PDF checks (only when asked for: checkUpload still accepts the images a browser shows by default), and FileStorage's copy, createUploadAddress and createReadAddress (a storage of one's own must now have them) with each listed object's byteSize. The S3 client and sharp now come through file-web-library.

The orphan sweep, a branch's file deletion and the test data reset now list and delete only under `<branch>/account/` (`ACCOUNT_FILE_AREA`, `fileAreaPrefix`), never the whole `<branch>/`: another application of the domain sharing the bucket (the platform's `<branch>/platform/…`) keeps its objects.

## 0.27.0

Sub-Applications (migration 0017-sub-application, table sub_application): a person's sign-in on the parent Application works for a sub-Application's Actions (may), setUpSubApplication declares one (idempotent, with its Roles, Ban Role and preview accounts; prepareAccountSystem's subApplications), and a sign-up gives every sub-Application's Index Role. asActor sets the actor of every schema whose rows reference Application Accounts. One bell for an Application, its parent and their sub-Applications (each Communication with its applicationIdentifier). exportAccount takes contributions from other Applications. readVerifiedEmails. Transactions come from database-web-library's `inTransaction` (`transaction`, 0.7.0): the own `database-transaction` module is gone (nothing outside imported it).

## 0.26.2

The generic screen helpers moved to interface-web-library (screen-action, optimistic-list, page, paged-list, page-sentinel, editable-field, identifier-words); this library re-exports them from the same paths, useScreenAction(locale) and EditablePanel({ locale, way }) keeping the account system's words and WayButton, so nothing that imports them changes.

## 0.26.1

Its migrations build their type tables and checks with database-web-library 0.6's schema helpers (`createTypeTable`, `createTypeCheck`), which write the same SQL: every migration's checksum is pinned by a test, and the helpers' audit and type count functions applied to a fresh database leave its catalog unchanged. No change in behavior.

## 0.26.0

The bar's signed-out button reads "Sign In" ("Iniciar Sessão"), its accessible name too, on the account site (AccountButton) and the domain's other sites (RemoteAccountButton); its link and way back are unchanged (owner's decision, 2026-12-21). ACCOUNT_WORDS.account.signIn is "Iniciar Sessão" in Portuguese, like Terminar Sessão; ACCOUNT_WORDS.menu.account, no longer used, is gone.

## 0.25.1

One copy of interface-web-library with the sites (0.4.0-development.40), so its notifications reach their provider; the Account button on the Authentication page itself carries no way back.

## 0.25.0

Sign-in lists every Authentication Method at once (no selector); the Account button can bring the person back to the page they were on (returnHere); Add Account's address (accountAddPath, ?add); the Account button, bell and Avatar menu on the domain's other sites (RemoteAccountButton, RemoteAccountBar), read from the account site's session routes, which answerSession guards with CORS for the same environment's sites only.

## 0.24.0

The account system lives in its own Postgres schema, `account` (owner's decision, 2026-12-20: one database per domain, one schema per application, `index` the main site's). Migration `0016-account-schema` moves the account and protection tables (with their indexes, constraints, triggers and rows) and functions from `index` to `account`, leaving anything else there, pins the functions' search path to `account`, makes the audit trigger read `account.actor`, grants `backup_reader` the schema, and drops an emptied `index` (new sessions start in `account`). New `/account-system-schema`: `ACCOUNT_SCHEMA` (give it to `createDatabase`'s `schema`) and `findAccountSystemSchema`. `migrateAccountSystem` runs on one connection looking where the migration records are, so it works from the site's own connections; `checkAccountSystemMigrations` reads them there too; `resetAccountSystem` empties `account`.

## 0.23.0

Account Settings and the Authentication page at the root of the account site (account.<domain>): accountSectionPath gives /<locale>/<area>, accountAuthenticationPath /<locale>/authentication, accountAreaOfPath reads them (owner's decision 2026-12-19).

## 0.22.0

Sign Out of All Accounts only with more than one account signed in; the Authentication screen starts over once left (never the last account's steps after signing out); the last Email's Remove disabled with a tip; a new Avatar crossfades in everywhere at once (AccountAvatar preview, /avatar-preview); resetAccountSystem and TestDataResetCard (Reset Test Data) for testers on development databases; WayButton reason; usePagedList complete; interface-web-library 0.4.0-development.31, the build the sites use, so the screens' notifications reach the site's ToastProvider (two builds meant two toast contexts, and no notification showed).

## 0.21.0

Languages are records again (owner's decision 2026-12-12): migration 0015-language-record makes them rows of the language table (BCP 47 identifier in lowercase, unique without regard to case, no display text; en and pt seeded, English can't go), linked by account_language (exactly one per account, checked at commit, English from the account's creation) and application_language (each language once per Application), carrying 0013's per-language tables over row for row. Any language row can be used without a migration: /language-add addLanguage (code only, since a language's name comes from the site's translations; setUpAccountApplication adds every language its Application declares, refusing one that isn't BCP 47), /language-list listLanguages and findLanguage; setApplicationLanguages takes any language the account system has; readAccountLanguage's chosen and the export's language are never null (English until another is chosen). Writing an Access's type (access-type:write) requires a recent Authentication (migration 0014-access-type-authentication for existing databases). Breaking: kind is type everywhere in the API: an Authentication Method's type, a Communication's content.type, the identification's type in startAuthentication and the Authentication screen's view, the export's authenticationMethods type, and listAuthenticationMethods' type filter; /language's LANGUAGES, storedLanguage, languageTable and StoredLanguage are gone (languageIdentifier gives the stored form).

## 0.20.0

Access "kind" is now "type" everywhere (/access-type: ACCESS_TYPES, isAccessType, accessTypeTable, accessTypeOf; createAccess, readAccess and listAccesses take and give type), and the type is editable: /access-type-set setAccessType and the Action access-type (write); AccessPanel shows the type with Edit, Save and Cancel; Create Access makes any of the three types, with no default. Migration 0013-type-table makes every fixed classification one table per value, checked at commit (exactly one, at least one or at most one): Access types, Communication types, the Punishment Review outcome, inactivity warnings, file types and uses, and languages (English and Portuguese only); Contacts and Authentication Methods get the exactly-one check. Breaking: /access-kind is /access-type, /kind is /identifier-row (identifierRowId, findIdentifierRowId), file records take no extension, and only English and Portuguese languages are stored.

## 0.19.0

Access kinds: every Access has exactly one kind, fixed for good: human (every Sign In, on the site or with an Application), artificial-intelligence (a key for an AI agent) or application (a key for a program's code). It only identifies the Access; Roles and its specific Authorizations still decide what it may. Stored as the type table access_kind and access.access_kind_id (not null, RESTRICT, a trigger refuses a change), like file's kinds. createAccess takes a required kind; the Sign Ins and Sign In with an Application pass human. readAccess, listAccesses and the export carry kind; AccessPanel shows it as a label; AccessCreatePanel asks for Artificial Intelligence or Application with no default (refusal reason kind). New /access-kind (ACCESS_KINDS, CREATABLE_ACCESS_KINDS, isAccessKind, isCreatableAccessKind) and ACCOUNT_WORDS.accessKind (English and Portuguese). Migration 0012-access-kind: Accesses whose Authentication was recorded when they were made (signing in) become human, the others application.

## 0.18.1

Migration 0012-deploy-migration-check is removed (it changed nothing). A database that applied it must drop its row from the account migration table before migrating again.

## 0.18.0

No Ban screen: BanScreen and ban-state are gone, and nothing treats the ban Role apart. A banned account (or any with a Prohibition) uses the normal pages: WayRefusalProvider gives every control what the account may not do (listWayAnswers, computed on the server), WayButton, WaySwitch and WayTip disable it up front with a tip saying why, and WayGate (AccountSection's read) puts a notice where content it may not read would be. A Punishments area with AccountPunishmentList (each Punishment in force, Ask for a Punishment Review). A new Action, authorization (read), lets a program ask what it may do, and is among BAN_EXCEPTIONS. BAN_ROLE and BAN_PUNISHMENT move to /account-application. Migration 0012-deploy-migration-check changes nothing: it shows the deploy step applying a migration.

## 0.17.0

Paging on every list: list functions take { cursor?, limit? } (1–100, default 100) and return Page<Item> = { items, nextCursor }; /page (readPage, readEveryPage, PageInputError, isCursor, PAGE_SIZE); listRoleMembers; listAuthenticationMethods kind filter; countUnreadApplicationCommunications; usePagedList + PageSentinel; every list component takes Promise<Page<Item>> and a read<Thing>Page server action and loads the next 100 on scroll with a skeleton

## 0.16.0

Migrations are a deploy step: migrateAccountSystem(database) applies the protection and account migrations (run it from the build, before the new code serves anyone), checkAccountSystemMigrations(database) says what is pending without changing anything, and prepareAccountSystem no longer migrates.

## 0.15.1

A banned account can download its data and read and change its Communication settings: BAN_EXCEPTIONS adds account-export:read, communication-setting:read and communication-setting:write, and migration 0011-ban-exception-add removes the Ban Role's Prohibitions of them in the account system's Application. BanScreen takes children: what else a banned account can still do (Download Data, its Communication settings), below.

## 0.15.0

The audit columns are created_at, created_by, last_updated_at and last_updated_by (only actions are verbs; migration 0010-audit-column-rename renames them with their constraints, index and functions). last_updated_at and last_updated_by stay empty until a row's first update, whatever an insert says, and every update sets them; 0010 empties them on rows never changed. The test helper issueTestPunishment takes createdAt (was createAt).

## 0.14.0

Punishment work has its own Actions and ways, as granular as possible: punishment:create (was punishment:write), punishment-role:create and :delete, rule-punishment:write and :delete. Migration 0009 seeds them in the account system's Application (Index Role permits, Ban Role prohibits each) and removes punishment:write.

## 0.13.2

Deleting files and accounts, and authorization codes, join a caller's transaction (asActor)

## 0.13.1

Words for the refusal prohibition (one of the account's Roles prohibits it); AGENTS.md on 0008

## 0.13.0

Audit columns on every table, the migration and protection libraries' too; an issued Punishment's end and an Access's expiry come after their creation (0008-audit-everywhere)

## 0.12.0

Roles instead of Authorization Groups, Actions as nouns done in four ways (create, read, write, delete; each way may require a recent Authentication), Role links per way as a Permission or a Prohibition (a Prohibition wins), Punishments as definitions giving Roles (no types; the Ban is the ban Punishment giving the ban Role) carried by Rules with durations, issued Punishments, and audit columns on every table (create_at, create_by, last_update_at, last_update_by; asActor). may takes a way and answers prohibition instead of ban. Migration 0007-role-and-way converts every Role, Access and Punishment, keeping what each could do; the account system's Actions are mapped to the new nouns and ways, and any other Action keeps its identifier with the write way. No null means a fact: access_expiry, access_authentication, rule_punishment_duration, issued_punishment_end. Pins protection-web-library 0.2.0-development.24 (protection-migrate, solution-redeem); the documentation script is documentation:build.

## 0.11.0

Verb naming: module folders, components, functions, types, i18n keys and test names use direct verbs (account-delete, AccountDeleteCard, setAccountName, PunishmentLift…). Action identifiers in the database are unchanged. The Communication turn-off link is /communication/disable.

## 0.10.0

The bell entry is written before the Emails, so it shows at once (a failed sending takes it back). Lifting a Punishment directly tells the account: the new punishment-lifted Communication (bell and Email, can be turned off; migration 0006). liftPunishment takes the server and answers deliver.

## 0.9.0

Communications instead of Notifications, per type and per Email, only Authentication Codes required; one Action per operation; Application Accounts; owner languages, issued Punishments and lifting; languages en and pt without a region; everything in the index schema (migrations 0004, 0005)

## 0.8.0

One language per account (language, application_language, account_language): set at Create Account from the page's language, changeable on the Account page (LanguageCard), used for every Email (Authentication Codes, contact-added, inactivity warnings); each Application declares its languages (server.application.languages); English is the default everywhere (runAccountMaintenance and handleInactiveAccounts take no language, requestContactAddition and confirmContactAddition neither). Migration 0003-language-and-kind makes every kind a table and every flag a row: notification_type, communication with required_communication (Authentication Codes and contact-added can never be turned off), required_authentication_method, authentication_required_action, punishment_review_outcome, inactivity_warning_stage, and files' branch, file_area, file_thing and file_type (RESTRICT: a file's object and row go first; a deleted branch's row goes last). New: /kind, /language, /application-language, /account-language, /file-record, listCommunications, isCommunicationRequired, setAuthenticationRequired; CommunicationView has required; the export has language; a new Action, account-language-change.

## 0.7.1

Portuguese words: a Ban is a Banimento (never Suspensão), and the Sign In box says Eliminar este Acesso após 30 dias. Inactivity warnings carry RFC 8058's one-click unsubscribe headers (List-Unsubscribe, List-Unsubscribe-Post) with the link that turns them off (email-web-library 0.9.0).

## 0.7.0

Penalty becomes Punishment, with a punishment_type table (ban first) and Rules carrying Punishments; the database keeps identifiers, unique without regard to case, never display text (migration 0002-punishment-and-identifier, forward only). An Access is valid in one Application only (createAccess needs applicationId, readAccess needs applicationIdentifier). Sign In Accesses never expire unless the new Delete this Access after 30 days box is checked (signInAccessSeconds removed). Proof of work on every Authentication step (startAction replaces the view prop). Accounts idle for two years are deleted after warnings 6, 3 and 1 months before, which can be turned off by a signed link (createEmailChannel needs siteAddress). Deleting an account deletes the Applications it owns, files first. One upload check for every upload (checkUpload, sharp; image-check removed). File keys are <branch>/<area>/<thing>/<id>.<extension> (fileStorageBranch replaces fileStorageEnvironment), with a daily orphan sweep and deleteBranchFiles. prepareAccountSystem makes preview accounts on development branches only. The AccessCreationPanel chooses the Access's one Application.

## 0.6.1

The Penalty Review statement on the Ban screen is the interface's `TextArea` (interface-web-library 0.4.0), with a hint saying how long it may be.

## 0.6.0

The account model: Identifiers, Emails and Authenticator Applications as equal Authentication Methods; one Authentication flow for signing in, creating an Account and Actions; Accesses; Applications with Actions and Authorization Groups; Rules, Penalties and Penalty Reviews; Sign In with an Application (OAuth 2.0 with PKCE); Avatars stored in S3 as uploaded. One fresh migration. Removed: roles, bans, recovery codes, devices, agents, API keys, birthdays, OpenID Connect and the screens built on them. The screens for the new model: one Authentication screen (sign in, Create Account, an Action's Authentication) with a Send Code button and countdowns per method; Account Settings in six areas (Profile, Authentication, Access, Notifications, Applications, Data), every value streaming into its own card; the Ban screen; the Account button and the Avatar menu with several accounts per browser; the public Rules of an Application; Sign In with an Application. Rules, Actions, Authorization Groups, Notifications and Communications are keys, worded by the Application (`KeyWords`). Removed screens: the overview, the greeting, the sign-out screen, the scope list. The license moves to version 0.2.0 (LICENSE.md, texts in source/license).

## 0.5.2

The API document of the sign-in addresses (OpenAPI), and how a program gets in for llms.txt.

## 0.5.1

Screens for programs: allowing one by its code, connected applications, agents and API keys; they are in the data download too.

## 0.5.0

Access for agents and programs: device codes, agent accounts, API keys, and the list of connected applications. Outside applications get renewable access only with offline_access.

## 0.4.8

The screen that asks before signing out, and a nightly cleanup that covers applications' access.

## 0.4.7

The screen where a person allows an application or picks an account, and sign-ins that go back to an application.

## 0.4.6

The part each application uses: signing people in through the account site, refreshing, checking access, and hearing of sign-outs.

## 0.4.5

Deciding an application's sign-in request: straight through, sign in, pick an account, agree, or refuse.

## 0.4.4

The web addresses applications call: discovery, keys, tokens, user information, introspection and revocation.

## 0.4.3

Signing out everywhere: however a session ends, what it gave applications is revoked by the database, and they are told (migration 0012).

## 0.4.2

Clients and agents prove who they are with signatures that work once, access tokens are checked at every use, and ID tokens say who signed in (migration 0011).

## 0.4.1

Sign-in requests from applications (authorization code with PKCE), single-use codes, and access and refresh tokens that are revoked together when one is stolen.

## 0.4.0

The base for one sign-in across applications: applications declare their client and its exact addresses, ES256 signing keys (encrypted, replaced every 90 days) and tokens, PKCE, and the tables for grants, tokens, API keys and agents (migration 0010).

## 0.3.1

On interface-web-library 0.3: outlined buttons use its `secondary` look, and every button and card wears the company's whole look from the theme (AccountTheme passes the new button and card values on).

## 0.3.0

Every list panel (devices, activity, inbox, notification preferences, bans, and the administration's roles, bans, appeals and rules) draws its card at once while its data is on its way, with value skeletons in place of its rows (the new PendingRows) and nothing to press until the data is there; the deletion card and the administration's account search show at once too, their button (and the search field: whatever is typed before would be lost when the card is replaced) waiting for the identifier or the roles and rules. Greetings are in sentence case ("Good morning,", "Bom dia,").

## 0.2.0

Every authentication method is as good as another: confirming it's you lists them all (every required one at once, or any one, picked) with their own Send Code or Enter Code, and a recovery code confirms or signs in past everything (`stepUpMethods`, `finishStepUp` with a ticket and a step, `method-verification`, `MethodList`). An identifier with required methods asks for all of them together. Authenticators need a name and can be required from the start. One card per thing (`NamePanel`, `IdentifierPanel` replace `IdentityPanel`), skeletons only where data is awaited (panels take their data optionally), a greeting by the visitor's time, the interface's `Select` and `Checkbox`, a sticky side menu that glides to sections and follows the scroll, a loader on the data download, `#choose-account` after a deletion, Title Case words, a sign-up that records only the account's creation, and the account screens on the 12/14/16/24/32/48 font sizes. A jump made while the area's page is still on its way is marked and glided to once its section shows; the sign-in screen starts afresh when shown again after signing in. The administration picks roles and applications with the interface's `Select` and rules with its `Checkbox`; activity entries, the greeting and the remaining labels are in Title Case.

## 0.1.0

First building blocks:

- a jump to a section holds it in place while the sections above it fill in, until the reader scrolls;

- the generic pieces (button, card, code boxes, copy button, dialog, pending mark, skeleton, switch, text field, tip,
  notifications) now come from `@sharadox/interface-web-library`; `AccountTheme` dresses them too (`AccountThemeValues`
  is its `InterfaceThemeValues`);

- the overview takes the whole width (the side menu's column only when there is a side menu); a chosen or removed picture, a notification marked read or deleted show at once and go back if refused; a device being signed out shows its loader;

- screens that never wait: each area is one page whose side menu jumps to its sections (`AccountShell` sits in a
  layout and stays between areas, `AccountSection`), switches flip at once and saved values show at once with a
  loader (`PendingMark`), going back if refused, loaders shaped like what comes (`Skeleton` shapes), the code pop-up
  centered with a countdown to its expiry, then Send a new code or Cancel; Cancel instead of Discard; Title Case titles;
  a new overview; switching accounts stays on the page; an email can be required as it is added; authenticators show
  their QR code at once, the key on request, and an optional name (migration `0009-optional-authenticator-name`);
  every code comes in one email, "Account · Authentication Code"; field and label theme values; `SignInScreen` can sit in
  the site's own card;

- the account screens, for every company: the application layout (areas and sections), sign-in and sign-up, every settings panel, the administration, the menu with role chips and switching, the notification bell, notifications after every action, and the pieces they share (`AccountTheme` for a company's look);

- authentication methods: any number of named authenticators, any email or authenticator required at every sign-in (`authentication-method`, `sign-in-step` with identifier sign-in; `second-factor-finish` is gone); recovery codes offered, never made unasked; notifications in an inbox and by email per the owner's choices (`notification-inbox`, `notification-preference`, `notice-kind`); optional birthdays (`account-birthday`, 16 or older with a year); `deleteRole` (a deleted role leaves its holders); `runAccountMaintenance` keeping a year of audit log and notifications; subjects "Account · …" and codes in boxes; a used code request forgets its address (migration `0008-method-notification-birthday`);

- the account system's own application (`ACCOUNT_APPLICATION`) and `setUpAccountSystem`;

- a sign-in on a new browser tells every email (`new-sign-in` notice; `signIn` returns `newBrowser`, `finishSignIn`
  and `finishSecondFactor` return `notify`);

- inactivity: `runInactivity` deletes a person unused for 2 years after warnings 6 months, 3 months, 1 month, 1 week
  and 1 day before (`deletionDate`; migration `0007-language-inactivity` adds the account's `language`); notices by email
  (`ContactChannel.notify`: inactivity warnings, a new email, a recovery code used) through `notifyAccount`;

- rules, bans and appeals: `syncRules`, `listRules`, `banAccount`, `appealBan`, `decideAppeal`, `listBans`, and the
  banned-contact ledger (`bannedContactHash`, `contactBanned`, `pruneBannedContacts`; `deleteAccount` takes
  `ledgerPepper`) checked at sign-up and when adding a contact (migration `0006-rule-ban`);

- roles and permissions per application: `syncApplication`, `grantRole`, `revokeGrant`, `listGrants`,
  `accountPermissions` (migration `0005-role`);

- account management: names (`checkAccountName`, `changeAccountName`), pictures (`preparePicture`,
  `setAccountPicture`, `removeAccountPicture`, `PictureStorage`), contacts added with a code
  (`startContactAddition`, `finishContactAddition`), step-up (`startStepUp`, `finishStepUp`, `hasFreshStepUp`),
  two-factor (`startTotpSetup`, `confirmTotpSetup`, `removeTotp`, `totpStatus`, `regenerateRecoveryCodes`,
  `finishSecondFactor`, `encryptSecret`), devices (`listAccountSessions`, `endAccountSession`), activity
  (`listAccountActivity`), export (`exportAccount`) and deletion (`deleteAccount`); `sendCode`, `createTestPerson`;
- identifiers (no longer "usernames") in one table for everything that can have one; names; 6-digit codes; no code
  when the browser is already signed in to the contact's account; every id a UUIDv7 and every foreign key cascading
  (migration `0004-identifier-name-picture-second-factor`);

- identifiers (`checkIdentifier`, `identifierKey`);
- one-time codes (`createOneTimeCode`, `hashOneTimeCode`, `matchesOneTimeCode`);
- TOTP two-factor (`createTotpSecret`, `totpCode`, `verifyTotp`, `totpUri`), tested against the RFC 6238 vectors;
- base 32;
- recovery codes (`createRecoveryCodes`, `normalizeRecoveryCode`);
- email contacts (`normalizeEmail`, `emailLedgerForm`);
- effective permissions per application (`effectivePermissions`), where bans are exclusive roles;
- ban lengths from rule schedules (`banLength`);
- account storage in Postgres (`migrateAccount`, `AccountDatabase`, `createTestAccountDatabase`): applications,
  accounts, contacts and an append-only audit log, with the rules enforced by the database;
- `createPersonAccount`, `identifierAvailability`, `changeIdentifier`, `findAccountByContact`, `addContact`,
  `verifyContact`, `removeContact`, `normalizeContact`, `recordAuditEvent` and `databaseError`;
- one-time code requests in Postgres (`requestCode`, `verifyCode`, `pruneCodeRequests`) for sign-in, contact
  verification and step-up;
- sessions for the account selector (`signIn`, `readBrowserSession`, `signOut`, `revokeAccountSessions`,
  `pruneSessions`, `createSessionToken`, `hashSessionToken`): one browser cookie, any number of accounts, a new token
  at every sign-in;
- the sign-in flow (`issueChallenge`, `startSignIn`, `finishSignIn`, `finishSignUp`) with proof of work, layered
  rate limits and daily sending caps (each send is recorded in the audit log: `code.sent` or `code.delivery-failed`), on one `AccountServer` and its `DEFAULT_SIGN_IN_LIMITS`; `deriveSecret` (HKDF
  keys from one `ACCOUNT_SECRET`), signed tickets (`createTicket`, `readTicket`), `AccountServerDatabase` and
  `createTestServerDatabase`;
- contact channels (`ContactChannel`) and the email channel (`createEmailChannel`), in English and European
  Portuguese.
