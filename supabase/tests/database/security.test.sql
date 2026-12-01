-- Authorization and isolation tests (pgTAP). Run: npx supabase test db
-- User A must never read, change or delete user B's data — and anonymous visitors see nothing.
begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

-- ── Fixtures (as postgres) ──────────────────────────────────────────────────
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'a@example.test', jsonb_build_object('partner1_name', E'  רן\u0007 ', 'partner2_name', repeat('ע', 60))),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'b@example.test', jsonb_build_object('partner1_name', 'דנה', 'partner2_name', 'יואב'));

create temp table ids as
  select
    (select id from public.weddings where owner_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') as wa,
    (select id from public.weddings where owner_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') as wb;
grant select on ids to authenticated, anon;

-- B already has a saved budget and a photo object.
update public.wedding_documents set data = '{"version":3,"secret":"B"}', schema_version = 3
  where wedding_id = (select wb from ids) and kind = 'budget';
insert into storage.objects (bucket_id, name, owner_id)
  values ('couple-photos', (select wb from ids)::text || '/11111111-1111-4111-8111-111111111111.webp', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

-- ── Sign-up trigger ─────────────────────────────────────────────────────────
select isnt((select wa from ids), null, 'sign-up creates a wedding for A');
select is((select partner1_name from public.weddings where id = (select wa from ids)), 'רן', 'names are trimmed and control characters removed');
select is((select char_length(partner2_name) from public.weddings where id = (select wa from ids)), 40, 'names are limited to 40 characters');
select is((select count(*)::int from public.wedding_members where wedding_id = (select wa from ids) and role = 'owner'), 1, 'A is the owner member');
select is((select count(*)::int from public.wedding_documents where wedding_id = (select wa from ids) and data is null), 2, 'two empty documents (budget, tasks)');

-- ── As user A ───────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;

select is((select count(*)::int from public.weddings), 1, 'A sees exactly one wedding');
select is((select id from public.weddings), (select wa from ids), '…their own');
select is((select count(*)::int from public.wedding_documents), 2, 'A sees only their two documents');
select is((select count(*)::int from public.wedding_documents where wedding_id = (select wb from ids)), 0, 'A cannot read B''s documents');
select is((select count(*)::int from public.wedding_members), 1, 'A sees only their own membership');

-- Updates against B silently match nothing (RLS filters the rows).
update public.weddings set partner1_name = 'hacked' where id = (select wb from ids);
update public.wedding_documents set data = '{"hacked":true}' where wedding_id = (select wb from ids);
select is(
  public.save_wedding_document((select wb from ids), 'budget', '{"hacked":true}', 3, 1, false), null,
  'A cannot save B''s document through the RPC');

-- Forbidden writes raise permission errors.
select throws_ok($$ insert into public.weddings (owner_id) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, '42501', null, 'A cannot insert weddings');
select throws_ok(
  $$ insert into public.wedding_members (wedding_id, user_id, role) select wb, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'editor' from ids $$,
  '42501', null, 'A cannot add themselves to B''s wedding');
select throws_ok($$ delete from public.wedding_documents $$, '42501', null, 'A cannot delete documents');
select throws_ok($$ delete from public.weddings $$, '42501', null, 'A cannot delete weddings directly');
select throws_ok($$ update public.weddings set owner_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' $$, '42501', null, 'A cannot change the owner');
select throws_ok($$ update public.wedding_documents set revision = 999 $$, '42501', null, 'A cannot forge a revision');
select throws_ok($$ update public.wedding_documents set wedding_id = (select wb from ids) $$, '42501', null, 'A cannot move a document');

-- Optimistic concurrency on A's own document.
select is(public.save_wedding_document((select wa from ids), 'budget', '{"version":3,"n":1}', 3, 0, false), 1::bigint, 'first save → revision 1');
select is(public.save_wedding_document((select wa from ids), 'budget', '{"version":3,"n":2}', 3, 0, false), null, 'stale save (expected 0) is rejected');
select is((select data ->> 'n' from public.wedding_documents where wedding_id = (select wa from ids) and kind = 'budget'), '1', 'the stale save did not overwrite');
select is(public.save_wedding_document((select wa from ids), 'budget', '{"version":3,"n":3}', 3, 1, true), 2::bigint, 'save with the current revision → 2');
select is((select backup_data ->> 'n' from public.wedding_documents where wedding_id = (select wa from ids) and kind = 'budget'), '1', 'keep_backup preserves the replaced version');
select throws_ok(
  $$ select public.save_wedding_document((select wa from ids), 'budget', '[1,2]', 3, 2, false) $$,
  '23514', null, 'documents must be JSON objects');
select throws_ok(
  $$ select public.save_wedding_document((select wa from ids), 'budget', jsonb_build_object('big', repeat(md5(random()::text), 20000)), 3, 2, false) $$,
  '23514', null, 'oversized documents are rejected');

-- Profile updates.
update public.weddings set partner1_name = E'  עדי\n ' where id = (select wa from ids);
select is((select partner1_name from public.weddings where id = (select wa from ids)), 'עדי', 'A can rename their couple (cleaned)');
select throws_ok(
  $$ update public.weddings set photo_path = (select wb from ids)::text || '/22222222-2222-4222-8222-222222222222.webp' $$,
  '23514', null, 'photo_path must be inside A''s own wedding folder');

-- Storage: own folder allowed, B's folder denied, invalid names denied.
select lives_ok(
  $$ insert into storage.objects (bucket_id, name, owner_id)
     select 'couple-photos', wa::text || '/33333333-3333-4333-8333-333333333333.webp', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' from ids $$,
  'A can upload into their wedding folder');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner_id)
     select 'couple-photos', wb::text || '/44444444-4444-4444-8444-444444444444.webp', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' from ids $$,
  '42501', null, 'A cannot upload into B''s folder');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner_id)
     select 'couple-photos', wa::text || '/evil.svg', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' from ids $$,
  '42501', null, 'object names must match <wedding>/<uuid>.webp|jpg');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner_id) values ('couple-photos', 'not-a-uuid/x.webp', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$,
  '42501', null, 'malformed folders are denied (no cast error leak)');
select is((select count(*)::int from storage.objects where bucket_id = 'couple-photos'), 1, 'A lists only their own photo');
select is((select count(*)::int from storage.objects where name like (select wb from ids)::text || '/%'), 0, 'A cannot see B''s photo');
update storage.objects set name = (select wa from ids)::text || '/55555555-5555-4555-8555-555555555555.webp'
  where name like (select wb from ids)::text || '/%';
select is((select count(*)::int from storage.objects where name like (select wa from ids)::text || '/5555%'), 0, 'A cannot take over B''s photo');

-- ── Anonymous visitors ──────────────────────────────────────────────────────
reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$ select * from public.weddings $$, '42501', null, 'anon cannot read weddings');
select throws_ok($$ select * from public.wedding_documents $$, '42501', null, 'anon cannot read documents');
select throws_ok($$ select * from public.wedding_members $$, '42501', null, 'anon cannot read members');
select throws_ok(
  $$ select public.save_wedding_document((select wa from ids), 'budget', '{}', 3, 0, false) $$,
  '42501', null, 'anon cannot call save');
select throws_ok($$ select public.delete_my_account() $$, '42501', null, 'anon cannot delete accounts');
select is((select count(*)::int from storage.objects where bucket_id = 'couple-photos'), 0, 'anon cannot see any photo');

-- ── Back as postgres: B's data is untouched ─────────────────────────────────
reset role;
select is((select partner1_name from public.weddings where id = (select wb from ids)), 'דנה', 'B''s names unchanged');
select is((select data ->> 'secret' from public.wedding_documents where wedding_id = (select wb from ids) and kind = 'budget'), 'B', 'B''s budget unchanged');
select is((select revision from public.wedding_documents where wedding_id = (select wb from ids) and kind = 'budget'), 1::bigint, 'B''s revision unchanged by A''s attempts');
select is((select count(*)::int from storage.objects where name like (select wb from ids)::text || '/%'), 1, 'B''s photo still exists');

-- ── Account deletion affects only the caller ────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select public.delete_my_account();
reset role;
select is((select count(*)::int from auth.users where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 0, 'B''s account is deleted');
select is((select count(*)::int from public.wedding_documents where wedding_id = (select wb from ids)), 0, 'B''s documents are deleted (cascade)');
select is((select count(*)::int from public.weddings where id = (select wa from ids)), 1, 'A is not affected');

select * from finish();
rollback;
