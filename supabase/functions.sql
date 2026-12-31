-- Functions and the workout plan. Run in Supabase > SQL Editor after schema.sql,
-- and again whenever this file changes. Safe to run again: it never touches
-- logged sets, runs or check-ins, and only fills in plans that are empty.

-- Per training day: {"Upper A": {"order": 2, "warmup": "10, 5", "sets": 3, "reps": "6-10", "note": ""}}
-- "warmup" lists the reps of each warm-up set. The app shows Upper A as "Upper 1", and so on.
alter table public.exercises add column if not exists plan jsonb not null default '{}'
  check (jsonb_typeof(plan) = 'object' and length(plan::text) <= 4000);

create or replace function public.starter_plan()
returns table (name text, day text, ord int, warmup text, sets int, reps text, note text)
language sql immutable set search_path = '' as $$
  values
    ('Push-ups', 'Upper A', 1, '10, 10', 0, '', 'Easy, well short of failure.'),
    ('Incline DB press', 'Upper A', 2, '10, 5', 3, '6-10', 'Warm up at 50%, then 75%. Add weight when all sets hit 10.'),
    ('Pull-ups', 'Upper A', 3, '8, 3', 0, '', 'Warm-up only: 8 scapular pulls, then 3 easy with a band.'),
    ('Pull-up negatives', 'Upper A', 4, '', 3, '3-4', 'Jump up, lower for 5 seconds.'),
    ('Seated cable row', 'Upper A', 5, '8', 3, '8-10', 'Warm up at 60%.'),
    ('Cable lateral raise', 'Upper A', 6, '12', 3, '10-15', 'Warm up at 50%.'),
    ('Pec deck fly', 'Upper A', 7, '', 2, '10-15', ''),
    ('Reverse pec deck', 'Upper A', 8, '', 2, '12-15', ''),
    ('Preacher curl', 'Upper A', 9, '10', 3, '8-12', 'Warm up at 50%.'),
    ('Single arm pushdown', 'Upper A', 10, '', 3, '10-12', ''),
    ('Deadlift', 'Lower A', 1, '5, 3, 1', 3, '4-5', 'Warm up at 50%, 70%, then 85%. Add 5 kg a week only if pain-free.'),
    ('Bulgarian split squat', 'Lower A', 2, '8', 3, '8-10', 'Reps are for each leg. Warm up with bodyweight.'),
    ('Leg extension', 'Lower A', 3, '10', 2, '10-15', 'Warm up at 50%.'),
    ('Hamstring curl', 'Lower A', 4, '8', 3, '8-12', 'Warm up at 60%.'),
    ('Calf raise', 'Lower A', 5, '', 3, '10-15', ''),
    ('Cable crunch', 'Lower A', 6, '', 3, '10-15', ''),
    ('Adductors', 'Lower A', 7, '', 2, '10-15', ''),
    ('Push-ups', 'Lower A', 8, '', 3, '12', 'Add 1 to 2 reps when easy.'),
    ('Push-ups', 'Upper B', 1, '10, 10', 1, 'max', 'Warm-ups first. Do the max set at the end of the session.'),
    ('Pull-ups', 'Upper B', 2, '8, 3', 0, '', 'Warm-up only: 8 scapular pulls, then 3 easy with a band.'),
    ('Band-assisted pull-ups', 'Upper B', 3, '', 3, '6-10', 'Use a lighter band once all sets hit 10.'),
    ('Barbell bench press', 'Upper B', 4, '10, 8, 3', 3, '4-6', 'Warm up with the empty bar, 50%, then 75%. Add 2.5 kg when all 3 sets hit 6.'),
    ('Shoulder press', 'Upper B', 5, '8', 2, '6-10', 'Warm up at 60%.'),
    ('Chest supported DB row', 'Upper B', 6, '8', 3, '8-12', 'Warm up at 60%.'),
    ('Low to high cable fly', 'Upper B', 7, '', 2, '10-15', 'Or pec deck.'),
    ('Cable lateral raise', 'Upper B', 8, '', 3, '10-15', ''),
    ('Reverse pec deck', 'Upper B', 9, '', 2, '12-15', ''),
    ('Hammer curl', 'Upper B', 10, '', 2, '8-12', ''),
    ('Single arm overhead extension', 'Upper B', 11, '', 2, '10-12', ''),
    ('Barbell squat', 'Lower B', 1, '10, 8, 4, 2', 3, '4-6', 'Warm up with the empty bar, 50%, 70%, then 85%. Add 2.5 to 5 kg when all sets hit 6.'),
    ('Romanian deadlift', 'Lower B', 2, '8, 4', 3, '6-8', 'Warm up at 50%, then 75%.'),
    ('Leg press', 'Lower B', 3, '8', 2, '8-10', 'Warm up at 60%.'),
    ('Hamstring curl', 'Lower B', 4, '', 2, '8-12', ''),
    ('Calf raise', 'Lower B', 5, '', 3, '10-15', ''),
    ('Knee raise', 'Lower B', 6, '', 3, '8-15', ''),
    ('Oblique crunch', 'Lower B', 7, '', 2, '10-15', ''),
    ('Abductors', 'Lower B', 8, '', 2, '10-15', ''),
    ('Deadlift', 'Lower B', 9, '5, 3, 1', 2, '4-5', 'Only if you skipped it on Lower 1. Do it after squats, go lighter, and skip Romanian deadlifts.')
$$;

-- Gives a new user the starter exercises and rules, once. Runs with the
-- caller's own permissions, so row-level security still applies.
create or replace function public.ensure_starter_data() returns void
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.user_settings default values on conflict do nothing;
  if not found then return; end if;

  insert into public.exercises (sort, name, days, plan)
    select min(d.n * 100 + p.ord), p.name, array_agg(p.day order by d.n),
      jsonb_object_agg(p.day, jsonb_build_object('order', p.ord, 'warmup', p.warmup, 'sets', p.sets, 'reps', p.reps, 'note', p.note))
    from public.starter_plan() p
    join unnest(array['Upper A','Lower A','Upper B','Lower B']) with ordinality d(day, n) on d.day = p.day
    group by p.name;

  insert into public.rules (kind, body) values
    ('rule', 'Finish working sets with 1 to 2 clean reps left.'),
    ('rule', 'Rest 2 to 4 minutes on main lifts, 60 to 90 seconds on others.'),
    ('rule', 'Add weight when all sets reach the top of the rep range.'),
    ('rule', 'Deload every 7th or 8th week.'),
    ('rule', 'Grow the long run by 1 to 2 km a week, with a shorter week every 4th.'),
    ('rule', 'Squat and bench warm-up: empty bar, then about 50% and 70-75% of working weight. Add 85% for squat.'),
    ('rule', 'Deadlift warm-up: 50%, 70%, 85% of working weight.'),
    ('rule', 'Other lifts: one or two lighter warm-up sets.'),
    ('rule', 'Sleep 7 to 9 hours. No crash diets.'),
    ('caution', 'If a lift causes pain, stop it and see a physio or doctor.');
end $$;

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
      insert into public.exercises (id, name, days, target, archived, sort, plan)
        values (ex.new_id, ex.name, ex.days, ex.target, ex.archived, ex.sort, coalesce(ex.plan, '{}'));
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

revoke execute on function public.ensure_starter_data(), public.starter_plan() from public, anon;
grant execute on function public.ensure_starter_data(), public.starter_plan() to authenticated;

-- Existing accounts: add the upper-day warm-ups, unless the days were changed by hand,
-- then fill in the plan for each exercise that has none.
update public.exercises set days = '{Upper A,Lower A,Upper B}'
  where name = 'Push-ups' and plan = '{}' and days = '{Lower A,Upper B}';
update public.exercises set days = '{Upper A,Upper B}'
  where name = 'Pull-ups' and plan = '{}' and days = '{}';
update public.exercises e set plan = s.plan
  from (select x.id, jsonb_object_agg(p.day, jsonb_build_object('order', p.ord, 'warmup', p.warmup, 'sets', p.sets, 'reps', p.reps, 'note', p.note)) as plan
        from public.exercises x join public.starter_plan() p on lower(p.name) = lower(x.name) and p.day = any (x.days)
        where x.plan = '{}' group by x.id) s
  where e.id = s.id;
