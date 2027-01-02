-- Only the owner can read or change a profile.
-- Run with: supabase start && supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(14);

-- The trigger on auth.users makes the two profile rows.
insert into auth.users (id, email)
values
  ('00000000-0000-4000-8000-00000000000a', 'ann@example.com'),
  ('00000000-0000-4000-8000-00000000000b', 'bob@example.com');

select is(
  (select count(*) from public.profile where email in ('ann@example.com', 'bob@example.com')),
  2::bigint,
  'a signup makes a profile'
);

-- A caller with no session
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

select throws_ok('select email from public.profile', '42501', null, 'anon cannot read an email');
select throws_ok('select count(*) from public.profile', '42501', null, 'anon cannot count the profiles');
select throws_ok(
  $$insert into public.profile (id, email) values (gen_random_uuid(), 'eve@example.com')$$,
  '42501', null, 'anon cannot insert a profile'
);
select throws_ok('truncate public.profile cascade', '42501', null, 'anon cannot truncate the profiles');

-- A player with a session
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-00000000000a"}';

select results_eq(
  'select email from public.profile',
  array['ann@example.com'],
  'a player reads only their own email'
);
select is_empty(
  $$select id from public.profile where email = 'bob@example.com'$$,
  'a player cannot find a different player by email'
);
select lives_ok(
  $$insert into public.profile (id, email)
    values ('00000000-0000-4000-8000-00000000000a', 'ann2@example.com')
    on conflict (id) do update set id = excluded.id, email = excluded.email$$,
  'the upsert at login works for the owner'
);
select results_eq(
  'select email from public.profile',
  array['ann2@example.com'],
  'the upsert at login changes the row of the owner'
);
select throws_ok(
  $$insert into public.profile (id, email)
    values ('00000000-0000-4000-8000-00000000000b', 'eve@example.com')
    on conflict (id) do update set id = excluded.id, email = excluded.email$$,
  '42501', null, 'a player cannot upsert the profile of a different player'
);
select is_empty(
  $$update public.profile set email = 'eve@example.com'
    where id = '00000000-0000-4000-8000-00000000000b' returning id$$,
  'a player cannot update a different profile'
);
select throws_ok('truncate public.profile cascade', '42501', null, 'a player cannot truncate the profiles');

-- The MCP server
set local role service_role;

select is(
  (select count(*) from public.profile where email in ('ann2@example.com', 'bob@example.com')),
  2::bigint,
  'the service role reads all profiles'
);

reset role;

select is_empty(
  $$select policyname from pg_policies
    where schemaname = 'public' and tablename = 'profile' and cmd in ('SELECT', 'ALL') and qual = 'true'$$,
  'no policy opens all profiles'
);

select * from finish();
rollback;
