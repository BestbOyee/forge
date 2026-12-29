-- FORGE Phase 13: registered accounts and cloud project persistence.
--
-- Run this migration in the Supabase SQL editor or with the Supabase CLI:
--   supabase db push
--
-- The full EngineeringProject record is stored in `data` (jsonb). Core columns
-- stay filled for indexing and querying. RLS restricts every row to its owner.
-- This migration is idempotent and upgrades the earlier planned schema if it
-- was already applied.

create table if not exists public.projects (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,

  title text not null default '',
  description text not null default '',
  discipline text not null default 'robotics-electronics'
    check (discipline in ('robotics-electronics', 'aerospace', 'mechanical', 'environmental')),
  original_idea text not null default '',
  objective text not null default '',
  experience_level text not null default 'beginner'
    check (experience_level in ('beginner', 'intermediate', 'advanced')),
  budget numeric(12, 2) check (budget is null or budget >= 0),
  available_tools jsonb not null default '[]'::jsonb,
  available_materials jsonb not null default '[]'::jsonb,
  available_time jsonb not null default '{}'::jsonb,
  desired_outcome text not null default '',
  complexity text not null default 'low'
    check (complexity in ('low', 'moderate', 'high', 'very-high')),
  status text not null default 'interpreted'
    check (status in ('interpreted', 'blueprint-ready', 'in-progress', 'completed')),

  interpretation jsonb,
  blueprint jsonb,
  feasibility jsonb,
  assistant_history jsonb not null default '[]'::jsonb,

  -- Complete EngineeringProject snapshot: engineering analysis, build plan,
  -- roadmap progress, build tasks, measurements, tests, experiments, issues,
  -- proposals, history, and all future project fields.
  data jsonb not null default '{}'::jsonb,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Upgrade an earlier table created from supabase/schema.sql.
alter table public.projects add column if not exists data jsonb not null default '{}'::jsonb;
alter table public.projects add column if not exists created_at timestamptz not null default now();
alter table public.projects add column if not exists updated_at timestamptz not null default now();

-- Every user owns their own project id space. Replace a single-column id
-- primary key from the old planned schema with a per-user composite key.
do $$
declare
  pk_name text;
  pk_cols text[];
begin
  select c.conname, array_agg(a.attname order by k.ord)
    into pk_name, pk_cols
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  join unnest(c.conkey) with ordinality as k(attnum, ord) on true
  join pg_attribute a on a.attrelid = t.oid and a.attnum = k.attnum
  where n.nspname = 'public' and t.relname = 'projects' and c.contype = 'p'
  group by c.conname;

  if pk_name is null then
    alter table public.projects add constraint projects_pkey primary key (user_id, id);
  elsif not ('user_id' = any(pk_cols) and 'id' = any(pk_cols)) then
    execute format('alter table public.projects drop constraint %I', pk_name);
    alter table public.projects add constraint projects_pkey primary key (user_id, id);
  end if;
end $$;

create index if not exists projects_user_updated_idx
  on public.projects (user_id, updated_at desc);

-- Keep updated_at current on every update.
create or replace function public.set_project_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists projects_set_updated_at on public.projects;
create trigger projects_set_updated_at
  before update on public.projects
  for each row
  execute function public.set_project_updated_at();

-- Row Level Security: authenticated users can only read and change their own rows.
alter table public.projects enable row level security;

drop policy if exists "projects_select_own" on public.projects;
create policy "projects_select_own"
  on public.projects for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "projects_insert_own" on public.projects;
create policy "projects_insert_own"
  on public.projects for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "projects_update_own" on public.projects;
create policy "projects_update_own"
  on public.projects for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "projects_delete_own" on public.projects;
create policy "projects_delete_own"
  on public.projects for delete
  to authenticated
  using (auth.uid() = user_id);

-- Anonymous visitors (guests) have no table privileges. The server uses the
-- signed-in user's session and the anon key only; no service-role key is used.
revoke all on table public.projects from anon;
grant select, insert, update, delete on table public.projects to authenticated;
