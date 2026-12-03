-- HybridTrack schema
-- Every table is owned by a user (user_id = auth.uid()) and protected by row level security.
-- Composite foreign keys (id, user_id) stop a user from linking rows to another user's data.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Preferences
-- ---------------------------------------------------------------------------
create table public.user_preferences (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  weight_unit text not null default 'kg' check (weight_unit in ('kg', 'lb')),
  distance_unit text not null default 'km' check (distance_unit in ('km', 'mi')),
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  default_rest_seconds integer not null default 120 check (default_rest_seconds between 0 and 3600),
  weekly_template jsonb not null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Programs
-- ---------------------------------------------------------------------------
create table public.programs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  kind text not null default 'strength' check (kind in ('strength', 'running', 'hybrid')),
  status text not null default 'draft' check (status in ('draft', 'active', 'paused', 'archived', 'completed')),
  duration_weeks integer check (duration_weeks between 1 and 104),
  start_date date,
  gym_days smallint[] not null default '{}',
  weeks jsonb not null default '[]',
  progression_notes text check (char_length(progression_notes) <= 5000),
  notes text check (char_length(notes) <= 5000),
  source_pdf_path text,
  source_file_name text,
  extraction_warnings jsonb not null default '[]',
  created_at timestamptz not null default now(),
  paused_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index programs_user_idx on public.programs (user_id, status);

create table public.program_workouts (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null,
  user_id uuid not null default auth.uid(),
  week_number integer not null check (week_number between 1 and 104),
  day_order integer not null check (day_order >= 1),
  name text not null check (char_length(name) between 1 and 120),
  notes text check (char_length(notes) <= 2000),
  -- Array of exercise prescriptions: {id,name,sets,reps,rpe,rir,rest,restSeconds,notes,flags}
  exercises jsonb not null default '[]',
  flags jsonb not null default '[]',
  unique (id, user_id),
  foreign key (program_id, user_id) references public.programs (id, user_id) on delete cascade
);
create index program_workouts_program_idx on public.program_workouts (program_id, week_number, day_order);

-- ---------------------------------------------------------------------------
-- Workout sessions and sets
-- ---------------------------------------------------------------------------
create table public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  schedule_entry_id uuid,
  program_id uuid,
  workout_id uuid,
  title text not null check (char_length(title) between 1 and 160),
  week_number integer,
  status text not null default 'active' check (status in ('active', 'completed', 'abandoned')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  notes text check (char_length(notes) <= 5000),
  unit text not null default 'kg' check (unit in ('kg', 'lb')),
  -- Exercise metadata for the session: [{id,name,order,prescription,notes}]
  exercises jsonb not null default '[]',
  unique (id, user_id)
);
create index workout_sessions_user_idx on public.workout_sessions (user_id, status, started_at desc);

create table public.set_logs (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  user_id uuid not null default auth.uid(),
  exercise_id text not null,
  exercise_name text not null check (char_length(exercise_name) between 1 and 120),
  exercise_order integer not null,
  set_number integer not null check (set_number >= 1),
  target_reps text,
  weight numeric(7, 2) check (weight >= 0 and weight < 10000),
  reps integer check (reps >= 0 and reps < 1000),
  rpe numeric(3, 1) check (rpe between 0 and 10),
  rir numeric(3, 1) check (rir between 0 and 20),
  completed boolean not null default false,
  completed_at timestamptz,
  notes text check (char_length(notes) <= 1000),
  foreign key (session_id, user_id) references public.workout_sessions (id, user_id) on delete cascade
);
create index set_logs_session_idx on public.set_logs (session_id, exercise_order, set_number);
create index set_logs_exercise_idx on public.set_logs (user_id, lower(exercise_name));

-- ---------------------------------------------------------------------------
-- Calendar
-- ---------------------------------------------------------------------------
create table public.schedule_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  program_id uuid,
  workout_id uuid,
  sequence integer,
  date date not null,
  original_date date,
  kind text not null check (kind in ('strength', 'run', 'pilates', 'mobility', 'rest')),
  title text not null check (char_length(title) between 1 and 160),
  optional boolean not null default false,
  status text not null default 'scheduled' check (status in ('scheduled', 'completed', 'skipped')),
  session_id uuid,
  notes text check (char_length(notes) <= 2000),
  unique (id, user_id),
  foreign key (program_id, user_id) references public.programs (id, user_id) on delete cascade,
  foreign key (workout_id, user_id) references public.program_workouts (id, user_id) on delete cascade,
  foreign key (session_id, user_id) references public.workout_sessions (id, user_id) on delete set null (session_id)
);
create index schedule_entries_user_date_idx on public.schedule_entries (user_id, date);

alter table public.workout_sessions
  add foreign key (schedule_entry_id, user_id) references public.schedule_entries (id, user_id) on delete set null (schedule_entry_id),
  add foreign key (program_id, user_id) references public.programs (id, user_id) on delete set null (program_id),
  add foreign key (workout_id, user_id) references public.program_workouts (id, user_id) on delete set null (workout_id);

-- ---------------------------------------------------------------------------
-- Manual logs
-- ---------------------------------------------------------------------------
create table public.cardio_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  kind text not null check (kind in ('run', 'pilates', 'mobility')),
  distance numeric(7, 2) check (distance >= 0 and distance < 1000),
  distance_unit text not null default 'km' check (distance_unit in ('km', 'mi')),
  duration_minutes numeric(6, 1) check (duration_minutes >= 0 and duration_minutes < 2000),
  notes text check (char_length(notes) <= 2000),
  schedule_entry_id uuid
);
create index cardio_logs_user_date_idx on public.cardio_logs (user_id, date);

create table public.body_weight_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  weight numeric(6, 2) not null check (weight > 0 and weight < 1000),
  unit text not null default 'kg' check (unit in ('kg', 'lb'))
);
create index body_weight_logs_user_date_idx on public.body_weight_logs (user_id, date);

-- ---------------------------------------------------------------------------
-- Row level security: each user sees and changes only their own rows
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'user_preferences', 'programs', 'program_workouts', 'workout_sessions',
    'set_logs', 'schedule_entries', 'cardio_logs', 'body_weight_logs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "own rows" on public.%I for all to authenticated
         using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Private PDF storage: files live under <user id>/<file>
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('program-pdfs', 'program-pdfs', false, 20971520, array['application/pdf'])
on conflict (id) do nothing;

create policy "read own pdfs" on storage.objects for select to authenticated
  using (bucket_id = 'program-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "upload own pdfs" on storage.objects for insert to authenticated
  with check (bucket_id = 'program-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "delete own pdfs" on storage.objects for delete to authenticated
  using (bucket_id = 'program-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
