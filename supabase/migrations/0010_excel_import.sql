-- Import from Excel: many entries, weigh-ins and goals saved in one step, with a way back. Idempotent.
-- Run before deploying the code that uses it; it changes nothing the live code uses.
--
-- * imports: one row per import, with the ids of what it added. Undo needs nothing on the log tables themselves.
-- * import_seen(): what the log has of the file, and a stamp of the whole log at that moment.
-- * import_log(): exactly the rows that were reviewed, or nothing. If the log's stamp changed since, the review is out of date.
-- * undo_import(): takes out what the import added, except anything changed since.
-- * Only the app can do this, never a connected AI app.

create table if not exists public.imports (
  id           uuid primary key,  -- made on the device: a retry never imports twice
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at   timestamptz not null default now(),
  entry_ids    uuid[] not null default '{}',
  weigh_in_ids uuid[] not null default '{}',
  target_ids   uuid[] not null default '{}'
);
create index if not exists imports_user on public.imports (user_id, created_at desc);
alter table public.imports enable row level security;
drop policy if exists imports_own on public.imports;
create policy imports_own on public.imports for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists imports_no_oauth on public.imports;
create policy imports_no_oauth on public.imports as restrictive for all to authenticated
  using (public.oauth_client_id() is null) with check (public.oauth_client_id() is null);
revoke all on public.imports from public, anon, authenticated;
grant select, insert, update, delete on public.imports to authenticated;

-- Everything below runs as the caller, so the owner-only rules on every table apply.

-- Changes whenever a food, a weigh-in or a goal is added, changed or removed.
create or replace function public.log_stamp()
returns text language sql stable security invoker set search_path = ''
as $$
  select md5(concat_ws('|',
    (select string_agg(concat_ws(' ', e.id, extract(epoch from e.updated_at)), ',' order by e.id) from public.entries e where e.user_id = (select auth.uid())),
    (select string_agg(concat_ws(' ', w.id, extract(epoch from w.updated_at)), ',' order by w.id) from public.weigh_ins w where w.user_id = (select auth.uid())),
    (select string_agg(t.id::text, ',' order by t.id) from public.targets t where t.user_id = (select auth.uid()))));
$$;

-- The rows on the file's days, and the file's own rows wherever they are now (a food can be moved to another day).
create or replace function public.import_seen(p_from date, p_to date, p_ids uuid[])
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'stamp', public.log_stamp(),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'log_date', e.log_date, 'deleted', e.deleted_at is not null))
      from public.entries e where e.user_id = (select auth.uid()) and (e.log_date between p_from and p_to or e.id in (select unnest(p_ids)))), '[]'),
    'weigh_ins', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'log_date', w.log_date))
      from public.weigh_ins w where w.user_id = (select auth.uid()) and (w.log_date between p_from and p_to or w.id in (select unnest(p_ids)))), '[]'));
$$;

-- p_seen:    the stamp import_seen() gave
-- p_foods:   [{id, log_date, logged_at, meal, name, kcal, protein_g, fat_g, carbs_g, notes}]
-- p_weights: [{id, log_date, weight_kg}]      p_goals: [{effective_from, kcal, protein_g}]
create or replace function public.import_log(p_id uuid, p_seen text, p_foods jsonb, p_weights jsonb, p_goals jsonb)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare
  v public.imports;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if public.oauth_client_id() is not null then
    raise exception 'not_from_connected_app' using errcode = '42501';
  end if;
  if jsonb_array_length(p_foods) + jsonb_array_length(p_weights) > 10000 or jsonb_array_length(p_goals) > 2 then
    raise exception 'too_many_rows' using errcode = '22023';
  end if;

  -- One import at a time for each person, so the second sees what the first added.
  perform pg_advisory_xact_lock(hashtextextended('import_log ' || auth.uid()::text, 0));

  insert into public.imports (id) values (p_id) on conflict (id) do nothing returning * into v;
  if v.id is null then
    -- The same import sent again (the first answer got lost): say what it did.
    select * into v from public.imports i where i.id = p_id and i.user_id = auth.uid();
    if v.id is null then raise exception 'bad_import_id' using errcode = '22023'; end if;
    return jsonb_build_object('foods', cardinality(v.entry_ids), 'weights', cardinality(v.weigh_in_ids), 'goals', cardinality(v.target_ids));
  end if;

  if p_seen is distinct from public.log_stamp() then
    raise exception 'changed_since_review';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_foods) as f(log_date date) where f.log_date is null or f.log_date > current_date + 1)
     or exists (select 1 from jsonb_to_recordset(p_weights) as w(log_date date) where w.log_date is null or w.log_date > current_date + 1) then
    raise exception 'future_date' using errcode = '22023';
  end if;

  with added as (
    insert into public.entries (id, log_date, logged_at, meal, name, kcal, protein_g, fat_g, carbs_g, notes)
    select f.id, f.log_date, f.logged_at, f.meal, f.name, f.kcal, f.protein_g, f.fat_g, f.carbs_g, f.notes
      from jsonb_to_recordset(p_foods) as f(id uuid, log_date date, logged_at timestamptz, meal text, name text,
           kcal numeric, protein_g numeric, fat_g numeric, carbs_g numeric, notes text)
    on conflict (id) do nothing returning id
  ) select coalesce(array_agg(id), '{}') into v.entry_ids from added;

  -- One weigh-in per day: the one already in the app is never replaced.
  with added as (
    insert into public.weigh_ins (id, log_date, weight_kg)
    select w.id, w.log_date, w.weight_kg from jsonb_to_recordset(p_weights) as w(id uuid, log_date date, weight_kg numeric)
    on conflict do nothing returning id
  ) select coalesce(array_agg(id), '{}') into v.weigh_in_ids from added;

  with added as (
    insert into public.targets (effective_from, kcal, protein_g, source)
    select g.effective_from, g.kcal, g.protein_g, 'manual'
      from jsonb_to_recordset(p_goals) as g(effective_from date, kcal integer, protein_g integer)
    returning id
  ) select coalesce(array_agg(id), '{}') into v.target_ids from added;

  if cardinality(v.entry_ids) <> jsonb_array_length(p_foods) or cardinality(v.weigh_in_ids) <> jsonb_array_length(p_weights) then
    raise exception 'changed_since_review';
  end if;
  if cardinality(v.entry_ids) + cardinality(v.weigh_in_ids) + cardinality(v.target_ids) = 0 then
    raise exception 'nothing_to_import' using errcode = '22023';
  end if;
  update public.imports set entry_ids = v.entry_ids, weigh_in_ids = v.weigh_in_ids, target_ids = v.target_ids where id = p_id;
  return jsonb_build_object('foods', cardinality(v.entry_ids), 'weights', cardinality(v.weigh_in_ids), 'goals', cardinality(v.target_ids));
end $$;

-- Rows are really deleted, so the same file can be imported again. A row changed or deleted since the import no longer
-- has the import's time on it and stays as it is.
create or replace function public.undo_import(p_id uuid)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare
  v public.imports;
  n_entries integer;
  n_weights integer;
  n_goals integer;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if public.oauth_client_id() is not null then
    raise exception 'not_from_connected_app' using errcode = '42501';
  end if;
  delete from public.imports i where i.id = p_id and i.user_id = auth.uid() returning * into v;
  if v.id is null then
    return jsonb_build_object('removed', 0, 'kept', 0); -- already undone
  end if;
  delete from public.entries e where e.user_id = auth.uid() and e.id = any (v.entry_ids) and e.updated_at = v.created_at;
  get diagnostics n_entries = row_count;
  delete from public.weigh_ins w where w.user_id = auth.uid() and w.id = any (v.weigh_in_ids) and w.updated_at = v.created_at;
  get diagnostics n_weights = row_count;
  delete from public.targets t where t.user_id = auth.uid() and t.id = any (v.target_ids);
  get diagnostics n_goals = row_count;
  return jsonb_build_object('removed', n_entries + n_weights + n_goals,
    'kept', cardinality(v.entry_ids) + cardinality(v.weigh_in_ids) - n_entries - n_weights);
end $$;

revoke all on function public.log_stamp() from public, anon;
grant execute on function public.log_stamp() to authenticated;
revoke all on function public.import_seen(date, date, uuid[]) from public, anon;
grant execute on function public.import_seen(date, date, uuid[]) to authenticated;
revoke all on function public.import_log(uuid, text, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.import_log(uuid, text, jsonb, jsonb, jsonb) to authenticated;
revoke all on function public.undo_import(uuid) from public, anon;
grant execute on function public.undo_import(uuid) to authenticated;
