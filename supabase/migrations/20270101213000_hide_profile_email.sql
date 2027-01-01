-- Stop other people from reading the email addresses of the players.
--
-- "Profiles are viewable by everyone" let each caller read all rows of
-- public.profile, and so all email addresses, with no session. The site and the
-- MCP server find a player by entrant.profile_id and do not read the profile of
-- a different player. Thus, only the owner can read a profile now.
--
-- A row policy cannot hide one column. If the players get a public name, put it
-- in a different table. Do not open this table again.

drop policy if exists "Profiles are viewable by everyone" on public.profile;
drop policy if exists "Profiles are viewable by owner" on public.profile;

create policy "Profiles are viewable by owner"
on public.profile
for select
to authenticated
using ((select auth.uid()) = id);

-- The default grants of Supabase give all privileges to the two API roles. That
-- includes TRUNCATE, which ignores row-level security. A caller with no session
-- needs no access to this table. An owner needs these four privileges: the
-- upsert at login reads the row that it writes.
revoke all on table public.profile from anon, authenticated;
grant select, insert, update, delete on table public.profile to authenticated;
