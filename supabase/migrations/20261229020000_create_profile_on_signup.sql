-- Make the profile row in the database when a person signs up.
--
-- When email confirmation is on, signUp() returns a user but no session. The
-- web server then wrote the profile row as anon, where auth.uid() is null, and
-- the owner policy rejected it: 'new row violates row-level security policy for
-- table "profile"'. A trigger on auth.users does not need a session.

create or replace function public.handle_auth_user_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profile (id, email)
  values (new.id, new.email)
  on conflict (id) do update
    set email = excluded.email,
        updated_at = now();
  return null;
end;
$$;

revoke execute on function public.handle_auth_user_email() from public, anon, authenticated;

drop trigger if exists on_auth_user_email on auth.users;

-- Anonymous users have no email, and profile.email is required.
create trigger on_auth_user_email
after insert or update of email on auth.users
for each row
when (coalesce(new.email, '') <> '')
execute function public.handle_auth_user_email();

-- Add the rows that earlier signups did not get.
insert into public.profile (id, email)
select id, email
from auth.users
where coalesce(email, '') <> ''
on conflict (id) do nothing;

-- Production had its policies changed by hand: "Profiles are insertable by
-- owner" had a check of `true`, so a caller with no session could insert a
-- profile for any user that did not have one. Replace both sets of policies, so
-- that production and the migrations agree and only the owner can write.
drop policy if exists "Profiles are editable by owner" on public.profile;
drop policy if exists "Profiles are insertable by owner" on public.profile;
drop policy if exists "Profiles are updatable by owner" on public.profile;
drop policy if exists "Profiles are deletable by owner" on public.profile;

create policy "Profiles are insertable by owner"
on public.profile
for insert
to authenticated
with check ((select auth.uid()) = id);

create policy "Profiles are updatable by owner"
on public.profile
for update
to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

create policy "Profiles are deletable by owner"
on public.profile
for delete
to authenticated
using ((select auth.uid()) = id);
