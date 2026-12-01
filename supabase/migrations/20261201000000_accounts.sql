-- Wedding Budget — accounts, cloud documents and couple photos.
--
-- Security model (the repository is public, so nothing relies on hidden code):
--   * Every table has Row Level Security. Access is granted only to the `authenticated` role,
--     and only for weddings the user is a member of. `anon` has no table privileges at all.
--   * Clients never insert or delete rows: a trigger creates a user's wedding on sign-up and
--     deleting the account cascades. Clients can only read and update their own rows,
--     and only specific columns.
--   * Document revisions are maintained by the server (trigger), never by the client.
--   * Helper functions live in the `private` schema, which is not exposed by the Data API.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ── Tables ───────────────────────────────────────────────────────────────────

create table public.weddings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  partner1_name text not null default '' check (char_length(partner1_name) <= 40),
  partner2_name text not null default '' check (char_length(partner2_name) <= 40),
  wedding_date date,
  photo_path text check (
    photo_path is null
    or (photo_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$' and starts_with(photo_path, id::text || '/'))
  ),
  photo_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.weddings is 'One wedding profile per couple account. Ready for more members (wedding_members).';

create table public.wedding_members (
  wedding_id uuid not null references public.weddings (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'editor')),
  created_at timestamptz not null default now(),
  primary key (wedding_id, user_id)
);
create index wedding_members_user_id_idx on public.wedding_members (user_id);
comment on table public.wedding_members is 'Who may access a wedding. Today only the owner; partner invitations can add editors later.';

create table public.wedding_documents (
  wedding_id uuid not null references public.weddings (id) on delete cascade,
  kind text not null check (kind in ('budget', 'tasks')),
  schema_version integer not null default 0 check (schema_version between 0 and 1000),
  data jsonb check (data is null or (jsonb_typeof(data) = 'object' and pg_column_size(data) < 262144)),
  revision bigint not null default 0,
  backup_data jsonb check (backup_data is null or (jsonb_typeof(backup_data) = 'object' and pg_column_size(backup_data) < 262144)),
  backup_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (wedding_id, kind)
);
comment on table public.wedding_documents is
  'The budget and the task list as versioned JSON documents (same format as the browser storage). data = null: nothing saved yet.';

-- ── Private helpers ─────────────────────────────────────────────────────────

create or replace function private.is_wedding_member(p_wedding_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_wedding_id is not null and exists (
    select 1 from public.wedding_members m
    where m.wedding_id = p_wedding_id and m.user_id = (select auth.uid())
  );
$$;

create or replace function private.try_uuid(p_text text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p_text::uuid;
exception when others then
  return null;
end;
$$;

create or replace function private.clean_name(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(btrim(regexp_replace(coalesce(p_text, ''), '[[:cntrl:]]', '', 'g')), 40);
$$;

revoke all on function private.is_wedding_member(uuid) from public;
revoke all on function private.try_uuid(text) from public;
revoke all on function private.clean_name(text) from public;
grant execute on function private.is_wedding_member(uuid) to authenticated;
grant execute on function private.try_uuid(text) to authenticated;
-- Used by the weddings update trigger, which runs with the caller's rights.
grant execute on function private.clean_name(text) to authenticated;

-- ── Triggers ────────────────────────────────────────────────────────────────

-- New account → its wedding, owner membership and two empty documents.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wedding_id uuid;
begin
  insert into public.weddings (owner_id, partner1_name, partner2_name)
  values (
    new.id,
    private.clean_name(new.raw_user_meta_data ->> 'partner1_name'),
    private.clean_name(new.raw_user_meta_data ->> 'partner2_name')
  )
  returning id into v_wedding_id;

  insert into public.wedding_members (wedding_id, user_id, role) values (v_wedding_id, new.id, 'owner');
  insert into public.wedding_documents (wedding_id, kind) values (v_wedding_id, 'budget'), (v_wedding_id, 'tasks');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Server-maintained revision: every successful update increments it atomically.
create or replace function private.wedding_documents_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.wedding_id is distinct from old.wedding_id or new.kind is distinct from old.kind then
    raise exception 'wedding_id and kind cannot be changed' using errcode = '42501';
  end if;
  new.revision := old.revision + 1;
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

create trigger wedding_documents_before_update
  before update on public.wedding_documents
  for each row execute function private.wedding_documents_before_update();

create or replace function private.weddings_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id or new.owner_id is distinct from old.owner_id then
    raise exception 'id and owner cannot be changed' using errcode = '42501';
  end if;
  new.partner1_name := private.clean_name(new.partner1_name);
  new.partner2_name := private.clean_name(new.partner2_name);
  new.updated_at := now();
  return new;
end;
$$;

create trigger weddings_before_update
  before update on public.weddings
  for each row execute function private.weddings_before_update();

-- ── Row Level Security ──────────────────────────────────────────────────────

alter table public.weddings enable row level security;
alter table public.wedding_members enable row level security;
alter table public.wedding_documents enable row level security;

revoke all on table public.weddings, public.wedding_members, public.wedding_documents from anon, authenticated;

grant select on table public.weddings to authenticated;
grant update (partner1_name, partner2_name, wedding_date, photo_path, photo_updated_at) on table public.weddings to authenticated;
grant select on table public.wedding_members to authenticated;
grant select on table public.wedding_documents to authenticated;
grant update (data, schema_version, backup_data, backup_at) on table public.wedding_documents to authenticated;

create policy "members read their wedding" on public.weddings
  for select to authenticated using (private.is_wedding_member(id));
create policy "members update their wedding" on public.weddings
  for update to authenticated using (private.is_wedding_member(id)) with check (private.is_wedding_member(id));

create policy "users read their own memberships" on public.wedding_members
  for select to authenticated using (user_id = (select auth.uid()));

create policy "members read their documents" on public.wedding_documents
  for select to authenticated using (private.is_wedding_member(wedding_id));
create policy "members update their documents" on public.wedding_documents
  for update to authenticated using (private.is_wedding_member(wedding_id)) with check (private.is_wedding_member(wedding_id));

-- ── RPC: conditional save ───────────────────────────────────────────────────

-- Saves a document only if nobody saved it since `p_expected_revision` (optimistic concurrency).
-- Runs with the caller's rights, so RLS applies. Returns the new revision, or null on conflict
-- (or when the document is not accessible). With p_keep_backup, the replaced data is kept in
-- backup_data in the same atomic update (used by "replace" imports and restores).
create or replace function public.save_wedding_document(
  p_wedding_id uuid,
  p_kind text,
  p_data jsonb,
  p_schema_version integer,
  p_expected_revision bigint,
  p_keep_backup boolean default false
)
returns bigint
language sql
security invoker
set search_path = ''
as $$
  update public.wedding_documents d
  set data = p_data,
      schema_version = p_schema_version,
      backup_data = case when p_keep_backup and d.data is not null then d.data else d.backup_data end,
      backup_at = case when p_keep_backup and d.data is not null then now() else d.backup_at end
  where d.wedding_id = p_wedding_id and d.kind = p_kind and d.revision = p_expected_revision
  returning d.revision;
$$;

revoke all on function public.save_wedding_document(uuid, text, jsonb, integer, bigint, boolean) from public, anon;
grant execute on function public.save_wedding_document(uuid, text, jsonb, integer, bigint, boolean) to authenticated;

-- Deletes the caller's own account (cascades to their wedding data). Photos are deleted by the
-- client through the Storage API first.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  delete from public.weddings where owner_id = v_uid;
  delete from auth.users where id = v_uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ── Storage: private couple photos ──────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('couple-photos', 'couple-photos', false, 2097152, array['image/webp', 'image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Path: <wedding_id>/<random uuid>.webp|jpg — only members of that wedding may touch it.
create policy "members read their couple photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'couple-photos' and private.is_wedding_member(private.try_uuid((storage.foldername(name))[1])));

create policy "members upload their couple photos" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'couple-photos'
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$'
    and private.is_wedding_member(private.try_uuid((storage.foldername(name))[1]))
  );

create policy "members update their couple photos" on storage.objects
  for update to authenticated
  using (bucket_id = 'couple-photos' and private.is_wedding_member(private.try_uuid((storage.foldername(name))[1])))
  with check (
    bucket_id = 'couple-photos'
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$'
    and private.is_wedding_member(private.try_uuid((storage.foldername(name))[1]))
  );

create policy "members delete their couple photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'couple-photos' and private.is_wedding_member(private.try_uuid((storage.foldername(name))[1])));
