-- Gym Tracker database. Paste into Supabase > SQL Editor and run once,
-- then run functions.sql.
-- Every table has row-level security: a user can only touch rows they own.

create table public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now()
);

create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  days text[] not null default '{}'
    check (days <@ array['Upper A','Lower A','Upper B','Lower B']),
  target text not null default '' check (length(target) <= 120),
  archived boolean not null default false,
  sort int not null default 1000,
  unique (id, user_id)
);
create unique index exercises_name on public.exercises (user_id, lower(name)) where not archived;

create table public.gym_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  log_date date not null,
  exercise_id uuid not null,
  set_type text not null check (set_type in ('warmup','working')),
  set_number int not null check (set_number between 1 and 50),
  weight_kg numeric(6,2) not null check (weight_kg between 0 and 1000),
  reps int not null check (reps between 1 and 1000),
  created_at timestamptz not null default now(),
  -- The pair stops a set from pointing at another user's exercise.
  -- No cascade: an exercise with history is archived, not deleted.
  foreign key (exercise_id, user_id) references public.exercises (id, user_id)
);
create index gym_sets_date on public.gym_sets (user_id, log_date);
create index gym_sets_exercise on public.gym_sets (user_id, exercise_id, log_date);

create table public.runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  log_date date not null,
  run_type text not null check (run_type in ('easy','interval','long')),
  distance_km numeric(6,2) not null check (distance_km > 0 and distance_km <= 500),
  avg_pace_sec int not null check (avg_pace_sec between 60 and 3599),
  splits int[] not null default '{}',
  created_at timestamptz not null default now()
);
create index runs_date on public.runs (user_id, log_date);

create table public.rest_days (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  log_date date not null,
  primary key (user_id, log_date)
);

create table public.body_metrics (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  week_start date not null,
  weight_kg numeric(5,2) check (weight_kg between 20 and 400),
  height_cm numeric(5,2) check (height_cm between 80 and 260),
  waist_cm numeric(5,2) check (waist_cm between 30 and 250),
  body_fat_pct numeric(4,1) check (body_fat_pct between 1 and 75),
  sleep_hours numeric(3,1) check (sleep_hours between 0 and 24),
  protein_g int check (protein_g between 0 and 600),
  notes text not null default '' check (length(notes) <= 1000),
  primary key (user_id, week_start)
);

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  metric text not null check (metric in ('weight','reps','run')),
  exercise_id uuid,
  start_value numeric(7,2) not null check (start_value >= 0),
  target_value numeric(7,2) not null,
  target_date date,
  created_at timestamptz not null default clock_timestamp(),
  check (target_value > start_value),
  check ((metric = 'run') = (exercise_id is null)),
  foreign key (exercise_id, user_id) references public.exercises (id, user_id)
);

create table public.rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('rule','caution')),
  body text not null check (length(trim(body)) between 1 and 500),
  created_at timestamptz not null default clock_timestamp()
);

-- Row-level security and API access, the same for every table.
do $$
declare t text;
begin
  foreach t in array array['user_settings','exercises','gym_sets','runs','rest_days','body_metrics','goals','rules']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
