import type { Kysely } from "kysely";
import { migrate } from "@sharadox/database-web-library/migration";
import type { Migration } from "@sharadox/database-web-library/migration/type";

/** The table that records which account migrations a database has applied (apart from the application's own). */
export const ACCOUNT_MIGRATION_TABLE = "account_migration";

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
export const accountMigrations: Migration[] = [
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
];

/**
 * Creates or updates the account tables, tracked in their own migration table. Returns the names applied.
 *
 * @example
 * await migrateAccount(database);
 */
export function migrateAccount<Schema>(database: Kysely<Schema>): Promise<string[]> {
  return migrate(database, accountMigrations, { table: ACCOUNT_MIGRATION_TABLE });
}
