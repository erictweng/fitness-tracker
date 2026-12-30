\set ON_ERROR_STOP on
-- M0 acceptance checks: invite gate, per-user isolation, admin can't read data.
-- Fake people only (example.com). Runs as a superuser against a scratch DB.

insert into public.invites (email, is_admin) values
  ('admin@example.com', true), ('friend@example.com', false), ('pending@example.com', false);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'Admin@Example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'friend@example.com');

do $$ begin
  assert (select is_admin from public.profiles where user_id = '00000000-0000-0000-0000-00000000000a'),
    'admin profile should be admin';
  assert (select email from public.profiles where user_id = '00000000-0000-0000-0000-00000000000a') = 'admin@example.com',
    'profile email should be normalised';
  assert not (select is_admin from public.profiles where user_id = '00000000-0000-0000-0000-00000000000b'),
    'friend must not be admin';
  assert (select accepted_at is not null from public.invites where email = 'friend@example.com'),
    'invite should be marked accepted';
end $$;

-- Uninvited sign-up is rejected and leaves nothing behind.
do $$ begin
  begin
    insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000cc', 'stranger@example.com');
    raise exception 'uninvited sign-up should have failed';
  exception when raise_exception then
    if sqlerrm <> 'not_invited' then raise; end if;
  end;
  assert not exists (select 1 from auth.users where email = 'stranger@example.com'), 'no auth user for stranger';
  assert not exists (select 1 from public.profiles where email = 'stranger@example.com'), 'no profile for stranger';
end $$;

-- ---------------- as the friend
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);

insert into public.entries (id, log_date, meal, name, kcal, protein_g)
values ('11111111-1111-1111-1111-111111111111', '2026-11-12', 'lunch', 'Chicken bowl', 650, 48);

do $$ begin
  assert (select count(*) from public.entries) = 1, 'friend sees own entry';
  assert (select count(*) from public.profiles) = 1, 'friend sees only own profile';
  -- Retrying the same offline entry id is a conflict, not a duplicate.
  begin
    insert into public.entries (id, log_date, meal, kcal) values ('11111111-1111-1111-1111-111111111111', '2026-11-12', 'lunch', 1);
    raise exception 'duplicate id should conflict';
  exception when unique_violation then null; end;
  -- Cannot write a row for someone else.
  begin
    insert into public.entries (id, user_id, log_date, meal, kcal)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', '2026-11-12', 'lunch', 1);
    raise exception 'writing another user''s row should fail';
  exception when insufficient_privilege then null; end;
  -- Cannot read invites directly.
  begin
    perform 1 from public.invites;
    raise exception 'friend should not read invites';
  exception when insufficient_privilege then null; end;
  -- Cannot use admin RPCs.
  begin
    perform public.admin_invite('x@example.com');
    raise exception 'friend should not invite';
  exception when insufficient_privilege then null; end;
  begin
    perform * from public.admin_list_users();
    raise exception 'friend should not list users';
  exception when insufficient_privilege then null; end;
  -- Cannot promote self.
  begin
    update public.profiles set is_admin = true where user_id = auth.uid();
    raise exception 'friend should not set is_admin';
  exception when insufficient_privilege then null; end;
  -- Can change own settings.
  update public.profiles set goal = 'bulk', goal_adjust_kcal = 300, weight_unit = 'kg' where user_id = auth.uid();
  assert (select goal from public.profiles) = 'bulk', 'friend can edit own settings';
end $$;

-- ---------------- as the admin
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$ begin
  assert (select count(*) from public.entries) = 0, 'admin must NOT see friend entries';
  assert (select count(*) from public.entries where user_id = '00000000-0000-0000-0000-00000000000b') = 0,
    'admin filtering by friend id still sees nothing';
  assert (select count(*) from public.profiles) = 1, 'admin sees only own profile row';
  assert (select count(*) from public.admin_list_users()) = 2, 'admin lists both users';
  perform public.admin_invite('  New.Person@Example.COM ');
  assert exists (select 1 from public.admin_list_pending_invites() where email = 'new.person@example.com'),
    'invite stored normalised';
  perform public.admin_revoke_invite('pending@example.com');
  assert not exists (select 1 from public.admin_list_pending_invites() where email = 'pending@example.com'),
    'revoked invite no longer pending';
  perform public.touch_last_active();
  assert (select last_active_at is not null from public.profiles), 'touch_last_active sets own row';
end $$;

-- ---------------- anonymous
reset role;
set role anon;
do $$ begin
  begin
    perform 1 from public.entries;
    raise exception 'anon should not read entries';
  exception when insufficient_privilege then null; end;
  begin
    perform public.admin_list_users();
    raise exception 'anon should not call admin RPCs';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Revoked invite can no longer sign up.
do $$ begin
  begin
    insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000dd', 'pending@example.com');
    raise exception 'revoked invite should block sign-up';
  exception when raise_exception then
    if sqlerrm <> 'not_invited' then raise; end if;
  end;
end $$;


-- ---------------- M1: onboarding RPC + source column
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ begin
  perform public.complete_onboarding('female', (current_date - interval '30 years')::date, 165, 60, 'light', 'cut', -500,
    'per_kg', 2, 'kg', 'cm', 'America/New_York', current_date, 1700, 120, 'suggested');
  assert (select onboarded_at is not null from public.profiles), 'onboarded';
  assert (select count(*) from public.weigh_ins) = 1, 'first weigh-in saved';
  assert (select kcal from public.targets order by effective_from desc limit 1) = 1700, 'first target saved';
  assert (select source from public.entries limit 1) = 'app', 'entries default source = app';
  -- Re-running onboarding the same day replaces the weigh-in instead of failing.
  perform public.complete_onboarding('female', (current_date - interval '30 years')::date, 165, 61, 'light', 'cut', -500,
    'per_kg', 2, 'kg', 'cm', 'America/New_York', current_date, 1700, 122, 'manual');
  assert (select count(*) from public.weigh_ins) = 1, 'still one weigh-in';
  assert (select weight_kg from public.weigh_ins) = 61, 'weigh-in updated';
  begin
    perform public.complete_onboarding('female', (current_date - interval '5 years')::date, 165, 61, 'light', 'cut', -500,
      'per_kg', 2, 'kg', 'cm', 'UTC', current_date, 1700, 122, 'manual');
    raise exception 'under-13 should be rejected';
  exception when invalid_parameter_value then null; end;
  begin
    insert into public.entries (id, log_date, meal, kcal, source) values (gen_random_uuid(), current_date, 'lunch', 1, 'robot');
    raise exception 'bad source should fail';
  exception when check_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$ begin
  assert (select count(*) from public.weigh_ins) = 0, 'admin cannot see friend weigh-ins';
  assert (select count(*) from public.targets) = 0, 'admin cannot see friend targets';
end $$;
reset role;
set role anon;
do $$ begin
  begin
    perform public.complete_onboarding('male', '2000-01-01'::date, 180, 80, 'light', 'cut', -500, 'per_lb', 1, 'lb', 'ftin', 'UTC', current_date, 2000, 176, 'manual');
    raise exception 'anon should not onboard';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ---------------- M2: foods/meals can only point at your own rows
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.foods (id, name, kcal, protein_g) values ('22222222-2222-2222-2222-22222222222a', 'Admin oats', 300, 10);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
insert into public.foods (id, name, kcal, protein_g, serving_label, serving_g) values ('22222222-2222-2222-2222-22222222222b', 'Rice', 130, 2.7, '100 g', 100);
insert into public.meals (id, name) values ('33333333-3333-3333-3333-33333333333b', 'Usual lunch');
insert into public.meal_items (meal_id, food_id, servings) values ('33333333-3333-3333-3333-33333333333b', '22222222-2222-2222-2222-22222222222b', 1.5);
do $$ begin
  assert (select count(*) from public.foods) = 1, 'friend sees only own food';
  begin
    insert into public.meal_items (meal_id, food_id) values ('33333333-3333-3333-3333-33333333333b', '22222222-2222-2222-2222-22222222222a');
    raise exception 'meal item pointing at another user''s food should fail';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.entries (id, log_date, meal, kcal, food_id) values (gen_random_uuid(), current_date, 'lunch', 1, '22222222-2222-2222-2222-22222222222a');
    raise exception 'entry pointing at another user''s food should fail';
  exception when insufficient_privilege then null; end;
  insert into public.entries (id, log_date, meal, kcal, food_id) values (gen_random_uuid(), current_date, 'lunch', 195, '22222222-2222-2222-2222-22222222222b');
  -- Saved foods are archived, never deleted, while entries point at them.
  begin
    delete from public.foods where id = '22222222-2222-2222-2222-22222222222b';
    raise exception 'deleting a used food should fail';
  exception when foreign_key_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$ begin
  assert (select count(*) from public.meals) = 0, 'admin cannot see friend meals';
  assert (select count(*) from public.meal_items) = 0, 'admin cannot see friend meal items';
end $$;
reset role;

-- ---------------- M3: one weigh-in per day, replace returns previous value
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$
declare v numeric;
begin
  v := public.save_weigh_in(gen_random_uuid(), current_date - 3, 80);
  assert v is null, 'first weigh-in of the day returns null';
  v := public.save_weigh_in(gen_random_uuid(), current_date - 3, 79.5);
  assert v = 80, 'replacing returns the previous value';
  assert (select count(*) from public.weigh_ins where log_date = current_date - 3) = 1, 'still one row for the day';
  update public.weigh_ins set deleted_at = now() where log_date = current_date - 3;
  v := public.save_weigh_in(gen_random_uuid(), current_date - 3, 79);
  assert v is null, 'a deleted day counts as empty';
  assert (select deleted_at is null from public.weigh_ins where log_date = current_date - 3), 'saving revives the day';
  begin
    perform public.save_weigh_in(gen_random_uuid(), current_date + 5, 79);
    raise exception 'future weigh-in should fail';
  exception when invalid_parameter_value then null; end;
  update public.profiles set suggestion_dismissed_week = current_date where user_id = auth.uid();
  assert (select suggestion_dismissed_week from public.profiles) = current_date, 'user can dismiss suggestions';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$ begin
  assert (select count(*) from public.weigh_ins) = 0, 'admin still cannot see friend weigh-ins';
end $$;
reset role;

-- ---------------- M4: notes, self-delete, admin removal
insert into public.invites (email) values ('leaver@example.com'), ('removed@example.com');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'leaver@example.com'),
  ('00000000-0000-0000-0000-0000000000d1', 'removed@example.com');

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
do $$
declare f uuid; m uuid;
begin
  insert into public.foods (name, kcal) values ('Oats', 150) returning id into f;
  insert into public.meals (name) values ('Breakfast') returning id into m;
  insert into public.meal_items (meal_id, food_id) values (m, f);
  insert into public.entries (id, log_date, meal, food_id, kcal, notes)
    values (gen_random_uuid(), current_date, 'breakfast', f, 150, 'half a cup, guessed');
  insert into public.weigh_ins (id, log_date, weight_kg) values (gen_random_uuid(), current_date, 80);
  insert into public.targets (effective_from, kcal, protein_g, source) values (current_date, 2000, 150, 'manual');
  begin
    insert into public.entries (id, log_date, meal, kcal, notes)
      values (gen_random_uuid(), current_date, 'lunch', 1, repeat('x', 281));
    raise exception 'notes over 280 chars should fail';
  exception when check_violation then null; end;
  -- A friend can't remove anyone.
  begin
    perform public.admin_remove_user('removed@example.com');
    raise exception 'non-admin removal should fail';
  exception when insufficient_privilege then null; end;
  perform public.delete_my_account();
end $$;
reset role;
do $$ begin
  assert not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000c1'), 'login deleted';
  assert (select count(*) from public.profiles where user_id = '00000000-0000-0000-0000-0000000000c1') = 0, 'profile deleted';
  assert (select count(*) from public.foods where user_id = '00000000-0000-0000-0000-0000000000c1') = 0, 'foods deleted';
  assert (select count(*) from public.meals where user_id = '00000000-0000-0000-0000-0000000000c1') = 0, 'meals deleted';
  assert (select count(*) from public.meal_items where user_id = '00000000-0000-0000-0000-0000000000c1') = 0, 'meal items deleted';
  assert (select count(*) from public.entries where user_id = '00000000-0000-0000-0000-0000000000c1') = 0, 'entries deleted';
  assert (select count(*) from public.weigh_ins where user_id = '00000000-0000-0000-0000-0000000000c1') = 0, 'weigh-ins deleted';
  assert (select count(*) from public.targets where user_id = '00000000-0000-0000-0000-0000000000c1') = 0, 'targets deleted';
  assert exists (select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000b'), 'other users untouched';
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$ begin
  begin
    perform public.admin_remove_user('admin@example.com');
    raise exception 'admin removing self should fail';
  exception when raise_exception then
    if sqlerrm <> 'cannot_remove_self' then raise; end if;
  end;
  begin
    perform public.delete_my_account();
    raise exception 'last admin self-delete should fail';
  exception when raise_exception then
    if sqlerrm <> 'last_admin' then raise; end if;
  end;
  perform public.admin_remove_user('  Removed@Example.com ');
end $$;
reset role;
do $$ begin
  assert not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000d1'), 'removed login deleted';
  assert (select revoked_at is not null from public.invites where email = 'removed@example.com'), 'removed invite revoked';
  assert exists (select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000a'), 'admin still there';
end $$;
-- Signing back in after removal is blocked by the invite gate.
do $$ begin
  begin
    insert into auth.users (id, email) values (gen_random_uuid(), 'removed@example.com');
    raise exception 'removed user sign-up should fail';
  exception when raise_exception then
    if sqlerrm <> 'not_invited' then raise; end if;
  end;
end $$;

-- ---------------------------------------------------------------- M4.5: Claude tokens + workouts
-- Friend (b) logs from the app, then through a connected Claude (token with a client_id claim).
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', false);
insert into public.entries (id, log_date, meal, name, kcal, source)
  values ('00000000-0000-0000-0000-0000000000e1', '2026-11-20', 'lunch', 'app pretending to be claude', 100, 'claude');
insert into public.workouts (id, log_date, type, minutes, kcal)
  values ('00000000-0000-0000-0000-0000000000f1', '2026-11-20', 'Push day', 45, 250);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","client_id":"claude-test"}', false);
insert into public.entries (id, log_date, meal, name, kcal, source)
  values ('00000000-0000-0000-0000-0000000000e2', '2026-11-20', 'lunch', 'eggs via claude', 300, 'app');
insert into public.workouts (id, log_date, type, minutes)
  values ('00000000-0000-0000-0000-0000000000f2', '2026-11-20', '5k run', 30);
do $$
declare n int;
begin
  -- Claude can edit a live entry...
  update public.entries set kcal = 320 where id = '00000000-0000-0000-0000-0000000000e2';
  get diagnostics n = row_count; assert n = 1, 'claude can edit its entry';
  update public.entries set name = 'edited by claude' where id = '00000000-0000-0000-0000-0000000000e1';
  get diagnostics n = row_count; assert n = 1, 'claude can edit an app entry';
  -- ...but can't delete, soft-delete, or change settings/targets/foods.
  delete from public.entries where id = '00000000-0000-0000-0000-0000000000e2';
  get diagnostics n = row_count; assert n = 0, 'claude delete must do nothing';
  delete from public.workouts where id = '00000000-0000-0000-0000-0000000000f1';
  get diagnostics n = row_count; assert n = 0, 'claude workout delete must do nothing';
  begin
    update public.entries set deleted_at = now() where id = '00000000-0000-0000-0000-0000000000e2';
    raise exception 'claude soft-delete should fail';
  exception when insufficient_privilege then null;
  end;
  update public.profiles set goal = 'bulk' where user_id = '00000000-0000-0000-0000-00000000000b';
  get diagnostics n = row_count; assert n = 0, 'claude must not change settings';
  begin
    insert into public.targets (effective_from, kcal, protein_g, source) values ('2026-11-20', 3000, 200, 'manual');
    raise exception 'claude target insert should fail';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.foods (name, kcal) values ('claude food', 100);
    raise exception 'claude saved-food insert should fail';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.delete_my_account();
    raise exception 'claude account deletion should fail';
  exception when insufficient_privilege then
    if sqlerrm <> 'not_from_connected_app' then raise; end if;
  end;
  assert (select count(*) from public.workouts) = 2, 'claude sees own workouts';
end $$;
-- Admin's Claude token has no admin powers.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","client_id":"claude-test"}', false);
do $$ begin
  assert not public.is_admin(), 'admin via claude token must not be admin';
  assert (select count(*) from public.workouts) = 0, 'another user sees no workouts';
  assert (select count(*) from public.entries where user_id = '00000000-0000-0000-0000-00000000000b') = 0,
    'claude token for a sees none of b''s entries';
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false);
do $$ begin
  assert public.is_admin(), 'admin in the app is still admin';
end $$;
-- Back in the app as b: app edits keep "via Claude"; the app can't fake it on edit either.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', false);
update public.entries set kcal = 330 where id = '00000000-0000-0000-0000-0000000000e2';
update public.workouts set source = 'claude' where id = '00000000-0000-0000-0000-0000000000f1';
update public.entries set deleted_at = now() where id = '00000000-0000-0000-0000-0000000000e2';
reset role;
do $$ begin
  assert (select source from public.entries where id = '00000000-0000-0000-0000-0000000000e1') = 'claude',
    'edited by claude → via claude';
  assert (select source || '/' || oauth_client_id from public.entries where id = '00000000-0000-0000-0000-0000000000e2') = 'claude/claude-test',
    'claude insert stamped with client id, kept after app edit';
  assert (select deleted_at is not null from public.entries where id = '00000000-0000-0000-0000-0000000000e2'), 'app can still delete';
  assert (select source from public.workouts where id = '00000000-0000-0000-0000-0000000000f1') = 'app', 'app cannot fake claude';
  assert (select source from public.workouts where id = '00000000-0000-0000-0000-0000000000f2') = 'claude', 'claude workout stamped';
end $$;

-- ---------------------------------------------------------------- 0009: which AI app logged it
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', false);
insert into public.connected_apps (client_id, app) values ('gpt-test', 'chatgpt'), ('codex-test', 'codex');
insert into public.entries (id, log_date, meal, name, kcal, source)
  values ('00000000-0000-0000-0000-0000000000a1', '2026-11-21', 'lunch', 'app pretending to be chatgpt', 100, 'chatgpt');
do $$ begin
  begin
    insert into public.connected_apps (client_id, app) values ('x', 'robot');
    raise exception 'unknown app should fail';
  exception when check_violation then null;
  end;
  begin
    insert into public.connected_apps (user_id, client_id, app) values ('00000000-0000-0000-0000-00000000000a', 'x', 'codex');
    raise exception 'naming an app for someone else should fail';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","client_id":"gpt-test"}', false);
insert into public.entries (id, log_date, meal, name, kcal, source)
  values ('00000000-0000-0000-0000-0000000000a2', '2026-11-21', 'lunch', 'via chatgpt', 100, 'claude');
insert into public.workouts (id, log_date, type, minutes) values ('00000000-0000-0000-0000-0000000000a3', '2026-11-21', 'Row', 20);
select public.save_weigh_in('00000000-0000-0000-0000-0000000000a4', '2026-11-21', 80, 'app');
do $$
declare n int;
begin
  -- The limits in 0006 are for every connected app.
  delete from public.entries where id = '00000000-0000-0000-0000-0000000000a2';
  get diagnostics n = row_count; assert n = 0, 'chatgpt delete must do nothing';
  begin
    update public.entries set deleted_at = now() where id = '00000000-0000-0000-0000-0000000000a2';
    raise exception 'chatgpt soft-delete should fail';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.targets (effective_from, kcal, protein_g, source) values ('2026-11-21', 3000, 200, 'manual');
    raise exception 'chatgpt target insert should fail';
  exception when insufficient_privilege then null;
  end;
  assert (select string_agg(client_id, ',') from public.connected_apps) = 'gpt-test', 'a connected app sees only its own connection';
  -- It can't rename itself or another connection.
  update public.connected_apps set app = 'claude';
  get diagnostics n = row_count; assert n = 0, 'a connected app cannot rename a connection';
  begin
    insert into public.connected_apps (client_id, app) values ('y', 'claude');
    raise exception 'a connected app cannot add a connection';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","client_id":"codex-test"}', false);
insert into public.entries (id, log_date, meal, name, kcal) values ('00000000-0000-0000-0000-0000000000a5', '2026-11-21', 'lunch', 'via codex', 100);
-- The admin's token with the same client id isn't theirs to name: no row of their own, so Claude.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","client_id":"gpt-test"}', false);
insert into public.entries (id, log_date, meal, name, kcal) values ('00000000-0000-0000-0000-0000000000a6', '2026-11-21', 'lunch', 'other user', 100);
do $$ begin
  assert (select count(*) from public.connected_apps) = 0, 'another user sees no connections';
end $$;
-- Back in the app: edits keep the name, and the app can't take one on.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', false);
update public.entries set kcal = 120 where id = '00000000-0000-0000-0000-0000000000a2';
update public.entries set source = 'codex' where id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2');
reset role;
do $$ begin
  assert (select source from public.entries where id = '00000000-0000-0000-0000-0000000000a1') = 'app', 'app cannot fake chatgpt or codex';
  assert (select source || '/' || oauth_client_id from public.entries where id = '00000000-0000-0000-0000-0000000000a2') = 'chatgpt/gpt-test', 'chatgpt stamped, kept after app edits';
  assert (select source from public.workouts where id = '00000000-0000-0000-0000-0000000000a3') = 'chatgpt', 'chatgpt workout stamped';
  assert (select source from public.weigh_ins where user_id = '00000000-0000-0000-0000-00000000000b' and log_date = '2026-11-21') = 'chatgpt', 'chatgpt weigh-in stamped';
  assert (select source from public.entries where id = '00000000-0000-0000-0000-0000000000a5') = 'codex', 'codex stamped';
  assert (select source from public.entries where id = '00000000-0000-0000-0000-0000000000a6') = 'claude', 'a connection without a name is Claude';
  -- Leave no trace for the checks below.
  delete from public.entries where id::text like '00000000-0000-0000-0000-0000000000a%';
  delete from public.workouts where id = '00000000-0000-0000-0000-0000000000a3';
  delete from public.weigh_ins where log_date = '2026-11-21';
end $$;

-- ---------------------------------------------------------------- 0010: import from Excel
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', false);
-- A weigh-in typed in the app, and a goal, from before.
select public.save_weigh_in('00000000-0000-0000-0000-0000000000b0', '2026-10-02', 80);
create temp table counts as select (select count(*) from public.entries) e, (select count(*) from public.weigh_ins) w, (select count(*) from public.targets) t;
do $$
declare
  foods jsonb := '[{"id":"00000000-0000-0000-0000-0000000000b1","log_date":"2026-10-01","logged_at":"2026-10-01T12:00:00Z","meal":"lunch","name":"One","kcal":510.04,"protein_g":31.5,"fat_g":null,"carbs_g":62,"notes":"1 bowl"},
                    {"id":"00000000-0000-0000-0000-0000000000b2","log_date":"2026-10-01","logged_at":"2026-10-01T12:00:01Z","meal":"dinner","name":"Two","kcal":300,"protein_g":null,"fat_g":null,"carbs_g":null,"notes":null},
                    {"id":"00000000-0000-0000-0000-0000000000b3","log_date":"2026-10-02","logged_at":"2026-10-02T12:00:00Z","meal":"snack","name":"Three","kcal":100,"protein_g":1,"fat_g":1,"carbs_g":1,"notes":null}]';
  weights jsonb := '[{"id":"00000000-0000-0000-0000-0000000000b4","log_date":"2026-10-01","weight_kg":82.5},{"id":"00000000-0000-0000-0000-0000000000b6","log_date":"2026-10-03","weight_kg":83}]';
  goals jsonb := '[{"effective_from":"2026-10-01","kcal":2300,"protein_g":140}]';
  bad jsonb;
  a uuid := '00000000-0000-0000-0000-0000000000c1';
  b uuid := '00000000-0000-0000-0000-0000000000c2';
  seen text := public.log_stamp();
  got jsonb;
begin
  -- One bad row and nothing is saved.
  foreach bad in array array['{"meal":"brunch"}'::jsonb, '{"kcal":-1}', '{"log_date":"2999-01-01"}', '{"log_date":null}', '{"kcal":null}'] loop
    begin
      perform public.import_log(a, seen, jsonb_set(foods, '{2}', (foods->2) || bad), weights, goals);
      raise exception 'a bad row should fail: %', bad;
    exception when check_violation or not_null_violation or invalid_parameter_value then null;
    end;
  end loop;
  assert (select (count(*), (select count(*) from public.imports)) = ((select e from counts), 0::bigint) from public.entries), 'a failed import leaves nothing';

  -- A weight for a day that has one by now, and nothing is saved either.
  begin
    perform public.import_log(a, seen, foods, weights || '[{"id":"00000000-0000-0000-0000-0000000000b5","log_date":"2026-10-02","weight_kg":70}]', goals);
    raise exception 'an out-of-date review should fail';
  exception when raise_exception then
    if sqlerrm <> 'changed_since_review' then raise; end if;
  end;
  assert (select count(*) from public.targets) = (select t from counts) and (select count(*) from public.entries) = (select e from counts), 'an out-of-date review leaves nothing';

  -- Something else logged on one of the days, a weight, or a goal, after the file was opened: nothing is saved.
  insert into public.entries (id, log_date, meal, name, kcal) values ('00000000-0000-0000-0000-0000000000b9', '2026-10-01', 'lunch', 'Typed meanwhile', 510);
  begin
    perform public.import_log(a, seen, foods, weights, goals);
    raise exception 'a log that changed meanwhile should fail';
  exception when raise_exception then
    if sqlerrm <> 'changed_since_review' then raise; end if;
  end;
  got := public.import_seen('2026-10-01', '2026-10-03', '{}');
  assert got->>'stamp' <> seen and jsonb_array_length(got->'entries') = 1 and jsonb_array_length(got->'weigh_ins') = 1, 'the file''s days, and a new stamp';
  update public.entries set kcal = 500, updated_at = now() + interval '1 second' where id = '00000000-0000-0000-0000-0000000000b9';
  assert public.log_stamp() <> got->>'stamp', 'an edit changes the stamp';
  got := public.import_seen('2026-10-01', '2026-10-03', '{}');
  insert into public.targets (id, effective_from, kcal, protein_g, source) values ('00000000-0000-0000-0000-0000000000b9', '2026-10-05', 2000, 100, 'manual');
  assert public.log_stamp() <> got->>'stamp', 'a new goal changes the stamp';
  delete from public.targets where id = '00000000-0000-0000-0000-0000000000b9';
  delete from public.entries where id = '00000000-0000-0000-0000-0000000000b9';
  assert public.log_stamp() = seen, 'the same log has the same stamp';

  assert public.import_log(a, seen, foods, weights, goals) = '{"foods":3,"weights":2,"goals":1}', 'import counts';
  assert public.import_log(a, seen, foods, weights, goals) = '{"foods":3,"weights":2,"goals":1}', 'a retry says the same';
  assert (select count(*) - (select e from counts) from public.entries) = 3, 'a retry adds nothing';
  assert (select weight_kg from public.weigh_ins where log_date = '2026-10-02') = 80, 'the weight typed in the app stays';
  assert (select (source, fat_g is null, kcal) = ('app', true, 510.0) from public.entries where id = '00000000-0000-0000-0000-0000000000b1'), 'saved as the app, unknown fat stays unknown';
  begin
    perform public.import_log(b, public.log_stamp(), foods, weights, goals);
    raise exception 'a second copy of the same review should fail';
  exception when raise_exception then
    if sqlerrm <> 'changed_since_review' then raise; end if;
  end;
  begin
    perform public.import_log(b, public.log_stamp(), '[]', '[]', '[]');
    raise exception 'an empty import should fail';
  exception when invalid_parameter_value then null;
  end;

  -- A food moved to another day is still found by its id.
  update public.entries set log_date = '2026-11-20', updated_at = now() + interval '1 second' where id = '00000000-0000-0000-0000-0000000000b2';
  assert jsonb_array_length(public.import_seen('2026-10-01', '2026-10-03', array['00000000-0000-0000-0000-0000000000b2'::uuid])->'entries') = 3, 'a moved food is seen';
  assert jsonb_array_length(public.import_seen('2026-10-01', '2026-10-03', '{}')->'entries') = 2, 'and only for the file it came from';

  -- Undo keeps what was changed or deleted since, and takes out the rest.
  update public.entries set kcal = 310, updated_at = now() + interval '1 second' where id = '00000000-0000-0000-0000-0000000000b2';
  update public.entries set deleted_at = now(), updated_at = now() + interval '1 second' where id = '00000000-0000-0000-0000-0000000000b3';
  update public.weigh_ins set weight_kg = 78, updated_at = now() + interval '1 second' where log_date = '2026-10-03';
  assert public.undo_import(a) = '{"removed":3,"kept":3}', 'undo counts, the goal too';
  assert public.undo_import(a) = '{"removed":0,"kept":0}', 'undo twice does nothing more';
  assert not exists (select 1 from public.entries where id = '00000000-0000-0000-0000-0000000000b1'), 'undo really removes';
  assert (select weight_kg from public.weigh_ins where log_date = '2026-10-02') = 80, 'undo leaves the app''s own weight';
  assert (select count(*) - (select t from counts) from public.targets) = 0, 'undo removes the goal';
  assert (select count(*) from public.imports) = 0, 'undo removes the import';

  -- What undo took out can come back.
  assert public.import_log(b, public.log_stamp(), jsonb_build_array(foods->0), jsonb_build_array(weights->0), '[]') = '{"foods":1,"weights":1,"goals":0}', 'import again after undo';
end $$;
-- Someone else sees nothing of it and can't undo it. (They can use the same row ids only if those are free.)
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false);
do $$ begin
  assert (select count(*) from public.imports) = 0, 'other user sees no imports';
  assert public.import_seen('2026-10-01', '2026-10-03', array['00000000-0000-0000-0000-0000000000b1'::uuid]) @> '{"entries":[],"weigh_ins":[]}', 'other user sees none of the rows';
  assert public.undo_import('00000000-0000-0000-0000-0000000000c2') = '{"removed":0,"kept":0}', 'other user cannot undo';
  begin
    perform public.import_log('00000000-0000-0000-0000-0000000000c2', public.log_stamp(), '[]', '[]', '[]');
    raise exception 'another user''s import id should fail';
  exception when invalid_parameter_value then null;
  end;
end $$;
-- No connected AI app can import or undo, not even by writing to the table.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","client_id":"claude-code-test"}', false);
do $$ begin
  begin
    perform public.import_log(gen_random_uuid(), public.log_stamp(), '[]', '[]', '[]');
    raise exception 'an AI app must not import';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.undo_import('00000000-0000-0000-0000-0000000000c2');
    raise exception 'an AI app must not undo an import';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.imports (id) values (gen_random_uuid());
    raise exception 'an AI app must not write imports';
  exception when insufficient_privilege then null;
  end;
  assert (select count(*) from public.imports) = 0, 'an AI app sees no imports';
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.imports) = 1, 'the import is still there';
  assert not has_function_privilege('anon', 'public.import_log(uuid, text, jsonb, jsonb, jsonb)', 'execute'), 'anon cannot import';
  assert not has_function_privilege('anon', 'public.import_seen(date, date, uuid[])', 'execute'), 'anon cannot look';
  assert not has_function_privilege('anon', 'public.undo_import(uuid)', 'execute'), 'anon cannot undo';
  -- Leave no trace for the checks below.
  delete from public.imports;
  delete from public.entries where id::text like '00000000-0000-0000-0000-0000000000b%';
  delete from public.weigh_ins where log_date between '2026-10-01' and '2026-10-03';
end $$;
drop table counts;

-- ---------------------------------------------------------------- M5: WHOOP
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', false);
do $$
declare n int;
begin
  -- Plaintext tokens are refused.
  begin
    perform public.whoop_save_connection(1, 'plain', null, now() + interval '1 hour', 'offline');
    raise exception 'plaintext token should be refused';
  exception when invalid_parameter_value then null;
  end;
  perform public.whoop_save_connection(42, 'v1:acc', 'v1:ref', now() + interval '1 hour', 'offline read:cycles read:workout');
  assert (select connected from public.whoop_status()), 'connected after save';
  -- Even the owner can't read the token table directly.
  begin
    perform 1 from public.whoop_connections;
    raise exception 'owner must not read whoop_connections directly';
  exception when insufficient_privilege then null;
  end;
  -- Sync lock: second begin within 60 s gets nothing.
  assert (select count(*) from public.whoop_begin_sync(0)) = 1, 'first sync gets tokens';
  assert (select count(*) from public.whoop_begin_sync(0)) = 0, 'concurrent sync locked out';
  perform public.whoop_finish_sync('v1:acc2', 'v1:ref2', now() + interval '1 hour',
    '[{"log_date":"2026-11-19","kcal":2500,"in_progress":false},{"log_date":"2026-11-20","kcal":900,"in_progress":true}]',
    '[{"external_id":"w-1","log_date":"2026-11-20","type":"Running","minutes":31,"kcal":null,"notes":null}]', null);
  assert (select count(*) from public.whoop_days) = 2, 'days imported';
  assert (select source from public.workouts where external_id = 'w-1') = 'whoop', 'workout imported as whoop';
  assert (select kcal is null from public.workouts where external_id = 'w-1'), 'unscored kcal stays unknown';
  -- Fresh: begin with min age 600 s gets nothing; with 0 it does.
  assert (select count(*) from public.whoop_begin_sync(600)) = 0, 'fresh sync skipped';
  assert (select count(*) from public.whoop_begin_sync(0)) = 1, 'forced sync runs';
  -- Re-import: scored kcal fills in, no duplicate; a deleted workout stays deleted.
  perform public.whoop_finish_sync(null, null, null, '[]',
    '[{"external_id":"w-1","log_date":"2026-11-20","type":"Running","minutes":31,"kcal":320,"notes":"Strain 9.1"}]', null);
  assert (select count(*) from public.workouts where external_id = 'w-1') = 1, 'no duplicate import';
  assert (select kcal from public.workouts where external_id = 'w-1') = 320, 'scored kcal filled in';
  update public.workouts set deleted_at = now() where external_id = 'w-1';
  perform public.whoop_begin_sync(0);
  perform public.whoop_finish_sync(null, null, null, '[]',
    '[{"external_id":"w-1","log_date":"2026-11-20","type":"Running","minutes":31,"kcal":330,"notes":null}]', null);
  assert (select deleted_at is not null and kcal = 320 from public.workouts where external_id = 'w-1'), 'deleted stays deleted';
  -- 0008. Changed in WHOOP: updated here, unless it was edited in this app. The older call (no window) removes nothing.
  perform public.whoop_begin_sync(0);
  perform public.whoop_finish_sync(null, null, null, '[]',
    '[{"external_id":"w-2","log_date":"2026-11-20","type":"Yoga","minutes":30,"kcal":100,"notes":null},
      {"external_id":"w-3","log_date":"2026-11-20","type":"Rowing","minutes":20,"kcal":200,"notes":null},
      {"external_id":"w-old","log_date":"2026-11-10","type":"Hike","minutes":90,"kcal":600,"notes":null}]', null);
  assert (select bool_and(not hand_edited) from public.workouts where external_id in ('w-2', 'w-3')), 'imports are not hand edits';
  update public.workouts set type = 'My row' where external_id = 'w-3';
  assert (select hand_edited from public.workouts where external_id = 'w-3'), 'edit in the app is marked';
  perform public.whoop_begin_sync(0);
  perform public.whoop_finish_sync(null, null, null, '[]',
    '[{"external_id":"w-2","log_date":"2026-11-20","type":"Pilates","minutes":45,"kcal":180,"notes":null},
      {"external_id":"w-3","log_date":"2026-11-20","type":"Rowing","minutes":25,"kcal":250,"notes":null}]', null);
  assert (select type = 'Pilates' and minutes = 45 and kcal = 180 and not hand_edited from public.workouts where external_id = 'w-2'), 'edit in WHOOP arrives';
  assert (select type = 'My row' and minutes = 20 and kcal = 200 from public.workouts where external_id = 'w-3'), 'edit in the app wins';
  assert (select deleted_at is null from public.workouts where external_id = 'w-old'), 'no window: nothing removed';
  -- Deleted in WHOOP: removed inside the window only, never other people's or typed workouts, and not on a failed sync.
  insert into public.workouts (id, log_date, type, minutes) values ('00000000-0000-0000-0000-0000000000f8', '2026-11-20', 'Typed', 30);
  perform public.whoop_begin_sync(0);
  perform public.whoop_finish_sync(null, null, null, '[]', '[]', 'unavailable', '2026-11-18', array[]::text[]);
  assert (select deleted_at is null from public.workouts where external_id = 'w-2'), 'failed sync removes nothing';
  perform public.whoop_begin_sync(0);
  perform public.whoop_finish_sync(null, null, null, '[]', '[]', null, '2026-11-18', array['w-3']);
  assert (select deleted_at is not null from public.workouts where external_id = 'w-2'), 'deleted in WHOOP goes away';
  assert (select deleted_at is null from public.workouts where external_id = 'w-3'), 'still in WHOOP stays';
  assert (select deleted_at is null from public.workouts where external_id = 'w-old'), 'before the window stays';
  assert (select deleted_at is null from public.workouts where id = '00000000-0000-0000-0000-0000000000f8'), 'typed workout stays';
  -- WHOOP returns it again: it comes back. The one deleted in the app (w-1) does not.
  perform public.whoop_begin_sync(0);
  perform public.whoop_finish_sync(null, null, null, '[]',
    '[{"external_id":"w-1","log_date":"2026-11-20","type":"Running","minutes":31,"kcal":330,"notes":null},
      {"external_id":"w-2","log_date":"2026-11-20","type":"Pilates","minutes":45,"kcal":null,"notes":null}]', null, '2026-11-18', array['w-1','w-2','w-3']);
  assert (select deleted_at is null and kcal = 180 from public.workouts where external_id = 'w-2'), 'back in WHOOP, back here';
  assert (select deleted_at is not null from public.workouts where external_id = 'w-1'), 'deleted in the app stays deleted';
  -- The app can't write day totals directly.
  begin
    insert into public.whoop_days (log_date, kcal) values ('2026-11-18', 9999);
    raise exception 'direct whoop_days insert should fail';
  exception when insufficient_privilege then null;
  end;
end $$;
-- Claude's token can't touch WHOOP at all.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","client_id":"claude-test"}', false);
do $$ begin
  assert (select count(*) from public.whoop_status()) = 0, 'claude sees no whoop status';
  begin
    perform public.whoop_tokens();
    raise exception 'claude must not get whoop tokens';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.whoop_begin_sync(0);
    raise exception 'claude must not sync';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.whoop_disconnect();
    raise exception 'claude must not disconnect';
  exception when insufficient_privilege then null;
  end;
end $$;
-- Another user sees none of b's WHOOP data.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false);
do $$ begin
  assert (select count(*) from public.whoop_days) = 0, 'other user sees no whoop days';
  assert (select count(*) from public.whoop_status()) = 0, 'other user not connected';
  assert (select count(*) from public.whoop_begin_sync(0)) = 0, 'other user gets no tokens';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', false);
select public.whoop_disconnect();
do $$ begin
  assert (select count(*) from public.whoop_status()) = 0, 'disconnect removes tokens';
  assert (select count(*) from public.whoop_days) = 2, 'history kept after disconnect';
end $$;
reset role;

\echo 'fitness-tracker migration checks passed'
