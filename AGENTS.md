# account-web-library: agent guide

The guide for any agent (or person) working in this repository. It is vendor-neutral: an agent product that looks for another file name gets a one-line file pointing here.

## What it is for

Passwordless Accounts, Authentication and Authorization for web applications, in Postgres (Kysely): Identifiers, Emails, Authentication Codes, Authenticator Applications, Accesses, Applications with their Actions (nouns, each done in some of four ways: create, read, write, delete) and Roles (each way linked as a Permission or a Prohibition; a Prohibition wins), Punishments (each giving Roles while issued; `ban` gives the `ban` Role) and Rules carrying them, Sign In with an Application (OAuth 2.0 with PKCE), Avatars in S3 with every upload checked, inactivity deletion, and the generic screens of every company's account site. The specification is the workspace plan `tool/plan/2026-12-06-systems-refactor.md` ("The account model", "Database rules", "Tables").

## Layout

- `source/`: the code, one thing per folder named after it (`index.ts(x)`, with `type.ts`, `index.module.scss`, `unit-test.ts(x)`, `benchmark-test.ts` beside it); imports use the package name (`@sharadox/<repository>/…`), never `@/`
- `source/account-migration/`: the migrations, forward only and checksummed (`0001-account-model` … `0020-field-encryption`; never edit a released one, add the next, each with a carry test from the one before; `0020` is a code migration, checksum `code:1`); applied only by `migrateAccountSystem(database, { keyring })` (`source/account-system-migrate/`), a deploy step run from the application's build, never by a running server; the database enforces the account's rules itself (deferred triggers, `RESTRICT` where something must stay, unique `lower(identifier)` indexes)
- `source/test-*/` (but `test-data-reset-card`, a screen for testers): unit-test helpers (an in-memory Postgres through PGlite, a test server, accounts, Applications, Rules, files, images, proof-of-work solutions); never used by a deployment (preview accounts go through `prepareAccountSystem`, on development branches only)
- `source/license/`: the license texts, `portuguese.md` (binding) and `english.md` (translation)
- `.github/`: continuous integration and Dependabot, written by the tool's `sync-workflows` from `Sharadox/git-hub-action-library` (do not edit by hand)
- `.husky/`: the pre-commit hook (lint-staged)
- `.vscode/`: shared editor settings
- `CHANGELOG.md`: what changed in each version, newest first (`sharadox bump`)
- `LICENSE.md`: the license hub (the license, the copyright notice, which text binds, links to the texts)
- `README.md`: purpose, installation, configuration, the full API or setup, examples
- `SECURITY.md`: how to report a vulnerability
- `eslint.config.mjs`, `prettier.config.mjs`, `tsconfig*.json`, `typedoc.json`: the shared configurations
- `llms.txt`: this repository summarized for language models
- `package.json`: scripts, dependencies (`@sharadox/*` by caret range once released) and, for packages, the published `files`
- `vitest.config.ts`: unit tests, from `@sharadox/vitest-configuration-web-library` (100% coverage in libraries)
- `distribution/` (not committed): the build that is published

## Commands

- **Install:** `pnpm install` (pnpm is pinned in `package.json`; Node is the current LTS).
- **Test:** `pnpm test:unit` (Vitest, 100% coverage), `pnpm test:benchmark`.
- **Build:** `pnpm build`.
- **Lint:** `pnpm lint`, `pnpm type-check`, `pnpm format:check` (`pnpm format` fixes it).
- **Documentation:** `pnpm documentation:build` (TypeDoc).
- **Every quick check at once:** `pnpm verify` (Turborepo, cached). The tool's `ship` runs it before anything is pushed.

The workspace's `sharadox` program (`node ../sharadox-tool/source/command/entry/index.ts <command>` from here) runs the branch flow: `fetch`, `ship`, `check`, `merge`, `bump`, `chain`.

## Rules

Read the [workspace guide](https://github.com/Sharadox/sharadox-tool/blob/index/AGENTS.md) (`tool/AGENTS.md` in the workspace) first: its rules are never broken. The ones that matter most here:

- **Test first:** write the test, see it fail for the right reason, then write the code.
- **Branch flow:** work on `<feature>.development` (from `origin/development`, after `sharadox fetch account-web-library`), then `sharadox ship`, `check`, `merge` into `development`. Never push to `index` or `development`; work reaches `index` (production) only when the owner asks.
- **Names:** American English, no abbreviations, kebab case with acronyms whole (`type-script`, `git-hub`); actions named by their verb, object then verb (`contact-send`, `worktree-create`), never a noun form (see Naming in the workspace guide); one thing per file; folders singular.
- **Secrets:** never printed, never committed; the tool's `with-credentials` gives a command the credentials it needs. Nothing that costs money without the owner's yes.
- **Redirects** are always temporary (307/302).
- Generic and unbranded: it solves one problem for any site. Sites configure it; they never need it edited for them. A need two projects share joins a library instead of being copied.
- 100% coverage (statements, branches, functions, lines) is enforced; Vitest uses `test()`, not `it()`.
- Every export has JSDoc with an example, and is in the README and `llms.txt`; every version has its `CHANGELOG.md` entry.
- Server functions take the `AccountServer` (or a Kysely database) and `now`, so tests control time; nothing reads the environment except `amazonS3FileStorageFromEnvironment` and `fileStorageBranch`.
- **No display text in the database:** rows carry a kebab-case `identifier` (or, for what an account defines for its Applications, any form of 1–100 characters: Actions, Roles, Punishments, Rules), unique without regard to case in the database (`lower(identifier)` indexes) and in code (`identifierIs`, `identifierConflict`); the words live in `ACCOUNT_WORDS` / `accountIdentifierWords` (English and Portuguese) or the Application's `IdentifierWords`. A Punishment is a definition by identifier; what it does is the Roles it gives (`punishment_role`).
- **One table per type value:** a type is never a table of identifiers with a type id column; each value of a type is a table of its own whose row (UUIDv7 `id`, a unique foreign key to the thing, `ON DELETE CASCADE`, the audit columns) says the thing has that type. A thing with exactly one type is checked at commit by a deferrable constraint trigger (`type_count_check`, rule `exactly-one`): Access (`access_human`, `access_artificial_intelligence`, `access_application`), Punishment Review decision (`punishment_review_decision_upheld`), file type (`file_png`, `file_jpeg`, `file_gif`, `file_webp`, `file_avif`, `file_svg`) and use (`file_account_avatar`), Contact (`email`), Authentication Method (`contact_authentication_method` / `device_authentication_method`), Role link (`role_action_<way>_permission` / `_prohibition`). Several types: one presence table each, `at-least-one` where the model requires it (Communication: `communication_application`, `communication_contact`); inactivity warnings (`inactivity_warning_six_months`, `_three_months`, `_one_month`) are plain presence tables. A new type value is a new table and a migration. What people, Applications or the code define stays rows with an `identifier` unique on `lower(identifier)` and no display text: Applications, Actions, Roles, Rules, Punishments, Communications (definitions), branches (any git branch) and languages (owner's decision 2026-12-12: `language` rows by BCP 47 identifier in lowercase, linked by `account_language`, exactly one per account, and `application_language`; a new language is a row added by code, `addLanguage`, never a migration). Every flag is a table whose row means yes (`required_authentication_method`, `required_communication`, `authentication_required_action_<way>`). **No null means a fact:** an optional fact is a table of its own (`access_expiry`, `access_authentication`, `issued_punishment_end`, `rule_punishment_duration`). The only nullable columns are the audit columns `created_by`, `last_updated_at` and `last_updated_by`. Communications and branches the code meets for the first time become rows through `identifierRowId`. Rows that must arrive together (a thing and its type row) are written in one transaction. CASCADE by default; RESTRICT only where something must happen first (a file's object before its row, a file's branch while it has files).
- **English is the default** for everything language-related: every fallback and default is `en` (`DEFAULT_LANGUAGE`). Each account has exactly one language (`account_language`: English from its creation until it chooses another), among those its Application declares (`application_language`); every Email and Communication to it uses it (`accountLanguage`, `contactLanguage`). Languages are rows of `language` (`en` and `pt` today; `en` can't go), without a region; a site adds one by declaring it with its translations (`setUpAccountApplication` calls `addLanguage`); a requested one falls back to its base language, then English (`resolveLanguage`); a region only where unavoidable (`formattingLocale`: `pt-PT`, `en-US`). Everything lives in the account system's own Postgres schema, `account` (`ACCOUNT_SCHEMA`; owner's decision, 2026-12-20: one database per domain, one schema per application, `index` being the main site's), since `0016-account-schema`; the site connects with `createDatabase({ …, schema: ACCOUNT_SCHEMA })`.
- **Field encryption** (`0020-field-encryption`): `account.name`, `identifier.value`, `email.address` and `punishment_review.statement` are stored encrypted (`<column>_ciphertext`, with a unique lowercase blind index `<column>_index` for the Identifier and the Email), with the server's `FieldKeyring` (`AccountServer.keyring`, `readFieldKeyring()`: `FIELD_ENCRYPTION_KEYS`, `FIELD_INDEX_KEY`). Read and write them only through their field modules (`account-name-field`, `identifier-value-field`, `email-address-field`, `punishment-review-statement-field`), which also keep the rules the database checked before; look them up by blind index; never `ORDER BY` or compare them in SQL. A new column goes in `ACCOUNT_FIELD_REGISTRY` with its protection (a test fails otherwise). Tests use `TEST_FIELD_KEYRING`.
- **Role identifiers are unique across every Application** (`0018-role-identifier-global`, owner's decision
  2026-12-21): the Index Role is a type of Role (`role_index`), never found by its identifier; a sub-Application's
  Index and Ban Roles are `<rolePrefix>-index` and `<rolePrefix>-ban`, an account-made Application's `<identifier>-index`.
- **Sub-Applications** (`0017-sub-application`): a domain's other applications are sub-Applications of the account site's Application, one level deep; `may()` accepts a person's (`human`) sign-in Access of the parent for their Actions, never an artificial-intelligence or Application Access of another Application; `setUpSubApplication` declares one (idempotent); one bell for the parent and its sub-Applications.
- **Paging:** every list is read a page at a time (`/page`: `readPage`, 100 at most, keyset cursor of the list's order keys with the id last); a new list function takes `PageInput` and returns `Page<Item>`, its screen uses `usePagedList` with a `read<Thing>Page` server action. `readEveryPage` only where the whole list is truly needed (an export, a check), never for a screen or an API answer.
- **Audit:** every table in `account` (the migration and protection libraries' own too, since `0008-audit-everywhere`) has `created_at`, `created_by`, `last_updated_at`, `last_updated_by` (past tense since `0010-audit-column-rename`: only actions are verbs), kept by its `audit` trigger: `last_updated_at` / `last_updated_by` stay empty until the row's first update (whatever an insert says) and every update sets them; `created_at` / `created_by` never change; `created_by` / `last_updated_by` are the Application Account in the transaction-local setting `account.actor` (`index.actor` before 0016; set by `asActor`, which sets `<schema>.actor` too for every other schema whose rows reference `account.application_account`, so code writing in several schemas never sets an actor by hand; null for a system job, and set null when that Application Account goes); an update that changes nothing else is no change. Server code acting for a person runs inside `asActor`. An `issued_punishment_end` ends after its issued Punishment's `created_at`, an `access_expiry` after its Access's (0008's `after_creation` trigger).
- **Schema helpers:** the audit functions (`audit_row`, `audit_columns`), `type_count_check` and the type tables and checks come from database-web-library's schema helpers (`auditMigration`, `typeCountMigration`, `createTypeTable`, `createTypeCheck`), which write this library's SQL word for word for the schema `account`: a test pins every migration's checksum, and another applies the helpers to a fresh database and finds its catalog unchanged. Migrations are never edited (their checksums are pinned); a new migration builds with the helpers. `after_creation` stays this library's own (written for its two tables); new schemas use the generic `after_created_check` (`afterCreatedMigration`, `createAfterCreatedCheck`).
- **External files first:** objects are deleted and confirmed gone (`removeFiles`) before their rows; every upload goes through `checkUpload`; object keys are `<branch>/<area>/<thing>/<UUIDv7>.<extension>`.
- **Emails** come from the address the application configures (`createEmailChannel`'s `from`); nothing is hardcoded. Authentication Code emails can never be turned off.
- Words follow the specification exactly, in Title Case (Access, Role, Permission, Prohibition, Punishment, Punishment Review; Account, Create Account, Sign In, Sign Out); every word shown is in `ACCOUNT_WORDS`, in English and European Portuguese.
- Screens: data props are unawaited Promises read with `use()` inside their own `Suspense`, whose fallback is the same card disabled with value skeletons; server actions come as props answering `ScreenAnswer`; changes are optimistic with rollback and a toast (`useScreenAction`); identifiers are worded by the site's `IdentifierWords`. The one exception: an Action's Authentication starts in the browser (`startAction`), because every Authentication step needs a proof-of-work solution only the browser can solve. Tests render Suspense content inside `await act(async () => render(…))`.
- Never reveal whether an account exists: unknown Identifiers take the same path as known ones (see the README's Authentication).
- Component defaults sit in `:where()` so a passed `className` wins; never import global CSS.
- Each `<feature>.development` push publishes a prerelease (`<version>-<feature>.<run>`, npm tag `<feature>`); sites see it on their own preview through `sharadox chain`. Releases happen only when the owner asks.
- **License:** Sharadox Open Source License (Licença Sharadox de Código Aberto), version 0.2.0. `LICENSE.md` is the only license file at the root; the texts are in `source/license/`. `package.json` says `"license": "SEE LICENSE IN LICENSE.md"`.

## Specialist agent

An agent opened in this repository is its **specialist**. It takes work from the **orchestrator**, the agent at the workspace root that follows the [workspace guide](https://github.com/Sharadox/sharadox-tool/blob/index/AGENTS.md), and:

1. plans the work here and sends the orchestrator, in one round, anything only the owner can answer;
2. may split the work among **doer** agents, each on its own `<feature>.development` branch (or its own worktree), test first;
3. reviews their work against this file and the workspace guide (tests and coverage, documentation, names, license) and ships it with the tool (`ship`, `check`, `merge`);
4. reports back to the orchestrator: what changed, the pull requests and their checks, the previews, and anything left for the owner.

It changes only this repository: work another repository needs goes back to the orchestrator.
