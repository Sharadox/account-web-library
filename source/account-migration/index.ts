import type { Kysely } from "kysely";
import { createTypeTable } from "@sharadox/database-web-library/type-table-create";
import { createTypeCheck } from "@sharadox/database-web-library/type-check-create";
import { migrate } from "@sharadox/database-web-library/migration";
import type { CodeMigration, Migration } from "@sharadox/database-web-library/migration/type";
import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import { encryptAccountFields } from "@sharadox/account-web-library/account-field-encrypt";
import type { AccountMigrateOptions } from "@sharadox/account-web-library/account-migration/type";

/** The table that records which account migrations a database has applied (apart from the application's own). */
export const ACCOUNT_MIGRATION_TABLE = "account_migration";

/** The four ways of an Action, as 0007 makes their tables (frozen with the migration). */
const ROLE_AND_WAY_WAYS = ["create", "read", "write", "delete"] as const;

/**
 * How 0007 converts the account system's Actions of 0.11 (in an Application that has any of them) to an Action and a
 * way; `null` drops it (nothing checked it). Any other Action keeps its identifier and gets the `write` way.
 */
const ROLE_AND_WAY_ACTIONS: readonly (readonly [string, string, string] | readonly [string, null, null])[] = [
  ["account-read", "account", "read"],
  ["account-language-read", "account-language", "read"],
  ["identifier-availability", "identifier-availability", "read"],
  ["avatar-read", "avatar", "read"],
  ["authentication-method-list", "authentication-method", "read"],
  ["access-list", "access", "read"],
  ["communication-list", "communication", "read"],
  ["communication-setting-list", "communication-setting", "read"],
  ["authorization-group-membership-list", "account-role", "read"],
  ["application-list", "application", "read"],
  ["application-detail", "application", "read"],
  ["application-language-list", "application-language", "read"],
  ["application-account-list", "application-account", "read"],
  ["rule-list", "rule", "read"],
  ["punishment-list", "issued-punishment", "read"],
  ["punishment-review-list", "punishment-review", "read"],
  ["authentication-method-requirement", "authentication-method-requirement", "write"],
  ["authenticator-application-addition", "authenticator-application", "create"],
  ["authenticator-application-removal", "authenticator-application", "delete"],
  ["access-deletion", "access", "delete"],
  ["access-deletion-all", "access", "delete"],
  ["communication-read", "communication", "write"],
  ["communication-deletion", "communication", "delete"],
  ["communication-disabling", "communication-setting", "write"],
  ["communication-enabling", "communication-setting", "write"],
  ["avatar-change", "avatar", "write"],
  ["avatar-removal", "avatar", "delete"],
  ["application-creation", "application", "create"],
  ["application-deletion", "application", "delete"],
  ["application-address-addition", "application-address", "create"],
  ["application-address-removal", "application-address", "delete"],
  ["application-secret-creation", "application-secret", "create"],
  ["application-secret-removal", "application-secret", "delete"],
  ["application-language-change", "application-language", "write"],
  ["action-definition", "action", "write"],
  ["action-deletion", "action", "delete"],
  ["authorization-group-creation", "role", "create"],
  ["authorization-group-deletion", "role", "delete"],
  ["authorization-group-grant", "role-action", "write"],
  ["authorization-group-revocation", "role-action", "delete"],
  ["authorization-group-member-addition", "role-assignment", "create"],
  ["authorization-group-member-removal", "role-assignment", "delete"],
  ["rule-definition", "rule", "write"],
  ["rule-deletion", "rule", "delete"],
  ["punishment-issue", "issued-punishment", "create"],
  ["punishment-lifting", "issued-punishment", "delete"],
  ["punishment-review-decision", "punishment-review-decision", "create"],
  ["account-name-change", "account-name", "write"],
  ["account-language-change", "account-language", "write"],
  ["identifier-change", "identifier", "write"],
  ["contact-addition", "contact", "create"],
  ["contact-removal", "contact", "delete"],
  ["access-creation", "access", "create"],
  ["account-deletion", "account", "delete"],
  ["application-account-deletion", "application-account", "delete"],
  ["account-export", "account-export", "read"],
  ["punishment-review-request", "punishment-review", "create"],
  ["ban-read", "account-punishment", "read"],
  ["sign-out", "sign-in", "delete"],
  ["account-addition", null, null],
];

/** The tables 0007 left to the libraries that own them, which 0008 gives the audit columns too. */
const ROLE_AND_WAY_UNAUDITED = [
  "account_migration",
  "protection_migration",
  "rate_limit_bucket",
  "spending_cap_usage",
  "used_challenge",
];

const quote = (value: string | null) => (value === null ? "null" : `'${value}'`);

/** Each way's tables and checks. */
const wayTables = (way: string) => `
      create table action_${way} (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        action_id uuid not null unique references action (id) on delete cascade
      );
      create constraint trigger action_${way}_action_way after delete or update on action_${way}
        deferrable initially deferred for each row execute function action_way_gone();

      create table authentication_required_action_${way} (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        action_${way}_id uuid not null unique references action_${way} (id) on delete cascade
      );

      create table role_action_${way} (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        role_id uuid not null references role (id) on delete cascade,
        action_${way}_id uuid not null references action_${way} (id) on delete cascade,
        constraint role_action_${way}_key unique (role_id, action_${way}_id)
      );
      create index role_action_${way}_action on role_action_${way} (action_${way}_id);
      create trigger role_action_${way}_same_application before insert or update on role_action_${way}
        for each row execute function way_same_application('${way}', 'role');
      create table role_action_${way}_permission (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        role_action_${way}_id uuid not null unique references role_action_${way} (id) on delete cascade
      );
      create table role_action_${way}_prohibition (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        role_action_${way}_id uuid not null unique references role_action_${way} (id) on delete cascade
      );
      create constraint trigger role_action_${way}_type after insert or update on role_action_${way}
        deferrable initially deferred for each row execute function role_action_type_check('${way}');
      create constraint trigger role_action_${way}_permission_type after insert or update or delete
        on role_action_${way}_permission
        deferrable initially deferred for each row execute function role_action_type_check('${way}');
      create constraint trigger role_action_${way}_prohibition_type after insert or update or delete
        on role_action_${way}_prohibition
        deferrable initially deferred for each row execute function role_action_type_check('${way}');

      create table access_action_${way} (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        access_id uuid not null references access (id) on delete cascade,
        action_${way}_id uuid not null references action_${way} (id) on delete cascade,
        constraint access_action_${way}_key unique (access_id, action_${way}_id)
      );
      create index access_action_${way}_action on access_action_${way} (action_${way}_id);
      create trigger access_action_${way}_same_application before insert or update on access_action_${way}
        for each row execute function way_same_application('${way}', 'access');

      -- The converted Actions: one way row per Action and way, its requirement, the grants and the Accesses.
      insert into action_${way} (action_id)
        select distinct survivor_id from action_conversion where way = '${way}';
      insert into authentication_required_action_${way} (action_${way}_id)
        select action_${way}.id from action_${way} join action_conversion on action_conversion.survivor_id = action_${way}.action_id
        where action_conversion.way = '${way}' group by action_${way}.id having bool_or(action_conversion.required);
      insert into role_action_${way} (role_id, action_${way}_id)
        select distinct grant_row.role_id, action_${way}.id from authorization_group_action grant_row
        join action_conversion on action_conversion.old_id = grant_row.action_id and action_conversion.way = '${way}'
        join action_${way} on action_${way}.action_id = action_conversion.survivor_id;
      insert into role_action_${way}_permission (role_action_${way}_id) select id from role_action_${way};
      insert into access_action_${way} (access_id, action_${way}_id)
        select distinct access_action.access_id, action_${way}.id from access_action
        join action_conversion on action_conversion.old_id = access_action.action_id and action_conversion.way = '${way}'
        join action_${way} on action_${way}.action_id = action_conversion.survivor_id;
`;

/** The values of each type 0013 makes a table for (frozen with the migration). */
const TYPE_TABLE_ACCESS = ["human", "artificial-intelligence", "application"] as const;
const TYPE_TABLE_FILE = ["png", "jpeg", "gif", "webp", "avif", "svg"] as const;
const TYPE_TABLE_STAGE = [
  ["six-months", "six_months"],
  ["three-months", "three_months"],
  ["one-month", "one_month"],
] as const;
const TYPE_TABLE_LANGUAGE = [
  ["en", "english"],
  ["pt", "portuguese"],
] as const;
const snake = (value: string) => value.replaceAll("-", "_");

const typeTableMigration = `
      -- A table can't change with checks pending: they run now, then wait for the commit again.
      set constraints all immediate;
      set constraints all deferred;

      -- How many type rows a thing has, checked at commit. Arguments: the rule, the thing's table, the column naming
      -- it in its type tables, then those tables.
      create function type_count_check() returns trigger
      language plpgsql set search_path = index as $$
      declare
        rule text := tg_argv[0];
        thing text := tg_argv[1];
        link text := tg_argv[2];
        candidates uuid[] := array[]::uuid[];
        candidate uuid;
        present boolean;
        counted integer;
        total integer;
        position integer;
      begin
        if tg_table_name = thing then
          candidates := array[(to_jsonb(new) ->> 'id')::uuid];
        else
          if tg_op <> 'INSERT' then candidates := candidates || (to_jsonb(old) ->> link)::uuid; end if;
          if tg_op <> 'DELETE' then candidates := candidates || (to_jsonb(new) ->> link)::uuid; end if;
        end if;
        foreach candidate in array candidates loop
          execute format('select exists (select 1 from %I where id = $1)', thing) into present using candidate;
          continue when not present;
          total := 0;
          for position in 3 .. tg_nargs - 1 loop
            execute format('select count(*) from %I where %I = $1', tg_argv[position], link) into counted using candidate;
            total := total + counted;
          end loop;
          if (rule = 'exactly-one' and total <> 1) or (rule = 'at-least-one' and total < 1)
            or (rule = 'at-most-one' and total > 1) then
            raise exception '% has % type rows (%)', thing, total, rule using errcode = '23514';
          end if;
        end loop;
        return null;
      end $$;

      -- Accesses: one table per type, exactly one row each (switchable inside a transaction). The index on an
      -- Access's Application gives its name to the application type's table.
      alter index access_application rename to access_application_id;
      ${TYPE_TABLE_ACCESS.map((type) => createTypeTable(`access_${snake(type)}`, "access")).join("")}
      ${TYPE_TABLE_ACCESS.map(
        (type) => `
      insert into access_${snake(type)} (access_id, created_at, created_by)
        select access.id, access.created_at, access.created_by from access
        join access_kind on access_kind.id = access.access_kind_id where access_kind.identifier = '${type}';`,
      ).join("")}
      drop trigger access_kind_fixed on access;
      drop function access_kind_fixed();
      alter table access drop column access_kind_id;
      drop table access_kind;

      -- Communications: on the application (the bell), on Contacts, or both; at least one.
      ${["application", "contact"].map((type) => createTypeTable(`communication_${type}`, "communication")).join("")}
      ${["application", "contact"]
        .map(
          (type) => `
      insert into communication_${type} (communication_id, created_at, created_by)
        select pair.communication_id, pair.created_at, pair.created_by from communication_communication_type pair
        join communication_type on communication_type.id = pair.communication_type_id
        where communication_type.identifier = '${type}';`,
        )
        .join("")}
      create or replace function communication_every_type() returns trigger
      language plpgsql set search_path = index as $$
      begin
        insert into communication_application (communication_id) values (new.id);
        insert into communication_contact (communication_id) values (new.id);
        return null;
      end $$;
      create or replace function application_communication_on_type() returns trigger
      language plpgsql set search_path = index as $$
      begin
        if not exists (select 1 from communication_application where communication_id = new.communication_id) then
          raise exception 'a communication goes only on its types' using errcode = '23514';
        end if;
        return new;
      end $$;
      drop table communication_communication_type;
      drop table communication_type;

      -- Punishment Review decisions: upheld (lifting one deletes the issued Punishment, so it keeps no decision).
      do $$
      begin
        if exists (select 1 from punishment_review_decision decision
          join punishment_review_outcome outcome on outcome.id = decision.punishment_review_outcome_id
          where outcome.identifier <> 'upheld') then
          raise exception 'a punishment review decision has an outcome other than upheld' using errcode = '23514';
        end if;
      end $$;
      ${createTypeTable("punishment_review_decision_upheld", "punishment_review_decision")}
      insert into punishment_review_decision_upheld (punishment_review_decision_id, created_at, created_by)
        select id, created_at, created_by from punishment_review_decision;
      alter table punishment_review_decision drop column punishment_review_outcome_id;
      drop table punishment_review_outcome;

      -- Inactivity warnings: one table per stage, a row per account warned at it (the months live in the code).
      ${TYPE_TABLE_STAGE.map(([, table]) => createTypeTable(`inactivity_warning_${table}`, "account")).join("")}
      ${TYPE_TABLE_STAGE.map(
        ([identifier, table]) => `
      insert into inactivity_warning_${table} (account_id, created_at, created_by)
        select warning.account_id, warning.created_at, warning.created_by from inactivity_warning warning
        join inactivity_warning_stage stage on stage.id = warning.inactivity_warning_stage_id
        where stage.identifier = '${identifier}';`,
      ).join("")}
      drop table inactivity_warning;
      drop table inactivity_warning_stage;

      -- Files: one table per type (its media type and extension live in the code) and one per use (area and thing).
      do $$
      begin
        if exists (select 1 from file join file_type on file_type.id = file.file_type_id
          where file_type.identifier not in (${TYPE_TABLE_FILE.map((type) => `'${type}'`).join(", ")})) then
          raise exception 'a file has a type without its own table' using errcode = '23514';
        end if;
        if exists (select 1 from file join file_area on file_area.id = file.file_area_id
          join file_thing on file_thing.id = file.file_thing_id
          where (file_area.identifier, file_thing.identifier) <> ('account', 'avatar')) then
          raise exception 'a file has a use without its own table' using errcode = '23514';
        end if;
      end $$;
      ${TYPE_TABLE_FILE.map((type) => createTypeTable(`file_${type}`, "file")).join("")}
      ${createTypeTable("file_account_avatar", "file")}
      ${TYPE_TABLE_FILE.map(
        (type) => `
      insert into file_${type} (file_id, created_at, created_by)
        select file.id, file.created_at, file.created_by from file
        join file_type on file_type.id = file.file_type_id where file_type.identifier = '${type}';`,
      ).join("")}
      insert into file_account_avatar (file_id, created_at, created_by) select id, created_at, created_by from file;
      alter table file drop column file_type_id, drop column file_area_id, drop column file_thing_id;
      drop table file_type;
      drop table file_area;
      drop table file_thing;

      -- Languages (English and Portuguese only): the one an account chose, at most one, and those an Application speaks.
      ${TYPE_TABLE_LANGUAGE.map(([, word]) => createTypeTable(`account_language_${word}`, "account")).join("")}
      ${TYPE_TABLE_LANGUAGE.map(([, word]) => createTypeTable(`application_language_${word}`, "application")).join("")}
      ${TYPE_TABLE_LANGUAGE.map(
        ([identifier, word]) => `
      insert into account_language_${word} (account_id, created_at, created_by)
        select chosen.account_id, chosen.created_at, chosen.created_by from account_language chosen
        join language on language.id = chosen.language_id where lower(language.identifier) = '${identifier}';
      insert into application_language_${word} (application_id, created_at, created_by)
        select spoken.application_id, spoken.created_at, spoken.created_by from application_language spoken
        join language on language.id = spoken.language_id where lower(language.identifier) = '${identifier}';`,
      ).join("")}
      drop table account_language;
      drop table application_language;
      drop table language;
      drop function account_language_identifier(text);

      -- The checks, now that the rows are in.
      ${createTypeCheck(
        "access",
        TYPE_TABLE_ACCESS.map((type) => `access_${snake(type)}`),
        "exactly-one",
      )}
      ${createTypeCheck("communication", ["communication_application", "communication_contact"], "at-least-one")}
      ${createTypeCheck("punishment_review_decision", ["punishment_review_decision_upheld"], "exactly-one")}
      ${createTypeCheck(
        "file",
        TYPE_TABLE_FILE.map((type) => `file_${type}`),
        "exactly-one",
      )}
      ${createTypeCheck("file", ["file_account_avatar"], "exactly-one", { name: "file_use" })}
      ${createTypeCheck(
        "account",
        TYPE_TABLE_LANGUAGE.map(([, word]) => `account_language_${word}`),
        "at-most-one",
      )}

      -- Contacts (Emails) and Authentication Methods (a Contact's or a device's) already had a table per type: now
      -- each has exactly one.
      do $$
      begin
        if exists (select 1 from contact where not exists (select 1 from email where email.contact_id = contact.id)) then
          raise exception 'a contact has no type' using errcode = '23514';
        end if;
        if exists (select 1 from authentication_method method where
          (select count(*) from contact_authentication_method part where part.authentication_method_id = method.id) +
          (select count(*) from device_authentication_method part where part.authentication_method_id = method.id) <> 1) then
          raise exception 'an authentication method has no single type' using errcode = '23514';
        end if;
      end $$;
      ${createTypeCheck("contact", ["email"], "exactly-one")}
      ${createTypeCheck(
        "authentication_method",
        ["contact_authentication_method", "device_authentication_method"],
        "exactly-one",
      )}
`;

/** 0013's language tables, by identifier. */
const LANGUAGE_RECORD_CARRIED = [
  ["en", "english"],
  ["pt", "portuguese"],
] as const;

const languageRecordMigration = `
      -- A table can't change with checks pending: they run now, then wait for the commit again.
      set constraints all immediate;
      set constraints all deferred;

      create function language_identifier(value text) returns boolean
      language sql immutable as $$ select value ~ '^[a-z]{2,3}(-[a-z0-9]{1,8})*$' and length(value) <= 35 $$;
      create table language (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        identifier text not null check (language_identifier(identifier))
      );
      create unique index language_identifier_key on language (lower(identifier));
      select audit_columns('language');
      insert into language (identifier) values ('en'), ('pt');
      -- English is the default and the fallback: it stays.
      create function language_default_kept() returns trigger
      language plpgsql set search_path = index as $$
      begin
        if old.identifier = 'en' then
          raise exception 'english stays, the default language' using errcode = '23514';
        end if;
        return case when tg_op = 'DELETE' then old else new end;
      end $$;
      create trigger language_default_kept before update of identifier or delete on language
        for each row execute function language_default_kept();

      create table application_language (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        application_id uuid not null references application (id) on delete cascade,
        language_id uuid not null references language (id) on delete cascade,
        unique (application_id, language_id)
      );
      create index application_language_language on application_language (language_id);
      select audit_columns('application_language');
      create table account_language (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        account_id uuid not null unique references account (id) on delete cascade,
        language_id uuid not null references language (id) on delete cascade
      );
      create index account_language_language on account_language (language_id);
      select audit_columns('account_language');

      -- 0013's rows, each kept whole (its id and audit columns): the audit trigger stays out of the copy.
      alter table application_language disable trigger audit;
      alter table account_language disable trigger audit;
      ${LANGUAGE_RECORD_CARRIED.map(
        ([identifier, word]) => `
      insert into application_language (id, application_id, language_id, created_at, created_by, last_updated_at,
        last_updated_by)
        select spoken.id, spoken.application_id, language.id, spoken.created_at, spoken.created_by,
          spoken.last_updated_at, spoken.last_updated_by
        from application_language_${word} spoken, language where language.identifier = '${identifier}';
      insert into account_language (id, account_id, language_id, created_at, created_by, last_updated_at,
        last_updated_by)
        select chosen.id, chosen.account_id, language.id, chosen.created_at, chosen.created_by,
          chosen.last_updated_at, chosen.last_updated_by
        from account_language_${word} chosen, language where language.identifier = '${identifier}';
      drop table application_language_${word};
      drop table account_language_${word};`,
      ).join("")}
      alter table application_language enable trigger audit;
      alter table account_language enable trigger audit;

      -- Every account has exactly one: English for those that never chose, and for every new account.
      insert into account_language (account_id, language_id)
        select account.id, language.id from account, language
        where language.identifier = 'en' and not exists (select 1 from account_language where account_id = account.id);
      create function account_language_default() returns trigger
      language plpgsql set search_path = index as $$
      begin
        insert into account_language (account_id, language_id) select new.id, id from language where identifier = 'en';
        return null;
      end $$;
      create trigger account_language_default after insert on account
        for each row execute function account_language_default();
      ${createTypeCheck("account", ["account_language"], "exactly-one", { name: "account_language" })}
`;

const roleAndWay = `
      -- Authorization Groups are Roles.
      alter table authorization_group rename to role;
      alter table account_authorization_group rename to account_role;
      alter table account_role rename column authorization_group_id to role_id;
      alter table authorization_group_action rename column authorization_group_id to role_id;
      do $$
      declare item record;
      begin
        for item in select conname, conrelid::regclass as owner from pg_constraint
          where connamespace = 'index'::regnamespace and conrelid in ('role'::regclass, 'account_role'::regclass) loop
          execute format('alter table %s rename constraint %I to %I', item.owner, item.conname,
            replace(replace(item.conname, 'authorization_group_id', 'role_id'), 'authorization_group', 'role'));
        end loop;
        for item in select indexname from pg_indexes
          where schemaname = 'index' and tablename in ('role', 'account_role') and indexname like '%authorization_group%' loop
          execute format('alter index %I rename to %I', item.indexname,
            replace(replace(item.indexname, 'account_authorization_group_group', 'account_role_role'),
              'authorization_group', 'role'));
        end loop;
      end $$;
      alter table account_role rename constraint account_role_account_id_role__key to account_role_key;
      drop trigger account_authorization_group_application_account on account_role;
      drop function membership_application_account();
      create function account_role_application_account() returns trigger
      language plpgsql set search_path = index as $$
      begin
        insert into application_account (account_id, application_id)
          select new.account_id, application_id from role where id = new.role_id
          on conflict (account_id, application_id) do nothing;
        return new;
      end $$;
      create trigger account_role_application_account before insert on account_role
        for each row execute function account_role_application_account();
      create or replace function application_account_gone() returns trigger
      language plpgsql set search_path = index as $$
      begin
        delete from account_role where account_id = old.account_id and role_id in
          (select id from role where application_id = old.application_id);
        delete from access where account_id = old.account_id and application_id = old.application_id;
        delete from authorization_code where account_id = old.account_id and application_id = old.application_id;
        return null;
      end $$;

      -- Issued Punishments: the Punishments given to accounts (until now "punishment").
      alter table punishment rename to issued_punishment;
      alter table punishment_identifier rename to issued_punishment_identifier;
      alter table issued_punishment_identifier rename column punishment_id to issued_punishment_id;
      alter table punishment_contact rename to issued_punishment_contact;
      alter table issued_punishment_contact rename column punishment_id to issued_punishment_id;
      alter table punishment_review rename column punishment_id to issued_punishment_id;
      alter table issued_punishment drop constraint punishment_rule_punishment_fkey;
      drop index punishment_rule;
      do $$
      declare item record;
      begin
        for item in select conname, conrelid::regclass as owner from pg_constraint
          where connamespace = 'index'::regnamespace and (conrelid in
            ('issued_punishment'::regclass, 'issued_punishment_identifier'::regclass, 'issued_punishment_contact'::regclass)
            or (conrelid = 'punishment_review'::regclass and conname like '%\\_punishment\\_id%')) loop
          execute format('alter table %s rename constraint %I to %I', item.owner, item.conname,
            case
              when item.conname = 'punishment_identifier_punishment_id_identifier_id_key' then 'issued_punishment_identifier_key'
              when item.conname = 'punishment_contact_punishment_id_contact_id_key' then 'issued_punishment_contact_key'
              when item.owner::text = 'punishment_review' then replace(item.conname, '_punishment_id', '_issued_punishment_id')
              else 'issued_' || replace(item.conname, '_punishment_id', '_issued_punishment_id')
            end);
        end loop;
      end $$;
      alter index punishment_identifier_identifier rename to issued_punishment_identifier_identifier;
      alter index punishment_contact_contact rename to issued_punishment_contact_contact;
      alter index punishment_review_punishment rename to punishment_review_issued_punishment;
      alter table issued_punishment add constraint issued_punishment_rule_id_fkey
        foreign key (rule_id) references rule (id) on delete cascade;
      create index issued_punishment_rule on issued_punishment (rule_id);
      create or replace function punishment_review_at_most_two() returns trigger
      language plpgsql set search_path = index as $$
      begin
        perform 1 from issued_punishment where id = new.issued_punishment_id for update;
        if (select count(*) from punishment_review where issued_punishment_id = new.issued_punishment_id) >= 2 then
          raise exception 'a punishment has at most two reviews' using errcode = '23514';
        end if;
        return new;
      end $$;

      -- Punishments: an Application's definitions, by identifier, each giving Roles; Rules link to them.
      create table punishment (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        application_id uuid not null references application (id) on delete cascade,
        identifier text not null constraint punishment_identifier_check check (account_defined_identifier(identifier))
      );
      create unique index punishment_identifier_key on punishment (application_id, lower(identifier));

      create function punishment_same_application() returns trigger
      language plpgsql set search_path = index as $$
      declare
        row_value jsonb := to_jsonb(new);
        first_application uuid;
        second_application uuid;
      begin
        select application_id into first_application from punishment where id = (row_value ->> 'punishment_id')::uuid;
        execute format('select application_id from %I where id = $1', tg_argv[0])
          into second_application using (row_value ->> (tg_argv[0] || '_id'))::uuid;
        if first_application is distinct from second_application then
          raise exception 'a punishment links only its own application''s %', tg_argv[0] using errcode = '23514';
        end if;
        return new;
      end $$;

      create table punishment_role (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        punishment_id uuid not null references punishment (id) on delete cascade,
        role_id uuid not null references role (id) on delete cascade,
        constraint punishment_role_key unique (punishment_id, role_id)
      );
      create index punishment_role_role on punishment_role (role_id);
      create trigger punishment_role_same_application before insert or update on punishment_role
        for each row execute function punishment_same_application('role');

      -- Each Punishment type in use in an Application becomes a Punishment there, giving a Role of the same identifier.
      create temporary table punishment_conversion on commit drop as
        select distinct rule.application_id, punishment_type.id as punishment_type_id, punishment_type.identifier
        from rule_punishment join rule on rule.id = rule_punishment.rule_id
        join punishment_type on punishment_type.id = rule_punishment.punishment_type_id
        union select rule.application_id, punishment_type.id, punishment_type.identifier from issued_punishment
        join rule on rule.id = issued_punishment.rule_id
        join punishment_type on punishment_type.id = issued_punishment.punishment_type_id;
      insert into punishment (application_id, identifier) select application_id, identifier from punishment_conversion;
      insert into role (application_id, identifier) select application_id, identifier from punishment_conversion
        on conflict (application_id, lower(identifier)) do nothing;
      insert into punishment_role (punishment_id, role_id)
        select punishment.id, role.id from punishment
        join role on role.application_id = punishment.application_id and lower(role.identifier) = lower(punishment.identifier);

      alter table rule_punishment add column punishment_id uuid references punishment (id) on delete cascade;
      update rule_punishment set punishment_id = punishment.id from rule, punishment_type, punishment
        where rule.id = rule_punishment.rule_id and punishment_type.id = rule_punishment.punishment_type_id
          and punishment.application_id = rule.application_id and lower(punishment.identifier) = lower(punishment_type.identifier);
      alter table rule_punishment alter column punishment_id set not null;
      create table rule_punishment_duration (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        rule_punishment_id uuid not null unique references rule_punishment (id) on delete cascade,
        seconds integer not null check (seconds > 0)
      );
      insert into rule_punishment_duration (rule_punishment_id, seconds)
        select id, duration_seconds from rule_punishment where duration_seconds is not null;
      alter table rule_punishment drop column duration_seconds, drop column punishment_type_id;
      alter table rule_punishment_duration
        rename constraint rule_punishment_duration_seconds_check1 to rule_punishment_duration_seconds_check;
      alter table rule_punishment add constraint rule_punishment_key unique (rule_id, punishment_id);
      create index rule_punishment_punishment on rule_punishment (punishment_id);
      create trigger rule_punishment_same_application before insert or update on rule_punishment
        for each row execute function punishment_same_application('rule');

      alter table issued_punishment add column punishment_id uuid references punishment (id) on delete cascade;
      update issued_punishment set punishment_id = punishment.id from rule, punishment_type, punishment
        where rule.id = issued_punishment.rule_id and punishment_type.id = issued_punishment.punishment_type_id
          and punishment.application_id = rule.application_id and lower(punishment.identifier) = lower(punishment_type.identifier);
      alter table issued_punishment alter column punishment_id set not null;
      create index issued_punishment_punishment on issued_punishment (punishment_id);
      create trigger issued_punishment_same_application before insert or update on issued_punishment
        for each row execute function punishment_same_application('rule');
      create table issued_punishment_end (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        issued_punishment_id uuid not null unique references issued_punishment (id) on delete cascade,
        ends_at timestamptz not null
      );
      create index issued_punishment_end_ends_at on issued_punishment_end (ends_at);
      insert into issued_punishment_end (issued_punishment_id, ends_at)
        select id, ends_at from issued_punishment where ends_at is not null;
      alter table issued_punishment drop column ends_at, drop column punishment_type_id;
      drop table punishment_type;

      -- Actions are things with up to four ways (create, read, write, delete), at least one.
      create function action_way_require(target uuid) returns void
      language plpgsql set search_path = index as $$
      begin
        if exists (select 1 from action where id = target)
          and not exists (select 1 from action_create where action_id = target)
          and not exists (select 1 from action_read where action_id = target)
          and not exists (select 1 from action_write where action_id = target)
          and not exists (select 1 from action_delete where action_id = target) then
          raise exception 'an action has at least one way' using errcode = '23514';
        end if;
      end $$;
      create function action_way_added() returns trigger
      language plpgsql set search_path = index as $$
      begin
        perform action_way_require(new.id);
        return null;
      end $$;
      create function action_way_gone() returns trigger
      language plpgsql set search_path = index as $$
      begin
        perform action_way_require(old.action_id);
        return null;
      end $$;
      -- A Role's link to a way and an Access's specific Authorization stay within one Application.
      create function way_same_application() returns trigger
      language plpgsql set search_path = index as $$
      declare
        row_value jsonb := to_jsonb(new);
        found boolean;
      begin
        execute format('select exists (select 1 from %I owner join action on action.application_id = owner.application_id
            join %I way on way.action_id = action.id where owner.id = $1 and way.id = $2)',
          tg_argv[1], 'action_' || tg_argv[0])
          into found using (row_value ->> (tg_argv[1] || '_id'))::uuid, (row_value ->> ('action_' || tg_argv[0] || '_id'))::uuid;
        if not found then
          raise exception 'a % reaches only its own application''s actions', tg_argv[1] using errcode = '23514';
        end if;
        return new;
      end $$;
      -- A Role's link to a way is a Permission or a Prohibition: exactly one (checked at commit).
      create function role_action_type_check() returns trigger
      language plpgsql set search_path = index as $$
      declare
        link uuid;
        kinds integer;
      begin
        link := case when tg_table_name = 'role_action_' || tg_argv[0]
          then (to_jsonb(case when tg_op = 'DELETE' then old else new end) ->> 'id')::uuid
          else (to_jsonb(case when tg_op = 'DELETE' then old else new end) ->> ('role_action_' || tg_argv[0] || '_id'))::uuid end;
        execute format('select (select count(*) from %I where %I = $1) + (select count(*) from %I where %I = $1)
            from %I where id = $1',
          'role_action_' || tg_argv[0] || '_permission', 'role_action_' || tg_argv[0] || '_id',
          'role_action_' || tg_argv[0] || '_prohibition', 'role_action_' || tg_argv[0] || '_id',
          'role_action_' || tg_argv[0])
          into kinds using link;
        if kinds is not null and kinds <> 1 then
          raise exception 'a role''s link to an action is either a permission or a prohibition' using errcode = '23514';
        end if;
        return null;
      end $$;

      -- How each Action of 0.11 becomes an Action and a way (see ROLE_AND_WAY_ACTIONS).
      create temporary table action_map (old text, new text, way text) on commit drop;
      insert into action_map (old, new, way) values
        ${ROLE_AND_WAY_ACTIONS.map(([old, identifier, way]) => `(${quote(old)}, ${quote(identifier)}, ${quote(way)})`).join(",\n        ")};
      create temporary table action_conversion on commit drop as
        select action.id as old_id, action.application_id,
          coalesce(action_map.new, action.identifier) as identifier,
          case when action_map.old is null then 'write' else action_map.way end as way,
          exists (select 1 from authentication_required_action where action_id = action.id) as required
        from action left join action_map on action_map.old = action.identifier and action.application_id in (
          select application_id from action where identifier in ('sign-out', 'account-deletion', 'identifier-change'));
      alter table action_conversion add column survivor_id uuid;
      update action_conversion set survivor_id = first.survivor_id from (
        select old_id, first_value(old_id) over (partition by application_id, lower(identifier) order by old_id) as survivor_id
        from action_conversion where way is not null) first where first.old_id = action_conversion.old_id;
      -- An Access limited to dropped Actions only would be allowed everything without them: it goes.
      delete from access where id in (select access_action.access_id from access_action
        join action_conversion on action_conversion.old_id = access_action.action_id
        group by access_action.access_id having bool_and(action_conversion.way is null));
      ${ROLE_AND_WAY_WAYS.map(wayTables).join("")}
      drop table authorization_group_action, access_action, authentication_required_action;
      drop function authorization_group_action_same_application();
      drop function access_action_same_application();
      delete from action where id in (select old_id from action_conversion where survivor_id is distinct from old_id);
      update action set identifier = 'migrating-' || action.id from action_conversion
        where action_conversion.old_id = action.id and action.identifier <> action_conversion.identifier;
      update action set identifier = action_conversion.identifier from action_conversion
        where action_conversion.old_id = action.id and action.identifier like 'migrating-%';
      create constraint trigger action_way after insert or update on action
        deferrable initially deferred for each row execute function action_way_added();

      -- No null stands for a fact: an Access's expiry and its last Authentication are rows of their own.
      create table access_expiry (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        access_id uuid not null unique references access (id) on delete cascade,
        expires_at timestamptz not null
      );
      create index access_expiry_expires_at on access_expiry (expires_at);
      insert into access_expiry (access_id, expires_at) select id, expires_at from access where expires_at is not null;
      create table access_authentication (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        access_id uuid not null unique references access (id) on delete cascade,
        authenticated_at timestamptz not null
      );
      insert into access_authentication (access_id, authenticated_at)
        select id, authenticated_at from access where authenticated_at is not null;
      alter table access drop column expires_at, drop column authenticated_at;

      -- Audit: when and by which Application Account every row was made and last changed. The checks the conversion
      -- left for the commit run now (a table can't change with checks pending), then wait for the commit again.
      set constraints all immediate;
      set constraints all deferred;
      alter table access rename column created_at to create_at;
      alter table account rename column created_at to create_at;
      alter table application rename column created_at to create_at;
      alter table application_account rename column created_at to create_at;
      alter table application_communication rename column created_at to create_at;
      alter index application_communication_account rename to application_communication_account_create_at;
      alter table application_communication_read rename column read_at to create_at;
      alter table authentication_code rename column created_at to create_at;
      alter table authentication_method rename column created_at to create_at;
      alter table contact rename column created_at to create_at;
      alter table file rename column created_at to create_at;
      alter table identifier rename column created_at to create_at;
      alter table inactivity_warning rename column sent_at to create_at;
      alter table issued_punishment rename column created_at to create_at;
      alter table punishment_review rename column created_at to create_at;
      alter table punishment_review_decision rename column decided_at to create_at;
      do $$
      declare item record;
      begin
        for item in select conname, conrelid::regclass as owner from pg_constraint
          where connamespace = 'index'::regnamespace and contype = 'n'
            and conname ~ '_(created|read|sent|decided)_at_not_null$' loop
          execute format('alter table %s rename constraint %I to %I', item.owner, item.conname,
            regexp_replace(item.conname, '_(created|read|sent|decided)_at_not_null$', '_create_at_not_null'));
        end loop;
      end $$;
      create function audit_row() returns trigger
      language plpgsql set search_path = index as $$
      declare actor uuid := nullif(current_setting('index.actor', true), '')::uuid;
      begin
        if tg_op = 'INSERT' then
          new.create_by := coalesce(new.create_by, actor);
          new.last_update_at := new.create_at;
          new.last_update_by := new.create_by;
          return new;
        end if;
        -- Nothing changed but who made it (an Application Account that went): not an update of the row.
        if (to_jsonb(new) - array['create_by', 'last_update_by']) = (to_jsonb(old) - array['create_by', 'last_update_by']) then
          return new;
        end if;
        new.create_at := old.create_at;
        new.create_by := old.create_by;
        new.last_update_at := now();
        new.last_update_by := actor;
        return new;
      end $$;
      create function audit_columns(target text) returns void
      language plpgsql set search_path = index as $$
      begin
        -- Filling the new columns changes nothing the table's own triggers check.
        execute format('alter table %I disable trigger user', target);
        if not exists (select 1 from information_schema.columns
          where table_schema = 'index' and table_name = target and column_name = 'create_at') then
          execute format('alter table %I add column create_at timestamptz not null default now()', target);
          execute format('update %I set create_at = uuid_extract_timestamp(id)', target);
        end if;
        execute format('alter table %I alter column create_at set default now(),
          add column create_by uuid constraint %I references application_account (id) on delete set null,
          add column last_update_at timestamptz,
          add column last_update_by uuid constraint %I references application_account (id) on delete set null',
          target, target || '_create_by_fkey', target || '_last_update_by_fkey');
        execute format('update %I set last_update_at = create_at', target);
        execute format('alter table %I alter column last_update_at set not null', target);
        execute format('alter table %I enable trigger user', target);
        execute format('create trigger audit before insert or update on %I for each row execute function audit_row()', target);
      end $$;
      select audit_columns(tablename) from pg_tables where schemaname = 'index'
        and tablename not in (${ROLE_AND_WAY_UNAUDITED.map(quote).join(", ")});
`;

/**
 * The account system's tables as 0015 left them, the protection library's and both migration tables included: what
 * 0016 moves from `index` to `account` (frozen with the migration). Anything else in `index` (a main site's own
 * tables) stays.
 */
const ACCOUNT_SCHEMA_TABLES = [
  "access",
  "access_action_create",
  "access_action_delete",
  "access_action_read",
  "access_action_write",
  "access_application",
  "access_artificial_intelligence",
  "access_authentication",
  "access_expiry",
  "access_human",
  "account",
  "account_activity",
  "account_avatar",
  "account_contact",
  "account_identifier",
  "account_language",
  "account_migration",
  "account_role",
  "action",
  "action_create",
  "action_delete",
  "action_read",
  "action_write",
  "application",
  "application_account",
  "application_address",
  "application_communication",
  "application_communication_disabled",
  "application_communication_read",
  "application_language",
  "application_secret",
  "authentication_code",
  "authentication_method",
  "authentication_required_action_create",
  "authentication_required_action_delete",
  "authentication_required_action_read",
  "authentication_required_action_write",
  "authenticator_application",
  "authorization_code",
  "branch",
  "communication",
  "communication_application",
  "communication_contact",
  "contact",
  "contact_authentication_method",
  "contact_communication_disabled",
  "device_authentication_method",
  "email",
  "file",
  "file_account_avatar",
  "file_avif",
  "file_gif",
  "file_jpeg",
  "file_png",
  "file_svg",
  "file_webp",
  "identifier",
  "inactivity_warning_one_month",
  "inactivity_warning_six_months",
  "inactivity_warning_three_months",
  "issued_punishment",
  "issued_punishment_contact",
  "issued_punishment_end",
  "issued_punishment_identifier",
  "language",
  "protection_migration",
  "punishment",
  "punishment_review",
  "punishment_review_decision",
  "punishment_review_decision_upheld",
  "punishment_role",
  "rate_limit_bucket",
  "required_authentication_method",
  "required_communication",
  "role",
  "role_action_create",
  "role_action_create_permission",
  "role_action_create_prohibition",
  "role_action_delete",
  "role_action_delete_permission",
  "role_action_delete_prohibition",
  "role_action_read",
  "role_action_read_permission",
  "role_action_read_prohibition",
  "role_action_write",
  "role_action_write_permission",
  "role_action_write_prohibition",
  "rule",
  "rule_punishment",
  "rule_punishment_duration",
  "spending_cap_usage",
  "used_challenge",
];

/** The account system's functions as 0015 left them, which 0016 moves too (frozen with the migration). */
const ACCOUNT_SCHEMA_FUNCTIONS = [
  "account_defined_identifier",
  "account_language_default",
  "account_parts_after_change",
  "account_parts_after_insert",
  "account_require_parts",
  "account_role_application_account",
  "account_system_identifier",
  "action_way_added",
  "action_way_gone",
  "action_way_require",
  "after_creation",
  "application_account_gone",
  "application_account_used",
  "application_communication_on_type",
  "audit_columns",
  "audit_row",
  "authentication_method_part_deleted",
  "authenticator_application_deleted",
  "communication_disabled_not_required",
  "communication_every_type",
  "contact_authentication_method_same_account",
  "language_default_kept",
  "language_identifier",
  "punishment_review_at_most_two",
  "punishment_same_application",
  "required_communication_enabled",
  "role_action_type_check",
  "type_count_check",
  "way_same_application",
];

/** A frozen list as a Postgres text array, for 0016's SQL. */
const textArray = (items: readonly string[]) => `array[${items.map((item) => quote(item)).join(", ")}]::text[]`;

const accountSchemaMigration = `
  create schema if not exists account;
  do $$
  declare item record;
  begin
    -- Each table goes with its indexes, constraints (the deferrable constraint triggers too), triggers, owned
    -- sequences, rows and grants.
    for item in select relation.relname from pg_class relation
      where relation.relnamespace = 'index'::regnamespace and relation.relkind in ('r', 'p')
        and relation.relname = any(${textArray(ACCOUNT_SCHEMA_TABLES)})
    loop
      execute format('alter table index.%I set schema account', item.relname);
    end loop;
    for item in select procedure.oid::regprocedure::text as signature from pg_proc procedure
      where procedure.pronamespace = 'index'::regnamespace
        and procedure.proname = any(${textArray(ACCOUNT_SCHEMA_FUNCTIONS)})
    loop
      execute format('alter function %s set schema account', item.signature);
    end loop;
    for item in select procedure.oid::regprocedure::text as signature from pg_proc procedure
      where procedure.pronamespace = 'account'::regnamespace
        and array_to_string(procedure.proconfig, ',') like '%search_path=%'
    loop
      execute format('alter function %s set search_path = account', item.signature);
    end loop;
    -- The audit trigger reads who acts from account.actor (the actor module sets it), and audit_columns looks for
    -- columns in its own schema.
    for item in select procedure.oid from pg_proc procedure
      where procedure.pronamespace = 'account'::regnamespace and procedure.proname in ('audit_row', 'audit_columns')
    loop
      execute replace(replace(pg_get_functiondef(item.oid), '''index.actor''', '''account.actor'''),
        'table_schema = ''index''', 'table_schema = current_schema()');
    end loop;
    if exists (select 1 from pg_roles where rolname = 'backup_reader') then
      grant usage on schema account to backup_reader;
      grant select on all tables in schema account to backup_reader;
      alter default privileges in schema account grant select on tables to backup_reader;
    end if;
    -- An index left empty goes, and new sessions start in account; one still holding a main site's tables stays,
    -- with the defaults that name it.
    if not exists (select 1 from pg_class where relnamespace = 'index'::regnamespace)
      and not exists (select 1 from pg_proc where pronamespace = 'index'::regnamespace)
      and not exists (select 1 from pg_type where typnamespace = 'index'::regnamespace)
    then
      drop schema index;
      execute format('alter database %I set search_path = account', current_database());
      execute format('alter role %I set search_path = account', current_user);
      if exists (select 1 from pg_roles where rolname = 'backup_reader') then
        alter role backup_reader set search_path = account;
      end if;
    end if;
  end $$;
  set search_path = account;
`;

/**
 * 0017: sub-Applications. An Application may be a sub-Application of one other (its parent), one level deep: a
 * person's sign-in Access of the parent works for the sub-Application's Actions (`may`), and a Punishment of the
 * parent may give Roles of its sub-Applications (its Ban gives their Ban Roles), links that go when the
 * sub-Application stops being one.
 */
const subApplicationMigration = `
      create table sub_application (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        application_id uuid not null constraint sub_application_key unique references application (id) on delete cascade,
        parent_application_id uuid not null references application (id) on delete cascade,
        constraint sub_application_other check (application_id <> parent_application_id)
      );
      create index sub_application_parent on sub_application (parent_application_id);
      select audit_columns('sub_application');
      create function sub_application_one_level() returns trigger
      language plpgsql set search_path = account as $$
      begin
        if exists (select 1 from sub_application where application_id = new.parent_application_id)
          or exists (select 1 from sub_application where parent_application_id = new.application_id) then
          raise exception 'an application is a sub-application of an application that is none, and has none of its own'
            using errcode = '23514';
        end if;
        return new;
      end $$;
      create trigger sub_application_one_level before insert or update on sub_application
        for each row execute function sub_application_one_level();
      drop trigger punishment_role_same_application on punishment_role;
      create function punishment_role_application() returns trigger
      language plpgsql set search_path = account as $$
      begin
        if not exists (select 1 from punishment join role on role.id = new.role_id
          where punishment.id = new.punishment_id and (role.application_id = punishment.application_id
            or exists (select 1 from sub_application where sub_application.application_id = role.application_id
              and sub_application.parent_application_id = punishment.application_id))) then
          raise exception 'a punishment links only roles of its own application or of its sub-applications'
            using errcode = '23514';
        end if;
        return new;
      end $$;
      create trigger punishment_role_application before insert or update on punishment_role
        for each row execute function punishment_role_application();
      create function sub_application_gone() returns trigger
      language plpgsql set search_path = account as $$
      begin
        if tg_op = 'UPDATE' and old.application_id = new.application_id
          and old.parent_application_id = new.parent_application_id then
          return null;
        end if;
        delete from punishment_role
          where role_id in (select id from role where application_id = old.application_id)
          and punishment_id in (select id from punishment where application_id = old.parent_application_id);
        return null;
      end $$;
      create trigger sub_application_gone after delete or update on sub_application
        for each row execute function sub_application_gone();
`;

/**
 * 0018: a Role's identifier is unique across every Application, without regard to case, so a Role can be named
 * anywhere (an `@manager` tag) without saying whose it is (owner's decision, 2026-12-21). An identifier repeated
 * between Applications stays the first Application's (by creation); each later one's becomes its own identifier, a
 * hyphen and the old identifier, cut to the 100 characters an identifier may have. As identifiers no longer tell an
 * Application's Index Role, it is a type of Role (`role_index`: one per Application, of that Application), marked
 * on every Role whose identifier was `index`.
 */
const roleIdentifierGlobalMigration = `
      alter table role add constraint role_application_key unique (id, application_id);
      create table role_index (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        role_id uuid not null constraint role_index_key unique,
        application_id uuid not null constraint role_index_application_key unique,
        constraint role_index_role_fkey foreign key (role_id, application_id)
          references role (id, application_id) on delete cascade
      );
      select audit_columns('role_index');
      insert into role_index (role_id, application_id)
        select id, application_id from role where lower(identifier) = 'index';
      update role set identifier = left(repeated.application_identifier || '-' || role.identifier, 100)
        from (
          select role.id, application.identifier as application_identifier, row_number() over (
            partition by lower(role.identifier) order by application.created_at, application.id) as rank
          from role join application on application.id = role.application_id
        ) repeated
        where repeated.id = role.id and repeated.rank > 1;
      drop index role_identifier_key;
      create unique index role_identifier_key on role (lower(identifier));
`;

/** The ways a passkey's authenticator may be reached (WebAuthn's transports), one presence table each (0019). */
const PASSKEY_TRANSPORT_TABLES = ["ble", "cable", "hybrid", "internal", "nfc", "smart_card", "usb"] as const;

/**
 * 0019: passkeys and the account's keys (the workspace plan 2026-12-26-privacy-encryption, "Data model"). A passkey
 * is a second type of Device, beside the Authenticator Application, and every Device is now exactly one of the two
 * (checked at commit). A passkey keeps its WebAuthn credential (identifier, COSE public key, signature counter), its
 * transports (one presence table each: a fixed classification, never a text column of type values) and whether its
 * authenticator gives the PRF extension (`passkey_prf`). An account's keys are one record per generation (the newest
 * is current): its public keys and its private keys encrypted end to end under the account key, which the server
 * keeps only wrapped, by the recovery phrase (`account_key_recovery_wrap`) and by each passkey giving PRF
 * (`account_key_passkey_wrap`, a passkey of the same account). An Access may keep a device share
 * (`access_device_share`, encrypted with the server's key) and, for an artificial-intelligence Access, its own
 * public keys (`access_key`). WebAuthn challenges are kept by their hash for single use (`passkey_challenge`), a
 * registration's naming its account (`passkey_challenge_account`). Everything goes with what it belongs to.
 */
const passkeyAndAccountKeyMigration = `
      do $$
      begin
        if exists (select 1 from device_authentication_method device
          where (select count(*) from authenticator_application part
            where part.device_authentication_method_id = device.id) <> 1) then
          raise exception 'a device authentication method has no single type' using errcode = '23514';
        end if;
      end $$;
      create table passkey (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        device_authentication_method_id uuid not null unique
          references device_authentication_method (id) on delete cascade,
        credential_identifier text not null unique,
        public_key bytea not null,
        sign_count bigint not null check (sign_count >= 0)
      );
      select audit_columns('passkey');
      create function passkey_deleted() returns trigger
      language plpgsql set search_path = account as $$
      begin
        delete from device_authentication_method where id = old.device_authentication_method_id;
        return null;
      end $$;
      create trigger passkey_deleted after delete on passkey
        for each row execute function passkey_deleted();
      ${createTypeCheck("device_authentication_method", ["authenticator_application", "passkey"], "exactly-one", {
        name: "device_authentication_method_device_type",
      })}
      ${createTypeTable("passkey_prf", "passkey")}
      ${PASSKEY_TRANSPORT_TABLES.map((transport) => createTypeTable(`passkey_transport_${transport}`, "passkey")).join("")}

      create table account_key (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        account_id uuid not null references account (id) on delete cascade,
        generation integer not null check (generation >= 1),
        encryption_public_key text not null,
        signing_public_key text not null,
        private_key_ciphertext text not null,
        constraint account_key_generation_key unique (account_id, generation)
      );
      select audit_columns('account_key');
      create table account_key_passkey_wrap (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        account_key_id uuid not null references account_key (id) on delete cascade,
        passkey_id uuid not null unique references passkey (id) on delete cascade,
        salt text not null,
        wrapped_key text not null
      );
      create index account_key_passkey_wrap_account_key on account_key_passkey_wrap (account_key_id);
      select audit_columns('account_key_passkey_wrap');
      create function account_key_passkey_wrap_same_account() returns trigger
      language plpgsql set search_path = account as $$
      begin
        if not exists (select 1 from account_key
          join authentication_method method on method.account_id = account_key.account_id
          join device_authentication_method device on device.authentication_method_id = method.id
          join passkey on passkey.device_authentication_method_id = device.id
          where account_key.id = new.account_key_id and passkey.id = new.passkey_id) then
          raise exception 'a passkey wrap is of a passkey of the account key''s own account' using errcode = '23514';
        end if;
        return new;
      end $$;
      create trigger account_key_passkey_wrap_same_account before insert or update on account_key_passkey_wrap
        for each row execute function account_key_passkey_wrap_same_account();
      create table account_key_recovery_wrap (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        account_key_id uuid not null unique references account_key (id) on delete cascade,
        wrapped_key text not null
      );
      select audit_columns('account_key_recovery_wrap');

      create table access_device_share (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        access_id uuid not null unique references access (id) on delete cascade,
        share_ciphertext text not null
      );
      select audit_columns('access_device_share');
      create table access_key (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        access_id uuid not null unique references access (id) on delete cascade,
        encryption_public_key text not null,
        signing_public_key text not null
      );
      select audit_columns('access_key');

      create table passkey_challenge (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        challenge_hash text not null unique,
        expires_at timestamptz not null
      );
      create index passkey_challenge_expiry on passkey_challenge (expires_at);
      select audit_columns('passkey_challenge');
      create table passkey_challenge_account (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        passkey_challenge_id uuid not null unique references passkey_challenge (id) on delete cascade,
        account_id uuid not null references account (id) on delete cascade
      );
      create index passkey_challenge_account_account on passkey_challenge_account (account_id);
      select audit_columns('passkey_challenge_account');
`;

/**
 * 0021: the Communications an Application declares (a sub-Application's, set up by `setUpSubApplication`): each
 * declared by at most one Application, the only one that may send it through the account site
 * (`answerCommunicationSend`). Its words live in internationalization, never here; the link goes with the
 * Communication or the Application. And the Accesses that may do no Action at all (`access_no_action`, a presence
 * table): an Application's own from `client_credentials`, which only sends Communications, never taken for its owner.
 */
const declaredCommunicationMigration = `
      create table declared_communication (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        communication_id uuid not null constraint declared_communication_key unique
          references communication (id) on delete cascade,
        application_id uuid not null references application (id) on delete cascade
      );
      create index declared_communication_application on declared_communication (application_id);
      select audit_columns('declared_communication');
      ${createTypeTable("access_no_action", "access")}
`;

/**
 * 0022: Applications not open yet (owner's decision, 2026-12-27). `application_closed`, a presence table: a row means
 * the Application admits only the accounts its entry Role holds (its owner's, and the test accounts off production),
 * every other account refused (`may`'s `closed`). The entry Role is a type of Role (`role_entry`: one per
 * Application, of that Application, as `role_index`), `<rolePrefix>-entry` for a sub-Application, its members the
 * accounts let in.
 */
const applicationClosedMigration = `
      create table application_closed (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        application_id uuid not null unique references application (id) on delete cascade
      );
      select audit_columns('application_closed');
      create table role_entry (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        role_id uuid not null constraint role_entry_key unique,
        application_id uuid not null constraint role_entry_application_key unique,
        constraint role_entry_role_fkey foreign key (role_id, application_id)
          references role (id, application_id) on delete cascade
      );
      select audit_columns('role_entry');
`;

/**
 * The account tables, forward only: the account model of 2026-12-06 (`0001-account-model`), then Punishments with
 * their types, identifiers unique without regard to case, one Application per Access, activity and inactivity
 * warnings, and files under their git branch (`0002-punishment-and-identifier`), then languages (each Application's
 * and each account's one) and every kind as a table of its own, every flag as a table whose row means yes
 * (`0003-language-and-kind`). The database enforces the rules itself, as the last line behind the code: UUIDv7 ids, singular tables that each define
 * one thing, `on delete cascade` unless something must happen first (`restrict`: a Punishment keeps its Identifier and
 * Contacts, a stored file keeps its object), and, checked at commit, every account with exactly one Identifier and
 * at least one Contact Authentication Method.
 */
export const accountMigrations: (Migration | CodeMigration<AccountMigrateOptions>)[] = [
  {
    name: "0001-account-model",
    sql: `
      create function account_key_pattern(value text) returns boolean
      language sql immutable as $$ select value ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$' and length(value) <= 100 $$;

      create table account (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        name text not null
          check (length(name) between 1 and 50 and name = btrim(name) and name !~ '[[:cntrl:]]'),
        created_at timestamptz not null default now()
      );

      create table identifier (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        value text not null
          check (length(value) between 1 and 50 and value ~ '^[A-Za-z0-9]+([-_.][A-Za-z0-9]+)*$'),
        created_at timestamptz not null default now()
      );
      create unique index identifier_value_key on identifier (lower(value));

      create table account_identifier (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        account_id uuid not null unique references account (id) on delete cascade,
        identifier_id uuid not null unique references identifier (id) on delete cascade
      );

      create table contact (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        created_at timestamptz not null default now()
      );

      create table email (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        contact_id uuid not null unique references contact (id) on delete cascade,
        address text not null
          check (length(address) between 3 and 320 and address = lower(btrim(address)) and address ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
        -- Stored lowercase (checked above), so this is unique without regard to case.
        constraint email_address_key unique (address)
      );

      create table account_contact (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        account_id uuid not null references account (id) on delete cascade,
        contact_id uuid not null unique references contact (id) on delete cascade
      );
      create index account_contact_account on account_contact (account_id);

      create table authentication_method (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        account_id uuid not null references account (id) on delete cascade,
        required boolean not null default false,
        created_at timestamptz not null default now()
      );
      create index authentication_method_account on authentication_method (account_id);

      create table contact_authentication_method (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        authentication_method_id uuid not null unique references authentication_method (id) on delete cascade,
        account_contact_id uuid not null unique references account_contact (id) on delete cascade
      );

      create table device_authentication_method (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        authentication_method_id uuid not null unique references authentication_method (id) on delete cascade
      );

      create table authenticator_application (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        device_authentication_method_id uuid not null unique
          references device_authentication_method (id) on delete cascade,
        secret_ciphertext text not null,
        last_used_step integer not null default -1
      );

      -- A Contact method and its Contact belong to the same account.
      create function contact_authentication_method_same_account() returns trigger
      language plpgsql set search_path = public as $$
      begin
        if not exists (
          select 1 from authentication_method method join account_contact link on link.account_id = method.account_id
          where method.id = new.authentication_method_id and link.id = new.account_contact_id
        ) then
          raise exception 'a contact authentication method and its contact belong to one account' using errcode = '23514';
        end if;
        return new;
      end $$;
      create trigger contact_authentication_method_same_account
        before insert or update on contact_authentication_method
        for each row execute function contact_authentication_method_same_account();

      -- What a method is made of goes with it: a method without its Contact or Device is no method.
      create function authentication_method_part_deleted() returns trigger
      language plpgsql set search_path = public as $$
      begin
        delete from authentication_method where id = old.authentication_method_id;
        return null;
      end $$;
      create trigger contact_authentication_method_deleted after delete on contact_authentication_method
        for each row execute function authentication_method_part_deleted();
      create trigger device_authentication_method_deleted after delete on device_authentication_method
        for each row execute function authentication_method_part_deleted();
      create function authenticator_application_deleted() returns trigger
      language plpgsql set search_path = public as $$
      begin
        delete from device_authentication_method where id = old.device_authentication_method_id;
        return null;
      end $$;
      create trigger authenticator_application_deleted after delete on authenticator_application
        for each row execute function authenticator_application_deleted();

      -- Every account: exactly one Identifier, and at least one Contact Authentication Method (checked at commit).
      create function account_require_parts(target uuid) returns void
      language plpgsql set search_path = public as $$
      begin
        if not exists (select 1 from account where id = target) then
          return;
        end if;
        if not exists (select 1 from account_identifier where account_id = target) then
          raise exception 'an account needs an identifier' using errcode = '23514';
        end if;
        if not exists (
          select 1 from contact_authentication_method method_contact
          join authentication_method method on method.id = method_contact.authentication_method_id
          where method.account_id = target
        ) then
          raise exception 'an account needs a contact authentication method' using errcode = '23514';
        end if;
      end $$;
      create function account_parts_after_insert() returns trigger
      language plpgsql set search_path = public as $$
      begin
        perform account_require_parts(new.id);
        return null;
      end $$;
      create function account_parts_after_change() returns trigger
      language plpgsql set search_path = public as $$
      begin
        perform account_require_parts(old.account_id);
        return null;
      end $$;
      create constraint trigger account_parts after insert on account
        deferrable initially deferred for each row execute function account_parts_after_insert();
      create constraint trigger account_identifier_parts after update or delete on account_identifier
        deferrable initially deferred for each row execute function account_parts_after_change();
      create constraint trigger authentication_method_parts after update or delete on authentication_method
        deferrable initially deferred for each row execute function account_parts_after_change();

      create table authentication_code (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        contact_id uuid not null references contact (id) on delete cascade,
        code_hash text not null,
        attempt_count integer not null default 0 check (attempt_count >= 0),
        created_at timestamptz not null default now(),
        expires_at timestamptz not null
      );
      create index authentication_code_contact on authentication_code (contact_id);
      create index authentication_code_expires_at on authentication_code (expires_at);

      create table application (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        key text not null unique check (account_key_pattern(key)),
        owner_account_id uuid not null references account (id) on delete cascade,
        created_at timestamptz not null default now()
      );
      create index application_owner on application (owner_account_id);

      create table application_address (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        application_id uuid not null references application (id) on delete cascade,
        address text not null check (length(address) between 1 and 2000),
        unique (application_id, address)
      );

      create table application_secret (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        application_id uuid not null unique references application (id) on delete cascade,
        secret_hash text not null
      );

      create table action (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        application_id uuid not null references application (id) on delete cascade,
        key text not null check (account_key_pattern(key)),
        requires_authentication boolean not null default false,
        unique (application_id, key)
      );

      create table authorization_group (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        application_id uuid not null references application (id) on delete cascade,
        key text not null check (account_key_pattern(key)),
        unique (application_id, key)
      );

      create table authorization_group_action (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        authorization_group_id uuid not null references authorization_group (id) on delete cascade,
        action_id uuid not null references action (id) on delete cascade,
        unique (authorization_group_id, action_id)
      );
      create function authorization_group_action_same_application() returns trigger
      language plpgsql set search_path = public as $$
      begin
        if not exists (
          select 1 from authorization_group grouping join action on action.application_id = grouping.application_id
          where grouping.id = new.authorization_group_id and action.id = new.action_id
        ) then
          raise exception 'an authorization group grants only its own application''s actions' using errcode = '23514';
        end if;
        return new;
      end $$;
      create trigger authorization_group_action_same_application
        before insert or update on authorization_group_action
        for each row execute function authorization_group_action_same_application();

      create table account_authorization_group (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        account_id uuid not null references account (id) on delete cascade,
        authorization_group_id uuid not null references authorization_group (id) on delete cascade,
        unique (account_id, authorization_group_id)
      );
      create index account_authorization_group_group on account_authorization_group (authorization_group_id);

      create table access (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        account_id uuid not null references account (id) on delete cascade,
        token_hash text not null unique,
        created_at timestamptz not null default now(),
        expires_at timestamptz,
        authenticated_at timestamptz
      );
      create index access_account on access (account_id);
      create index access_expires_at on access (expires_at) where expires_at is not null;

      create table access_action (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        access_id uuid not null references access (id) on delete cascade,
        action_id uuid not null references action (id) on delete cascade,
        unique (access_id, action_id)
      );

      create table access_application (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        access_id uuid not null unique references access (id) on delete cascade,
        application_id uuid not null references application (id) on delete cascade
      );

      create table rule (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        application_id uuid not null references application (id) on delete cascade,
        key text not null check (account_key_pattern(key)),
        unique (application_id, key)
      );

      create table rule_ban (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        rule_id uuid not null unique references rule (id) on delete cascade,
        duration_seconds integer check (duration_seconds > 0)
      );

      create table penalty (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        rule_id uuid not null references rule (id) on delete cascade,
        created_at timestamptz not null default now(),
        ends_at timestamptz,
        check (ends_at is null or ends_at > created_at)
      );
      create index penalty_ends_at on penalty (ends_at) where ends_at is not null;

      create table penalty_identifier (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        penalty_id uuid not null references penalty (id) on delete cascade,
        identifier_id uuid not null references identifier (id) on delete restrict,
        unique (penalty_id, identifier_id)
      );
      create index penalty_identifier_identifier on penalty_identifier (identifier_id);

      create table penalty_contact (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        penalty_id uuid not null references penalty (id) on delete cascade,
        contact_id uuid not null references contact (id) on delete restrict,
        unique (penalty_id, contact_id)
      );
      create index penalty_contact_contact on penalty_contact (contact_id);

      create table penalty_review (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        penalty_id uuid not null references penalty (id) on delete cascade,
        statement text not null check (length(statement) between 1 and 2000),
        created_at timestamptz not null default now()
      );
      create index penalty_review_penalty on penalty_review (penalty_id);
      create function penalty_review_at_most_two() returns trigger
      language plpgsql set search_path = public as $$
      begin
        perform 1 from penalty where id = new.penalty_id for update;
        if (select count(*) from penalty_review where penalty_id = new.penalty_id) >= 2 then
          raise exception 'a penalty has at most two reviews' using errcode = '23514';
        end if;
        return new;
      end $$;
      create trigger penalty_review_at_most_two before insert on penalty_review
        for each row execute function penalty_review_at_most_two();

      create table penalty_review_decision (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        penalty_review_id uuid not null unique references penalty_review (id) on delete cascade,
        outcome text not null check (outcome = 'upheld'),
        decided_at timestamptz not null default now()
      );

      create table authorization_code (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        application_id uuid not null references application (id) on delete cascade,
        account_id uuid not null references account (id) on delete cascade,
        code_hash text not null unique,
        code_challenge text not null check (code_challenge ~ '^[A-Za-z0-9_-]{43}$'),
        expires_at timestamptz not null
      );
      create index authorization_code_expires_at on authorization_code (expires_at);

      create table notification (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        account_id uuid not null references account (id) on delete cascade,
        key text not null check (account_key_pattern(key)),
        created_at timestamptz not null default now()
      );
      create index notification_account on notification (account_id, created_at);

      create table notification_read (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        notification_id uuid not null unique references notification (id) on delete cascade,
        read_at timestamptz not null default now()
      );

      create table communication_disabled (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        account_id uuid not null references account (id) on delete cascade,
        key text not null check (account_key_pattern(key) and key !~ '^authentication-code'),
        unique (account_id, key)
      );

      create table file (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        application_id uuid not null references application (id) on delete restrict,
        area text not null check (area ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*(/[a-z][a-z0-9]*(-[a-z0-9]+)*)*$'),
        extension text not null check (extension ~ '^[a-z0-9]{1,10}$'),
        content_type text not null check (content_type ~ '^[a-z]+/[a-z0-9.+-]+$'),
        byte_size integer not null check (byte_size > 0),
        created_at timestamptz not null default now()
      );
      create index file_application on file (application_id);

      create table account_avatar (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        account_id uuid not null unique references account (id) on delete restrict,
        file_id uuid not null unique references file (id) on delete restrict
      );
    `,
  },
  {
    name: "0002-punishment-and-identifier",
    sql: `
      -- Identifiers: one column name everywhere, unique without regard to case within its scope. The system's own
      -- are kebab-case; the ones an account defines for its Applications take any form (trimmed, no control
      -- characters, at most 100).
      create function account_system_identifier(value text) returns boolean
      language sql immutable as $$ select value ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$' and length(value) <= 100 $$;
      create function account_defined_identifier(value text) returns boolean
      language sql immutable as $$
        select length(value) between 1 and 100 and value = btrim(value) and value !~ '[[:cntrl:]]'
      $$;

      alter table application rename column key to identifier;
      alter table application drop constraint application_key_check, drop constraint application_key_key;
      alter table application add constraint application_identifier_check check (account_defined_identifier(identifier));
      create unique index application_identifier_key on application (lower(identifier));

      alter table action rename column key to identifier;
      alter table action drop constraint action_key_check, drop constraint action_application_id_key_key;
      alter table action add constraint action_identifier_check check (account_defined_identifier(identifier));
      create unique index action_identifier_key on action (application_id, lower(identifier));
      update action set identifier = 'punishment-review-request' where identifier = 'penalty-review-request';

      alter table authorization_group rename column key to identifier;
      alter table authorization_group
        drop constraint authorization_group_key_check, drop constraint authorization_group_application_id_key_key;
      alter table authorization_group
        add constraint authorization_group_identifier_check check (account_defined_identifier(identifier));
      create unique index authorization_group_identifier_key on authorization_group (application_id, lower(identifier));

      alter table rule rename column key to identifier;
      alter table rule drop constraint rule_key_check, drop constraint rule_application_id_key_key;
      alter table rule add constraint rule_identifier_check check (account_defined_identifier(identifier));
      create unique index rule_identifier_key on rule (application_id, lower(identifier));

      alter table notification rename column key to identifier;
      alter table notification drop constraint notification_key_check;
      alter table notification add constraint notification_identifier_check check (account_system_identifier(identifier));

      alter table communication_disabled rename column key to identifier;
      alter table communication_disabled
        drop constraint communication_disabled_key_check, drop constraint communication_disabled_account_id_key_key;
      alter table communication_disabled add constraint communication_disabled_identifier_check
        check (account_system_identifier(identifier) and identifier !~ '^authentication-code');
      create unique index communication_disabled_identifier_key on communication_disabled (account_id, lower(identifier));

      drop function account_key_pattern(text);

      -- Punishments (formerly Penalties): each has a type (Ban is the first); a type's own data goes in its own
      -- tables, so a new type is new tables, never new columns. A Rule carries its Punishments.
      create table punishment_type (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        identifier text not null check (account_system_identifier(identifier))
      );
      create unique index punishment_type_identifier_key on punishment_type (lower(identifier));
      insert into punishment_type (identifier) values ('ban');

      create table rule_punishment (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        rule_id uuid not null references rule (id) on delete cascade,
        punishment_type_id uuid not null references punishment_type (id) on delete cascade,
        duration_seconds integer check (duration_seconds > 0),
        unique (rule_id, punishment_type_id)
      );
      create index rule_punishment_type on rule_punishment (punishment_type_id);
      insert into rule_punishment (rule_id, punishment_type_id, duration_seconds)
        select rule_id, (select id from punishment_type where identifier = 'ban'), duration_seconds from rule_ban;

      create table punishment (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        rule_id uuid not null,
        punishment_type_id uuid not null,
        created_at timestamptz not null default now(),
        ends_at timestamptz,
        check (ends_at is null or ends_at > created_at),
        constraint punishment_rule_punishment_fkey foreign key (rule_id, punishment_type_id)
          references rule_punishment (rule_id, punishment_type_id) on delete cascade
      );
      create index punishment_rule on punishment (rule_id, punishment_type_id);
      create index punishment_ends_at on punishment (ends_at) where ends_at is not null;

      create table punishment_identifier (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        punishment_id uuid not null references punishment (id) on delete cascade,
        identifier_id uuid not null references identifier (id) on delete restrict,
        unique (punishment_id, identifier_id)
      );
      create index punishment_identifier_identifier on punishment_identifier (identifier_id);

      create table punishment_contact (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        punishment_id uuid not null references punishment (id) on delete cascade,
        contact_id uuid not null references contact (id) on delete restrict,
        unique (punishment_id, contact_id)
      );
      create index punishment_contact_contact on punishment_contact (contact_id);

      create table punishment_review (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        punishment_id uuid not null references punishment (id) on delete cascade,
        statement text not null check (length(statement) between 1 and 2000),
        created_at timestamptz not null default now()
      );
      create index punishment_review_punishment on punishment_review (punishment_id);

      create table punishment_review_decision (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        punishment_review_id uuid not null unique references punishment_review (id) on delete cascade,
        outcome text not null check (outcome = 'upheld'),
        decided_at timestamptz not null default now()
      );

      -- The old Penalties of Rules with a Ban become Ban Punishments (same ids); the others had no effect and go.
      insert into punishment (id, rule_id, punishment_type_id, created_at, ends_at)
        select penalty.id, penalty.rule_id, rule_punishment.punishment_type_id, penalty.created_at, penalty.ends_at
        from penalty join rule_punishment on rule_punishment.rule_id = penalty.rule_id;
      insert into punishment_identifier (id, punishment_id, identifier_id)
        select id, penalty_id, identifier_id from penalty_identifier where penalty_id in (select id from punishment);
      insert into punishment_contact (id, punishment_id, contact_id)
        select id, penalty_id, contact_id from penalty_contact where penalty_id in (select id from punishment);
      insert into punishment_review (id, punishment_id, statement, created_at)
        select id, penalty_id, statement, created_at from penalty_review where penalty_id in (select id from punishment);
      insert into punishment_review_decision (id, punishment_review_id, outcome, decided_at)
        select id, penalty_review_id, outcome, decided_at from penalty_review_decision
        where penalty_review_id in (select id from punishment_review);
      drop table penalty_review_decision, penalty_review, penalty_contact, penalty_identifier, penalty, rule_ban;
      drop function penalty_review_at_most_two();

      create function punishment_review_at_most_two() returns trigger
      language plpgsql set search_path = public as $$
      begin
        perform 1 from punishment where id = new.punishment_id for update;
        if (select count(*) from punishment_review where punishment_id = new.punishment_id) >= 2 then
          raise exception 'a punishment has at most two reviews' using errcode = '23514';
        end if;
        return new;
      end $$;
      create trigger punishment_review_at_most_two before insert on punishment_review
        for each row execute function punishment_review_at_most_two();

      -- An Access works for exactly one Application; its specific Authorizations are that Application's Actions.
      alter table access add column application_id uuid references application (id) on delete cascade;
      update access set application_id = link.application_id from access_application link where link.access_id = access.id;
      delete from access where application_id is null;
      alter table access alter column application_id set not null;
      drop table access_application;
      create index access_application on access (application_id);
      create function access_action_same_application() returns trigger
      language plpgsql set search_path = public as $$
      begin
        if not exists (
          select 1 from access join action on action.application_id = access.application_id
          where access.id = new.access_id and action.id = new.action_id
        ) then
          raise exception 'an access is authorized only for its own application''s actions' using errcode = '23514';
        end if;
        return new;
      end $$;
      create trigger access_action_same_application before insert or update on access_action
        for each row execute function access_action_same_application();

      -- Activity, for deleting accounts idle for two years, and the warnings sent before.
      create table account_activity (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        account_id uuid not null unique references account (id) on delete cascade,
        active_on date not null
      );
      create index account_activity_active_on on account_activity (active_on);

      create table inactivity_warning (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        account_id uuid not null references account (id) on delete cascade,
        months_left smallint not null check (months_left in (6, 3, 1)),
        sent_at timestamptz not null default now(),
        unique (account_id, months_left)
      );

      -- Files: stored under their git branch, at <branch>/<area>/<thing>/<id>.<extension>.
      alter table file add column branch text, add column thing text;
      update file set
        branch = 'development',
        thing = case when position('/' in area) > 0 then replace(substr(area, position('/' in area) + 1), '/', '-') else 'file' end,
        area = split_part(area, '/', 1);
      alter table file alter column branch set not null, alter column thing set not null;
      alter table file drop constraint file_area_check;
      alter table file
        add constraint file_branch_check
          check (length(branch) <= 100 and branch ~ '^[a-z0-9]+([.-][a-z0-9]+)*$'),
        add constraint file_area_check check (account_system_identifier(area)),
        add constraint file_thing_check check (account_system_identifier(thing));
      create index file_branch on file (branch, created_at);
    `,
  },
  {
    name: "0003-language-and-kind",
    sql: `
      -- Every kind is a table of identifiers (no display text, unique without regard to case), and every flag is a
      -- table whose row means "yes": a new kind or capability is new rows or tables, never new columns.

      -- Languages, by BCP 47 identifier (en, pt-PT): which an Application speaks, and the one an account chose.
      create function account_language_identifier(value text) returns boolean
      language sql immutable as $$ select value ~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$' and length(value) <= 35 $$;
      create table language (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        identifier text not null check (account_language_identifier(identifier))
      );
      create unique index language_identifier_key on language (lower(identifier));
      insert into language (identifier) values ('en');

      create table application_language (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        application_id uuid not null references application (id) on delete cascade,
        language_id uuid not null references language (id) on delete cascade,
        unique (application_id, language_id)
      );
      create index application_language_language on application_language (language_id);

      create table account_language (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        account_id uuid not null unique references account (id) on delete cascade,
        language_id uuid not null references language (id) on delete cascade
      );
      create index account_language_language on account_language (language_id);

      -- Notification types.
      create table notification_type (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        identifier text not null check (account_system_identifier(identifier))
      );
      create unique index notification_type_identifier_key on notification_type (lower(identifier));
      insert into notification_type (identifier) select distinct lower(identifier) from notification;
      alter table notification add column notification_type_id uuid references notification_type (id) on delete cascade;
      update notification set notification_type_id = type.id
        from notification_type type where lower(type.identifier) = lower(notification.identifier);
      alter table notification alter column notification_type_id set not null;
      alter table notification drop column identifier;
      create index notification_notification_type on notification (notification_type_id);

      -- Communications, and the ones that can never be turned off.
      create table communication (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        identifier text not null check (account_system_identifier(identifier))
      );
      create unique index communication_identifier_key on communication (lower(identifier));
      insert into communication (identifier) values ('authentication-code'), ('contact-added'), ('inactivity-warning');

      create table required_communication (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        communication_id uuid not null unique references communication (id) on delete cascade
      );
      insert into required_communication (communication_id)
        select id from communication where identifier in ('authentication-code', 'contact-added');

      insert into communication (identifier) select distinct lower(identifier) from communication_disabled
        on conflict ((lower(identifier))) do nothing;
      alter table communication_disabled
        add column communication_id uuid references communication (id) on delete cascade;
      update communication_disabled set communication_id = communication.id
        from communication where lower(communication.identifier) = lower(communication_disabled.identifier);
      delete from communication_disabled
        where communication_id in (select communication_id from required_communication);
      alter table communication_disabled alter column communication_id set not null;
      alter table communication_disabled drop column identifier;
      alter table communication_disabled
        add constraint communication_disabled_account_id_communication_id_key unique (account_id, communication_id);
      create index communication_disabled_communication on communication_disabled (communication_id);

      create function communication_disabled_not_required() returns trigger
      language plpgsql set search_path = public as $$
      begin
        if exists (select 1 from required_communication where communication_id = new.communication_id) then
          raise exception 'a required communication can''t be turned off' using errcode = '23514';
        end if;
        return new;
      end $$;
      create trigger communication_disabled_not_required before insert or update on communication_disabled
        for each row execute function communication_disabled_not_required();
      create function required_communication_enabled() returns trigger
      language plpgsql set search_path = public as $$
      begin
        delete from communication_disabled where communication_id = new.communication_id;
        return null;
      end $$;
      create trigger required_communication_enabled after insert or update on required_communication
        for each row execute function required_communication_enabled();

      -- Required Authentication Methods.
      create table required_authentication_method (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        authentication_method_id uuid not null unique references authentication_method (id) on delete cascade
      );
      insert into required_authentication_method (authentication_method_id)
        select id from authentication_method where required;
      alter table authentication_method drop column required;

      -- Actions that require an Authentication.
      create table authentication_required_action (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        action_id uuid not null unique references action (id) on delete cascade
      );
      insert into authentication_required_action (action_id) select id from action where requires_authentication;
      alter table action drop column requires_authentication;

      -- Punishment Review outcomes.
      create table punishment_review_outcome (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        identifier text not null check (account_system_identifier(identifier))
      );
      create unique index punishment_review_outcome_identifier_key on punishment_review_outcome (lower(identifier));
      insert into punishment_review_outcome (identifier) values ('upheld');
      alter table punishment_review_decision add column punishment_review_outcome_id uuid
        references punishment_review_outcome (id) on delete cascade;
      update punishment_review_decision set punishment_review_outcome_id = outcome_row.id
        from punishment_review_outcome outcome_row where outcome_row.identifier = punishment_review_decision.outcome;
      alter table punishment_review_decision alter column punishment_review_outcome_id set not null;
      alter table punishment_review_decision drop column outcome;
      create index punishment_review_decision_outcome on punishment_review_decision (punishment_review_outcome_id);

      -- Inactivity warning stages: each a number of months before the deletion.
      create table inactivity_warning_stage (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        identifier text not null check (account_system_identifier(identifier)),
        months_before_deletion smallint not null unique check (months_before_deletion between 1 and 23)
      );
      create unique index inactivity_warning_stage_identifier_key on inactivity_warning_stage (lower(identifier));
      insert into inactivity_warning_stage (identifier, months_before_deletion)
        values ('six-months', 6), ('three-months', 3), ('one-month', 1);
      alter table inactivity_warning add column inactivity_warning_stage_id uuid
        references inactivity_warning_stage (id) on delete cascade;
      update inactivity_warning set inactivity_warning_stage_id = stage.id
        from inactivity_warning_stage stage where stage.months_before_deletion = inactivity_warning.months_left;
      alter table inactivity_warning alter column inactivity_warning_stage_id set not null;
      alter table inactivity_warning drop column months_left;
      alter table inactivity_warning add constraint inactivity_warning_account_id_inactivity_warning_stage_id_key
        unique (account_id, inactivity_warning_stage_id);
      create index inactivity_warning_inactivity_warning_stage on inactivity_warning (inactivity_warning_stage_id);

      -- Files: their branch, area, thing and type are rows; each stays while a file uses it (restrict), so a
      -- file's object is always deleted before its row, and a branch's row goes last.
      create table branch (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        identifier text not null check (length(identifier) <= 100 and identifier ~ '^[a-z0-9]+([.-][a-z0-9]+)*$')
      );
      create unique index branch_identifier_key on branch (lower(identifier));
      create table file_area (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        identifier text not null check (account_system_identifier(identifier))
      );
      create unique index file_area_identifier_key on file_area (lower(identifier));
      create table file_thing (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        identifier text not null check (account_system_identifier(identifier))
      );
      create unique index file_thing_identifier_key on file_thing (lower(identifier));
      create table file_type (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        identifier text not null check (account_system_identifier(identifier)),
        content_type text not null unique check (content_type ~ '^[a-z]+/[a-z0-9.+-]+$'),
        extension text not null check (extension ~ '^[a-z0-9]{1,10}$')
      );
      create unique index file_type_identifier_key on file_type (lower(identifier));
      insert into file_type (identifier, content_type, extension) values
        ('png', 'image/png', 'png'), ('jpeg', 'image/jpeg', 'jpg'), ('gif', 'image/gif', 'gif'),
        ('webp', 'image/webp', 'webp'), ('avif', 'image/avif', 'avif'), ('svg', 'image/svg+xml', 'svg');

      insert into branch (identifier) select distinct branch from file;
      insert into file_area (identifier) select distinct area from file;
      insert into file_thing (identifier) select distinct thing from file;
      insert into file_type (identifier, content_type, extension)
        select distinct on (content_type) 'file-' || extension, content_type, extension from file
        where content_type not in (select content_type from file_type)
        order by content_type, extension;
      alter table file
        add column branch_id uuid references branch (id) on delete restrict,
        add column file_area_id uuid references file_area (id) on delete restrict,
        add column file_thing_id uuid references file_thing (id) on delete restrict,
        add column file_type_id uuid references file_type (id) on delete restrict;
      update file set
        branch_id = (select id from branch where identifier = file.branch),
        file_area_id = (select id from file_area where identifier = file.area),
        file_thing_id = (select id from file_thing where identifier = file.thing),
        file_type_id = (select id from file_type where content_type = file.content_type);
      alter table file
        alter column branch_id set not null,
        alter column file_area_id set not null,
        alter column file_thing_id set not null,
        alter column file_type_id set not null;
      alter table file
        drop column branch, drop column area, drop column thing, drop column extension, drop column content_type;
      create index file_branch on file (branch_id, created_at);
      create index file_file_area on file (file_area_id);
      create index file_file_thing on file (file_thing_id);
      create index file_file_type on file (file_type_id);
    `,
  },
  {
    name: "0004-communication-type-and-contact",
    sql: `
      -- A Notification is a Communication sent on the application type (the bell): one kind table, Communication.
      insert into communication (identifier) select identifier from notification_type
        on conflict ((lower(identifier))) do nothing;
      insert into communication (identifier) values ('punishment-issued'), ('punishment-review-decided')
        on conflict ((lower(identifier))) do nothing;
      alter table notification rename to application_communication;
      alter table application_communication
        add column communication_id uuid references communication (id) on delete cascade;
      update application_communication set communication_id = communication.id
        from notification_type, communication
        where notification_type.id = application_communication.notification_type_id
          and lower(communication.identifier) = lower(notification_type.identifier);
      alter table application_communication alter column communication_id set not null;
      alter table application_communication drop column notification_type_id;
      drop table notification_type;
      create index application_communication_communication on application_communication (communication_id);
      alter table notification_read rename to application_communication_read;
      alter table application_communication_read rename column notification_id to application_communication_id;
      do $$
      declare item record;
      begin
        for item in select conname, conrelid::regclass as owner from pg_constraint
          where connamespace = current_schema()::regnamespace and conname like '%notification%' loop
          execute format('alter table %s rename constraint %I to %I', item.owner, item.conname,
            replace(replace(item.conname, 'notification_read_notification_id', 'application_communication_read_entry'),
              'notification', 'application_communication'));
        end loop;
        for item in select indexname from pg_indexes
          where schemaname = current_schema() and indexname like '%notification%' loop
          execute format('alter index %I rename to %I', item.indexname,
            replace(replace(item.indexname, 'notification_read_notification_id', 'application_communication_read_entry'),
              'notification', 'application_communication'));
        end loop;
      end $$;

      -- The types a Communication is sent on: application (the bell) and contact (each of the account's Contacts).
      create table communication_type (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        identifier text not null check (account_system_identifier(identifier))
      );
      create unique index communication_type_identifier_key on communication_type (lower(identifier));
      insert into communication_type (identifier) values ('application'), ('contact');

      create table communication_communication_type (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        communication_id uuid not null references communication (id) on delete cascade,
        communication_type_id uuid not null references communication_type (id) on delete cascade,
        constraint communication_communication_type_key unique (communication_id, communication_type_id)
      );
      create index communication_communication_type_communication_type
        on communication_communication_type (communication_type_id);
      -- Every Communication goes on every type; Authentication Codes only to Contacts.
      insert into communication_communication_type (communication_id, communication_type_id)
        select communication.id, communication_type.id from communication cross join communication_type
        where not (communication.identifier = 'authentication-code' and communication_type.identifier = 'application');
      create function communication_every_type() returns trigger
      language plpgsql set search_path = public as $$
      begin
        insert into communication_communication_type (communication_id, communication_type_id)
          select new.id, id from communication_type;
        return null;
      end $$;
      create trigger communication_every_type after insert on communication
        for each row execute function communication_every_type();
      create function application_communication_on_type() returns trigger
      language plpgsql set search_path = public as $$
      begin
        if not exists (select 1 from communication_communication_type pair
          join communication_type on communication_type.id = pair.communication_type_id
          where pair.communication_id = new.communication_id and communication_type.identifier = 'application') then
          raise exception 'a communication goes only on its types' using errcode = '23514';
        end if;
        return new;
      end $$;
      create trigger application_communication_on_type before insert or update on application_communication
        for each row execute function application_communication_on_type();

      -- Turned off per type: in the application for the account, and for each of its Contacts.
      create table application_communication_disabled (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        account_id uuid not null references account (id) on delete cascade,
        communication_id uuid not null references communication (id) on delete cascade,
        constraint application_communication_disabled_key unique (account_id, communication_id)
      );
      create index application_communication_disabled_communication
        on application_communication_disabled (communication_id);
      create table contact_communication_disabled (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        account_contact_id uuid not null references account_contact (id) on delete cascade,
        communication_id uuid not null references communication (id) on delete cascade,
        constraint contact_communication_disabled_key unique (account_contact_id, communication_id)
      );
      create index contact_communication_disabled_communication on contact_communication_disabled (communication_id);
      insert into application_communication_disabled (account_id, communication_id)
        select account_id, communication_id from communication_disabled;
      insert into contact_communication_disabled (account_contact_id, communication_id)
        select account_contact.id, communication_disabled.communication_id from communication_disabled
        join account_contact on account_contact.account_id = communication_disabled.account_id;
      drop table communication_disabled;
      drop function communication_disabled_not_required();
      drop function required_communication_enabled() cascade;

      -- Only Authentication Codes are required.
      delete from required_communication
        where communication_id in (select id from communication where identifier = 'contact-added');
      create function communication_disabled_not_required() returns trigger
      language plpgsql set search_path = public as $$
      begin
        if exists (select 1 from required_communication where communication_id = new.communication_id) then
          raise exception 'a required communication can''t be turned off' using errcode = '23514';
        end if;
        return new;
      end $$;
      create trigger application_communication_disabled_not_required
        before insert or update on application_communication_disabled
        for each row execute function communication_disabled_not_required();
      create trigger contact_communication_disabled_not_required
        before insert or update on contact_communication_disabled
        for each row execute function communication_disabled_not_required();
      create function required_communication_enabled() returns trigger
      language plpgsql set search_path = public as $$
      begin
        delete from application_communication_disabled where communication_id = new.communication_id;
        delete from contact_communication_disabled where communication_id = new.communication_id;
        return null;
      end $$;
      create trigger required_communication_enabled after insert or update on required_communication
        for each row execute function required_communication_enabled();

      -- Application Accounts: an account in each Application it uses, made the first time it does (a membership, an
      -- Access, a code of Sign In with…); deleting one takes what the account has in that Application with it.
      create table application_account (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        account_id uuid not null references account (id) on delete cascade,
        application_id uuid not null references application (id) on delete cascade,
        created_at timestamptz not null default now(),
        constraint application_account_key unique (account_id, application_id)
      );
      create index application_account_application on application_account (application_id);
      insert into application_account (account_id, application_id)
        select account_id, application_id from access
        union select account_authorization_group.account_id, authorization_group.application_id
          from account_authorization_group
          join authorization_group on authorization_group.id = account_authorization_group.authorization_group_id
        union select account_id, application_id from authorization_code;
      create function application_account_used() returns trigger
      language plpgsql set search_path = public as $$
      begin
        insert into application_account (account_id, application_id) values (new.account_id, new.application_id)
          on conflict (account_id, application_id) do nothing;
        return new;
      end $$;
      create trigger access_application_account before insert on access
        for each row execute function application_account_used();
      create trigger authorization_code_application_account before insert on authorization_code
        for each row execute function application_account_used();
      create function membership_application_account() returns trigger
      language plpgsql set search_path = public as $$
      begin
        insert into application_account (account_id, application_id)
          select new.account_id, application_id from authorization_group where id = new.authorization_group_id
          on conflict (account_id, application_id) do nothing;
        return new;
      end $$;
      create trigger account_authorization_group_application_account before insert on account_authorization_group
        for each row execute function membership_application_account();
      create function application_account_gone() returns trigger
      language plpgsql set search_path = public as $$
      begin
        delete from account_authorization_group where account_id = old.account_id and authorization_group_id in
          (select id from authorization_group where application_id = old.application_id);
        delete from access where account_id = old.account_id and application_id = old.application_id;
        delete from authorization_code where account_id = old.account_id and application_id = old.application_id;
        return null;
      end $$;
      create trigger application_account_gone after delete on application_account
        for each row execute function application_account_gone();

      -- The bell and its switches belong to an Application Account: those there were, to the first Application made
      -- that the account is in (the one hosting the account system).
      alter table application_communication add column application_id uuid;
      update application_communication entry set application_id = (
        select application_account.application_id from application_account
        join application on application.id = application_account.application_id
        where application_account.account_id = entry.account_id
        order by application.created_at, application.id limit 1);
      delete from application_communication where application_id is null;
      alter table application_communication alter column application_id set not null;
      alter table application_communication add constraint application_communication_application_account
        foreign key (account_id, application_id) references application_account (account_id, application_id)
        on delete cascade;
      create index application_communication_application on application_communication (application_id);
      alter table application_communication_disabled add column application_id uuid;
      update application_communication_disabled disabled set application_id = (
        select application_account.application_id from application_account
        join application on application.id = application_account.application_id
        where application_account.account_id = disabled.account_id
        order by application.created_at, application.id limit 1);
      delete from application_communication_disabled where application_id is null;
      alter table application_communication_disabled alter column application_id set not null;
      alter table application_communication_disabled drop constraint application_communication_disabled_key;
      alter table application_communication_disabled add constraint application_communication_disabled_key
        unique (account_id, application_id, communication_id);
      alter table application_communication_disabled add constraint application_communication_disabled_account
        foreign key (account_id, application_id) references application_account (account_id, application_id)
        on delete cascade;
      create index application_communication_disabled_application on application_communication_disabled (application_id);

      -- Languages are only en and pt, without a region: a regional English or Portuguese becomes its base language.
      insert into language (identifier)
        select distinct lower(split_part(identifier, '-', 1)) from language
        where identifier like '%-%' and lower(split_part(identifier, '-', 1)) in ('en', 'pt')
        on conflict do nothing;
      insert into application_language (application_id, language_id)
        select application_language.application_id, base.id from application_language
        join language regional on regional.id = application_language.language_id
        join language base on lower(base.identifier) = lower(split_part(regional.identifier, '-', 1))
        where regional.identifier like '%-%' and lower(split_part(regional.identifier, '-', 1)) in ('en', 'pt')
        on conflict do nothing;
      update account_language set language_id = base.id from language regional, language base
        where regional.id = account_language.language_id and regional.identifier like '%-%'
          and lower(split_part(regional.identifier, '-', 1)) in ('en', 'pt')
          and lower(base.identifier) = lower(split_part(regional.identifier, '-', 1));
      delete from language where identifier like '%-%' and lower(split_part(identifier, '-', 1)) in ('en', 'pt');
    `,
  },
  {
    // The owner's default schema is index: everything the account and protection libraries made in public moves there
    // (tables with their indexes, constraints, triggers and sequences; views; functions; types), the functions that pin
    // a search path pin index, every new session starts in index, and the empty public schema goes, so nothing lands
    // there again. A database made fresh runs every migration and ends the same.
    name: "0005-index-schema",
    sql: `
      create schema if not exists index;
      do $$
      declare item record;
      begin
        for item in select type.typname, type.typtype from pg_type type
          where type.typnamespace = 'public'::regnamespace and type.typtype in ('e', 'd')
        loop
          execute format('alter %s public.%I set schema index',
            case item.typtype when 'd' then 'domain' else 'type' end, item.typname);
        end loop;
        for item in select relation.relname, relation.relkind from pg_class relation
          where relation.relnamespace = 'public'::regnamespace and relation.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
            and not (relation.relkind = 'S' and exists (select 1 from pg_depend dependency
              where dependency.objid = relation.oid and dependency.deptype in ('a', 'i')))
        loop
          execute format('alter %s public.%I set schema index',
            case item.relkind when 'v' then 'view' when 'm' then 'materialized view' when 'S' then 'sequence'
              when 'f' then 'foreign table' else 'table' end, item.relname);
        end loop;
        for item in select procedure.oid::regprocedure::text as signature, procedure.prokind from pg_proc procedure
          where procedure.pronamespace = 'public'::regnamespace
        loop
          execute format('alter %s %s set schema index',
            case item.prokind when 'p' then 'procedure' when 'a' then 'aggregate' else 'function' end, item.signature);
        end loop;
        for item in select procedure.oid::regprocedure::text as signature from pg_proc procedure
          where procedure.pronamespace = 'index'::regnamespace
            and array_to_string(procedure.proconfig, ',') like '%search_path=%'
        loop
          execute format('alter function %s set search_path = index', item.signature);
        end loop;
        execute format('alter database %I set search_path = index', current_database());
        execute format('alter role %I set search_path = index', current_user);
        if exists (select 1 from pg_roles where rolname = 'backup_reader') then
          alter role backup_reader set search_path = index;
          grant usage on schema index to backup_reader;
          grant select on all tables in schema index to backup_reader;
          alter default privileges in schema index grant select on tables to backup_reader;
        end if;
      end $$;
      set search_path = index;
      drop schema public;
    `,
  },
  {
    name: "0006-punishment-lifted",
    sql: `
      -- Lifting a Punishment directly tells the account, on both types (the trigger adds them), like a lifted review.
      insert into communication (identifier) values ('punishment-lifted') on conflict ((lower(identifier))) do nothing;
    `,
  },
  {
    // Roles (Authorization Groups were), Actions with ways, Punishments as definitions giving Roles, no null that
    // stands for a fact, and who made and changed every row.
    name: "0007-role-and-way",
    sql: roleAndWay,
  },
  {
    name: "0008-audit-everywhere",
    sql: `
      -- Every table keeps who made and last changed each row, and when: the migration and protection libraries' too
      -- (their own writes go on unchanged; the trigger fills the columns). Their own times (applied_at, updated_at)
      -- stay: those libraries write them.
      select audit_columns(tablename) from pg_tables where schemaname = 'index'
        and tablename in (${ROLE_AND_WAY_UNAUDITED.map(quote).join(", ")});

      -- A time that must come after a row's creation does.
      create function after_creation() returns trigger
      language plpgsql set search_path = index as $$
      declare made timestamptz;
      declare later timestamptz;
      begin
        if tg_table_name = 'issued_punishment_end' then
          select create_at into made from issued_punishment where id = new.issued_punishment_id;
          later := new.ends_at;
          if later <= made then
            raise exception 'an issued punishment ends after it is issued' using errcode = '23514';
          end if;
        else
          select create_at into made from access where id = new.access_id;
          later := new.expires_at;
          if later <= made then
            raise exception 'an access expires after it is made' using errcode = '23514';
          end if;
        end if;
        return new;
      end $$;
      create trigger issued_punishment_end_after_creation before insert or update on issued_punishment_end
        for each row execute function after_creation();
      create trigger access_expiry_after_creation before insert or update on access_expiry
        for each row execute function after_creation();
    `,
  },
  {
    // As granular as possible: the account system's Punishment work gets its own Actions and ways (a way named create
    // is never done through write), in the Application that has the account system's Actions; its Index Role permits
    // and its Ban Role prohibits each. punishment:write goes, nothing uses it any more.
    name: "0009-granular-punishment-actions",
    sql: `
      do $$
      declare
        application record;
        wanted record;
        made_action uuid;
        made_way uuid;
        made_link uuid;
        role_row record;
      begin
        for application in select distinct application_id as id from action where identifier = 'issued-punishment' loop
          for wanted in select * from (values
            ('punishment', 'create'), ('punishment-role', 'create'), ('punishment-role', 'delete'),
            ('rule-punishment', 'write'), ('rule-punishment', 'delete')) as w (identifier, way) loop
            insert into action (application_id, identifier) values (application.id, wanted.identifier)
              on conflict do nothing;
            select id into made_action from action
              where application_id = application.id and lower(identifier) = wanted.identifier;
            execute format('insert into action_%s (action_id) values ($1) on conflict do nothing', wanted.way)
              using made_action;
            execute format('select id from action_%s where action_id = $1', wanted.way) into made_way using made_action;
            execute format('insert into authentication_required_action_%1$s (action_%1$s_id) values ($1)
              on conflict do nothing', wanted.way) using made_way;
            for role_row in select id, case identifier when 'index' then 'permission' else 'prohibition' end as effect
              from role where application_id = application.id and identifier in ('index', 'ban') loop
              execute format('insert into role_action_%1$s (role_id, action_%1$s_id) values ($1, $2)
                on conflict do nothing', wanted.way) using role_row.id, made_way;
              execute format('select id from role_action_%1$s where role_id = $1 and action_%1$s_id = $2', wanted.way)
                into made_link using role_row.id, made_way;
              execute format('insert into role_action_%1$s_%2$s (role_action_%1$s_id) values ($1)
                on conflict do nothing', wanted.way, role_row.effect) using made_link;
            end loop;
          end loop;
          delete from action_write where action_id in
            (select id from action where application_id = application.id and identifier = 'punishment');
        end loop;
      end $$;
    `,
  },
  {
    // Only actions are verbs: the audit columns are created_at, created_by, last_updated_at and last_updated_by (their
    // constraints, index and functions follow). The last change stays empty until a row's first update, so a row
    // never changed has none.
    name: "0010-audit-column-rename",
    sql: `
      -- A table can't change with checks pending: they run now, then wait for the commit again.
      set constraints all immediate;
      set constraints all deferred;
      do $$
      declare item record;
      begin
        for item in select table_name, column_name from information_schema.columns
          where table_schema = 'index' and column_name in ('create_at', 'create_by', 'last_update_at', 'last_update_by') loop
          execute format('alter table %I rename column %I to %I', item.table_name, item.column_name,
            case item.column_name when 'create_at' then 'created_at' when 'create_by' then 'created_by'
              when 'last_update_at' then 'last_updated_at' else 'last_updated_by' end);
        end loop;
        -- A row whose last change is its creation was never changed: its last change is empty. Nothing the tables'
        -- own triggers check changes.
        for item in select table_name from information_schema.columns
          where table_schema = 'index' and column_name = 'last_updated_at' loop
          execute format('alter table %I alter column last_updated_at drop not null, disable trigger user', item.table_name);
          execute format('update %I set last_updated_at = null, last_updated_by = null where last_updated_at = created_at',
            item.table_name);
          execute format('alter table %I enable trigger user', item.table_name);
        end loop;
        for item in select conname, conrelid::regclass as owner from pg_constraint
          where connamespace = 'index'::regnamespace and conname ~ '_(create|last_update)_(at|by)' loop
          execute format('alter table %s rename constraint %I to %I', item.owner, item.conname,
            regexp_replace(regexp_replace(item.conname, '_create_(at|by)', '_created_\\1'), '_last_update_(at|by)',
              '_last_updated_\\1'));
        end loop;
      end $$;
      alter index application_communication_account_create_at rename to application_communication_account_created_at;

      -- The trigger keeps them: an insert sets who made the row (the actor, unless given) and leaves the last change
      -- empty, whatever it says; every update sets the last change to now and the actor, and never changes the creation.
      create or replace function audit_row() returns trigger
      language plpgsql set search_path = index as $$
      declare actor uuid := nullif(current_setting('index.actor', true), '')::uuid;
      begin
        if tg_op = 'INSERT' then
          new.created_by := coalesce(new.created_by, actor);
          new.last_updated_at := null;
          new.last_updated_by := null;
          return new;
        end if;
        -- Nothing changed but who made or changed it (an Application Account that went): not an update of the row.
        if (to_jsonb(new) - array['created_by', 'last_updated_by']) = (to_jsonb(old) - array['created_by', 'last_updated_by']) then
          return new;
        end if;
        new.created_at := old.created_at;
        new.created_by := old.created_by;
        new.last_updated_at := now();
        new.last_updated_by := actor;
        return new;
      end $$;
      create or replace function audit_columns(target text) returns void
      language plpgsql set search_path = index as $$
      begin
        -- Filling the new columns changes nothing the table's own triggers check.
        execute format('alter table %I disable trigger user', target);
        if not exists (select 1 from information_schema.columns
          where table_schema = 'index' and table_name = target and column_name = 'created_at') then
          execute format('alter table %I add column created_at timestamptz not null default now()', target);
          execute format('update %I set created_at = uuid_extract_timestamp(id)', target);
        end if;
        execute format('alter table %I alter column created_at set default now(),
          add column created_by uuid constraint %I references application_account (id) on delete set null,
          add column last_updated_at timestamptz,
          add column last_updated_by uuid constraint %I references application_account (id) on delete set null',
          target, target || '_created_by_fkey', target || '_last_updated_by_fkey');
        execute format('alter table %I enable trigger user', target);
        execute format('create trigger audit before insert or update on %I for each row execute function audit_row()', target);
      end $$;
      create or replace function after_creation() returns trigger
      language plpgsql set search_path = index as $$
      declare made timestamptz;
      declare later timestamptz;
      begin
        if tg_table_name = 'issued_punishment_end' then
          select created_at into made from issued_punishment where id = new.issued_punishment_id;
          later := new.ends_at;
          if later <= made then
            raise exception 'an issued punishment ends after it is issued' using errcode = '23514';
          end if;
        else
          select created_at into made from access where id = new.access_id;
          later := new.expires_at;
          if later <= made then
            raise exception 'an access expires after it is made' using errcode = '23514';
          end if;
        end if;
        return new;
      end $$;
    `,
  },
  {
    // A banned account can still download its data and read and change its Communication settings: the Ban Role of the
    // account system's Application (the one with issued-punishment) prohibits those ways no more.
    name: "0011-ban-exception-add",
    sql: `
      delete from role_action_read where id in (select link.id from role_action_read link
        join role on role.id = link.role_id and role.identifier = 'ban'
        join action_read way on way.id = link.action_read_id
        join action on action.id = way.action_id and action.application_id = role.application_id
        where action.identifier in ('account-export', 'communication-setting')
          and role.application_id in (select application_id from action where identifier = 'issued-punishment'));
      delete from role_action_write where id in (select link.id from role_action_write link
        join role on role.id = link.role_id and role.identifier = 'ban'
        join action_write way on way.id = link.action_write_id
        join action on action.id = way.action_id and action.application_id = role.application_id
        where action.identifier = 'communication-setting'
          and role.application_id in (select application_id from action where identifier = 'issued-punishment'));
    `,
  },
  {
    // Every Access has exactly one kind, for good: human (signing in), artificial-intelligence or application (keys
    // made by Create Access). It only identifies the Access; Roles and its specific Authorizations decide what it may.
    name: "0012-access-kind",
    sql: `
      create table access_kind (
        id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7),
        identifier text not null check (account_system_identifier(identifier))
      );
      create unique index access_kind_identifier_key on access_kind (lower(identifier));
      select audit_columns('access_kind');
      insert into access_kind (identifier) values ('human');
      insert into access_kind (identifier) values ('artificial-intelligence');
      insert into access_kind (identifier) values ('application');

      -- Until now only signing in recorded an Authentication when it made an Access, in the same transaction (the
      -- Authentication's row made with the Access, or copied by 0002 with the Access's creation time). Every other
      -- Access is a key made by Create Access (one confirming an Action later gets its Authentication row then).
      -- Giving the kind is no change of the Access: its triggers (the audit's last change) stay out of it.
      alter table access add column access_kind_id uuid constraint access_access_kind_id_fkey
        references access_kind (id) on delete restrict;
      alter table access disable trigger user;
      update access set access_kind_id = (select id from access_kind where identifier = case
        when exists (select 1 from access_authentication authentication where authentication.access_id = access.id
          and (authentication.authenticated_at = access.created_at
            or abs(extract(epoch from authentication.created_at - access.created_at)) < 10))
        then 'human' else 'application' end);
      alter table access enable trigger user;
      alter table access alter column access_kind_id set not null;
      create index access_access_kind on access (access_kind_id);
      create function access_kind_fixed() returns trigger
      language plpgsql set search_path = index as $$
      begin
        if new.access_kind_id <> old.access_kind_id then
          raise exception 'an access keeps its kind' using errcode = '23514';
        end if;
        return new;
      end $$;
      create trigger access_kind_fixed before update of access_kind_id on access
        for each row execute function access_kind_fixed();
    `,
  },
  {
    // One table per type value, never a table of type identifiers with a type id column: Accesses (human,
    // artificial-intelligence, application, exactly one, switchable), Communications (application, contact, at least
    // one), Punishment Review decisions (upheld), inactivity warning stages, files' types and uses, languages; Contacts
    // and Authentication Methods, already a table per type, get the exactly-one check.
    name: "0013-type-table",
    sql: typeTableMigration,
  },
  {
    // Writing an Access's type asks for a recent Authentication, like the other ways that change what an Access is,
    // in the Application that has the account system's Actions (setUpAccountApplication keeps it so from then on).
    name: "0014-access-type-authentication",
    sql: `
      insert into authentication_required_action_write (action_write_id)
        select way.id from action_write way join action on action.id = way.action_id
        where action.identifier = 'access-type'
          and action.application_id in (select application_id from action where identifier = 'issued-punishment')
        on conflict do nothing;
    `,
  },
  {
    // Languages are records, not one table per language: the language table's rows (BCP 47 identifiers in lowercase,
    // no display text: their names come from internationalization), English and Portuguese to start with, any other
    // a new row. An Application speaks some (application_language); an account has exactly one (account_language),
    // English from its creation until it chooses another. 0013's tables are carried over, row for row.
    name: "0015-language-record",
    sql: languageRecordMigration,
  },
  {
    // One database per domain, one schema per application (owner's decision, 2026-12-20): the account system leaves
    // index (now the main site's) for its own schema, account. Its tables, with everything that hangs on them, and
    // its functions move; the functions that pin a search path pin account; the audit trigger reads account.actor;
    // the backup reader reads account. An index left empty goes, and new sessions start in account. A database made
    // fresh runs every migration and ends the same.
    name: "0016-account-schema",
    sql: accountSchemaMigration,
  },
  {
    // Sub-Applications (the platform of a domain whose account site's sign-in works there too): see
    // subApplicationMigration.
    name: "0017-sub-application",
    sql: subApplicationMigration,
  },
  {
    // Role identifiers unique across Applications, and the Index Role a type of Role: see roleIdentifierGlobalMigration.
    name: "0018-role-identifier-global",
    sql: roleIdentifierGlobalMigration,
  },
  {
    // Passkeys (a Device type) and the account's end-to-end keys: see passkeyAndAccountKeyMigration.
    name: "0019-passkey-and-account-key",
    sql: passkeyAndAccountKeyMigration,
  },
  {
    // The four personal columns encrypted on our servers (Name, Identifier, Email, Punishment Review statement), every
    // value checked before the plain columns go, with the migration context's keyring: see encryptAccountFields. A
    // code migration: its checksum is a version set by hand, never changed once applied.
    name: "0020-field-encryption",
    checksum: "1",
    run: (transaction, { keyring }) => encryptAccountFields(transaction, { keyring }).then(() => undefined),
  },
  {
    // The Communications a sub-Application declares and alone may send: see declaredCommunicationMigration.
    name: "0021-declared-communication",
    sql: declaredCommunicationMigration,
  },
  {
    // Applications not open yet, and their entry Roles: see applicationClosedMigration.
    name: "0022-application-closed",
    sql: applicationClosedMigration,
  },
];

/** Refuses to migrate without a keyring (a deployment missing its variables), before anything is touched. */
export function requireFieldKeyring(options: Partial<AccountMigrateOptions> | undefined, what: string): FieldKeyring {
  if (!options?.keyring)
    throw new Error(
      `${what} needs the field keyring (readFieldKeyring(): FIELD_ENCRYPTION_KEYS and FIELD_INDEX_KEY): ` +
        "0020-field-encryption encrypts the account system's personal columns with it",
    );
  return options.keyring;
}

/**
 * Creates or updates the account tables, tracked in their own migration table, with the server's field keyring
 * (`0020-field-encryption` encrypts with it; without one it refuses, before touching anything). Returns the names
 * applied.
 *
 * @example
 * await migrateAccount(database, { keyring: readFieldKeyring() });
 */
export async function migrateAccount<Schema>(
  database: Kysely<Schema>,
  options: AccountMigrateOptions,
): Promise<string[]> {
  const keyring = requireFieldKeyring(options, "migrateAccount");
  return migrate(database, accountMigrations, { table: ACCOUNT_MIGRATION_TABLE, context: { keyring } });
}
