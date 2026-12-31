-- Restore from backup. Run in Supabase > SQL Editor after schema.sql.
-- Only adds a function; it does not change any existing data. Safe to run again.
--
-- Adds what is missing from a backup file to the caller's own account and
-- never changes existing rows. It is one transaction: any error undoes it all.
-- It runs with the caller's permissions, so row-level security still applies.

create or replace function public.restore_backup(backup jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  me uuid := auth.uid();
  ex record;
  found_id uuid;
  ids jsonb := '{}';          -- exercise id in the file -> id in this account
  n_exercises int := 0; n_sets int; n_runs int; n_checkins int; n_goals int; n_rules int; n_rest int;
begin
  if me is null then raise exception 'Not logged in'; end if;
  if backup->>'app' is distinct from 'Gym Tracker' or backup->>'version' is distinct from '1' then
    raise exception 'Not a Gym Tracker backup';
  end if;

  -- A restored row gets an id made from the user and its old id. That way a
  -- second restore finds it again, and it cannot clash with another account.
  for ex in select r.*, md5(me::text || r.id::text)::uuid as new_id
    from jsonb_populate_recordset(null::public.exercises, backup->'exercises') r
  loop
    select e.id into found_id from public.exercises e
      where e.user_id = me and (e.id in (ex.id, ex.new_id)
        or (lower(e.name) = lower(ex.name) and e.archived = ex.archived))
      order by (e.id in (ex.id, ex.new_id)) desc limit 1;
    if found_id is null then
      insert into public.exercises (id, name, days, target, archived, sort)
        values (ex.new_id, ex.name, ex.days, ex.target, ex.archived, ex.sort);
      found_id := ex.new_id;
      n_exercises := n_exercises + 1;
    end if;
    ids := ids || jsonb_build_object(ex.id::text, found_id);
  end loop;

  insert into public.gym_sets (id, log_date, exercise_id, set_type, set_number, weight_kg, reps, created_at)
    select md5(me::text || r.id::text)::uuid, r.log_date, (ids->>r.exercise_id::text)::uuid,
      r.set_type, r.set_number, r.weight_kg, r.reps, r.created_at
    from jsonb_populate_recordset(null::public.gym_sets, backup->'gym_sets') r
    where not exists (select 1 from public.gym_sets g where g.id = r.id and g.user_id = me)
      and not exists (select 1 from public.gym_sets g where g.id = md5(me::text || r.id::text)::uuid and g.user_id = me);
  get diagnostics n_sets = row_count;

  insert into public.runs (id, log_date, run_type, distance_km, avg_pace_sec, splits, created_at)
    select md5(me::text || r.id::text)::uuid, r.log_date, r.run_type, r.distance_km, r.avg_pace_sec, r.splits, r.created_at
    from jsonb_populate_recordset(null::public.runs, backup->'runs') r
    where not exists (select 1 from public.runs g where g.user_id = me and g.id in (r.id, md5(me::text || r.id::text)::uuid));
  get diagnostics n_runs = row_count;

  -- A day with training is not also a rest day.
  insert into public.rest_days (log_date)
    select r.log_date from jsonb_populate_recordset(null::public.rest_days, backup->'rest_days') r
    where not exists (select 1 from public.gym_sets g where g.user_id = me and g.log_date = r.log_date)
      and not exists (select 1 from public.runs g where g.user_id = me and g.log_date = r.log_date)
    on conflict do nothing;
  get diagnostics n_rest = row_count;

  insert into public.body_metrics (week_start, weight_kg, height_cm, waist_cm, body_fat_pct, sleep_hours, protein_g, notes)
    select r.week_start, r.weight_kg, r.height_cm, r.waist_cm, r.body_fat_pct, r.sleep_hours, r.protein_g, r.notes
    from jsonb_populate_recordset(null::public.body_metrics, backup->'body_metrics') r
    on conflict do nothing;
  get diagnostics n_checkins = row_count;

  insert into public.goals (id, name, metric, exercise_id, start_value, target_value, target_date, created_at)
    select md5(me::text || r.id::text)::uuid, r.name, r.metric, (ids->>r.exercise_id::text)::uuid,
      r.start_value, r.target_value, r.target_date, r.created_at
    from jsonb_populate_recordset(null::public.goals, backup->'goals') r
    where not exists (select 1 from public.goals g where g.user_id = me
      and (g.id in (r.id, md5(me::text || r.id::text)::uuid) or lower(g.name) = lower(r.name)));
  get diagnostics n_goals = row_count;

  insert into public.rules (id, kind, body, created_at)
    select md5(me::text || r.id::text)::uuid, r.kind, r.body, r.created_at
    from jsonb_populate_recordset(null::public.rules, backup->'rules') r
    where not exists (select 1 from public.rules g where g.user_id = me
      and (g.id in (r.id, md5(me::text || r.id::text)::uuid) or g.body = r.body));
  get diagnostics n_rules = row_count;

  return jsonb_build_object('exercises', n_exercises, 'gym_sets', n_sets, 'runs', n_runs,
    'rest_days', n_rest, 'body_metrics', n_checkins, 'goals', n_goals, 'rules', n_rules);
end $$;
revoke execute on function public.restore_backup(jsonb) from public, anon;
grant execute on function public.restore_backup(jsonb) to authenticated;
