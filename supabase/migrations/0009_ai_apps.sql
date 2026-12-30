-- ChatGPT and Codex can connect too, and entries say which app logged them. Idempotent.
-- Run before deploying the code that uses it; the code already live keeps working with it.
--
-- * connected_apps: which AI app each connection is. Our consent page writes it when the user taps Allow.
--   The app is told by where it sends the user back. Claude Code and Codex both return to the user's own computer, so
--   between those two we go by the name they give; it only changes the label, never what they can do.
-- * stamp_source() uses it. A connection made before this has no row: it is Claude, the only app allowed until now.
-- * The limits in 0006 (no deletes, no settings, targets or saved foods) hold for every connected app.

create table if not exists public.connected_apps (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id  text not null check (char_length(client_id) between 1 and 200),
  app        text not null check (app in ('claude', 'chatgpt', 'codex')),
  created_at timestamptz not null default now(),
  primary key (user_id, client_id)
);
alter table public.connected_apps enable row level security;
drop policy if exists connected_apps_own on public.connected_apps;
create policy connected_apps_own on public.connected_apps for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- A connected app sees only its own connection (stamp_source reads it), and can't rename itself.
drop policy if exists connected_apps_oauth_sees_own on public.connected_apps;
create policy connected_apps_oauth_sees_own on public.connected_apps as restrictive for select to authenticated
  using (public.oauth_client_id() is null or client_id = public.oauth_client_id());
drop policy if exists connected_apps_no_oauth_insert on public.connected_apps;
create policy connected_apps_no_oauth_insert on public.connected_apps as restrictive for insert to authenticated
  with check (public.oauth_client_id() is null);
drop policy if exists connected_apps_no_oauth_update on public.connected_apps;
create policy connected_apps_no_oauth_update on public.connected_apps as restrictive for update to authenticated
  using (public.oauth_client_id() is null);
revoke all on public.connected_apps from public, anon, authenticated;
grant select, insert, update on public.connected_apps to authenticated;

alter table public.entries drop constraint if exists entries_source_check;
alter table public.entries add constraint entries_source_check
  check (source in ('app', 'claude', 'chatgpt', 'codex'));
alter table public.weigh_ins drop constraint if exists weigh_ins_source_check;
alter table public.weigh_ins add constraint weigh_ins_source_check
  check (source in ('app', 'claude', 'chatgpt', 'codex'));
alter table public.workouts drop constraint if exists workouts_source_check;
alter table public.workouts add constraint workouts_source_check
  check (source in ('app', 'claude', 'chatgpt', 'codex', 'whoop'));

-- Same as in 0006, for more than one AI app.
create or replace function public.stamp_source()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_client text := public.oauth_client_id();
  v_ai constant text[] := array['claude', 'chatgpt', 'codex'];
begin
  if v_client is not null then
    new.source := coalesce(
      (select c.app from public.connected_apps c where c.user_id = auth.uid() and c.client_id = v_client),
      'claude');
    new.oauth_client_id := v_client;
  elsif tg_op = 'INSERT' then
    if new.source = any (v_ai) then new.source := 'app'; end if;
    new.oauth_client_id := null;
  else
    -- An app edit keeps who created it; it can't turn a row into an AI app's.
    if new.source = any (v_ai) and new.source is distinct from old.source then new.source := old.source; end if;
    new.oauth_client_id := case when new.source = any (v_ai) then old.oauth_client_id end;
  end if;
  return new;
end $$;
