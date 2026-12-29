-- WHOOP: changes made in WHOOP reach the app. Idempotent. Run before deploying the code that uses it;
-- the code already live keeps working with it.
--
-- * A workout edited in WHOOP is updated here, unless it was edited by hand in this app.
-- * A workout deleted in WHOOP is soft-deleted here, and comes back if WHOOP returns it again.
-- * A workout deleted in this app stays deleted.

do $$ begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'workouts' and column_name = 'hand_edited') then
    alter table public.workouts add column hand_edited boolean not null default false;
    -- Edits made before this column existed can't be told from numbers WHOOP filled in later. Keep them all as they are.
    update public.workouts set hand_edited = true where source = 'whoop' and updated_at > created_at;
  end if;
end $$;
alter table public.workouts add column if not exists gone_from_whoop boolean not null default false;

-- Direct edits run as the signed-in user; the sync below runs as the function's owner.
create or replace function public.mark_hand_edited()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user = 'authenticated' and old.source = 'whoop'
     and (new.type, new.minutes, new.kcal, new.notes) is distinct from (old.type, old.minutes, old.kcal, old.notes) then
    new.hand_edited := true;
  end if;
  return new;
end $$;
drop trigger if exists workouts_mark_hand_edited on public.workouts;
create trigger workouts_mark_hand_edited before update on public.workouts
  for each row execute function public.mark_hand_edited();

-- Same as in 0007, plus:
-- p_from: first day this sync covers completely. p_seen: every workout id WHOOP returned.
-- Both null (the older app version): nothing is removed.
drop function if exists public.whoop_finish_sync(text, text, timestamptz, jsonb, jsonb, text);
create or replace function public.whoop_finish_sync(
  p_access text, p_refresh text, p_expires_at timestamptz,
  p_days jsonb, p_workouts jsonb, p_error text,
  p_from date default null, p_seen text[] default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := public.whoop_require_app_session();
begin
  if not exists (select 1 from public.whoop_connections where user_id = v_uid) then return; end if;
  if (p_access is not null and p_access not like 'v1:%') or (p_refresh is not null and p_refresh not like 'v1:%') then
    raise exception 'tokens_must_be_encrypted' using errcode = '22023';
  end if;
  update public.whoop_connections set
    access_token  = coalesce(p_access, access_token),
    refresh_token = coalesce(p_refresh, refresh_token),
    expires_at    = coalesce(p_expires_at, expires_at),
    sync_started_at = null,
    last_sync_at  = case when p_error is null then now() else last_sync_at end,
    last_error    = left(p_error, 200)
  where user_id = v_uid;

  insert into public.whoop_days (user_id, log_date, kcal, in_progress, updated_at)
  select v_uid, (d ->> 'log_date')::date, (d ->> 'kcal')::integer, coalesce((d ->> 'in_progress')::boolean, false), now()
  from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) d
  on conflict (user_id, log_date) do update set
    kcal = excluded.kcal, in_progress = excluded.in_progress, updated_at = now();

  insert into public.workouts as t (id, user_id, log_date, type, minutes, kcal, notes, source, external_id)
  select gen_random_uuid(), v_uid, (w ->> 'log_date')::date, left(w ->> 'type', 60),
         least(greatest((w ->> 'minutes')::integer, 1), 600),
         case when w ->> 'kcal' is null then null  -- unscored stays unknown (LEAST skips nulls)
              else least((w ->> 'kcal')::integer, 3000) end, left(w ->> 'notes', 280), 'whoop', w ->> 'external_id'
  from jsonb_array_elements(coalesce(p_workouts, '[]'::jsonb)) w
  on conflict (user_id, external_id) where source = 'whoop' do update set
    log_date = excluded.log_date,
    type     = case when t.hand_edited then t.type    else excluded.type end,
    minutes  = case when t.hand_edited then t.minutes else excluded.minutes end,
    -- Being scored again: keep the last known number until the new one is in.
    kcal     = case when t.hand_edited then t.kcal    else coalesce(excluded.kcal, t.kcal) end,
    notes    = case when t.hand_edited then t.notes   else coalesce(excluded.notes, t.notes) end,
    deleted_at = null, gone_from_whoop = false, updated_at = now()
  where t.deleted_at is null or t.gone_from_whoop;

  if p_error is null and p_from is not null and p_seen is not null then
    update public.workouts set deleted_at = now(), gone_from_whoop = true
    where user_id = v_uid and source = 'whoop' and deleted_at is null
      and log_date >= p_from and external_id <> all (p_seen);
  end if;
end $$;
revoke all on function public.whoop_finish_sync(text, text, timestamptz, jsonb, jsonb, text, date, text[]) from public, anon;
grant execute on function public.whoop_finish_sync(text, text, timestamptz, jsonb, jsonb, text, date, text[]) to authenticated;
