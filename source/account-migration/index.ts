import type { Kysely } from "kysely";
import { migrate } from "@sharadox/database-web-library/migration";
import type { Migration } from "@sharadox/database-web-library/migration/type";

/** The table that records which account migrations a database has applied (apart from the application's own). */
export const ACCOUNT_MIGRATION_TABLE = "account_migration";

/**
 * The account tables, forward only, starting from one fresh migration (the account model of 2026-12-06). The
 * database enforces the rules itself, as the last line behind the code: UUIDv7 ids, singular tables that each define
 * one thing, `on delete cascade` unless something must happen first (`restrict`: a Penalty keeps its Identifier and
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
