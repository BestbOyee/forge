-- FORGE — Supabase / PostgreSQL schema for registered accounts.
--
-- Apply the migration instead of running this file by hand:
--   supabase/migrations/20261229000000_account_projects.sql
--
-- The migration is idempotent and upgrades an earlier table created from this
-- file. The complete EngineeringProject record is stored in `data` (jsonb),
-- every row is owned by auth.users.id, and row level security restricts access
-- to the row owner.
--
-- Guest mode does not use Supabase. Guest projects stay in browser localStorage.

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
  data jsonb not null default '{}'::jsonb,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists projects_user_updated_idx
  on public.projects (user_id, updated_at desc);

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

revoke all on table public.projects from anon;
grant select, insert, update, delete on table public.projects to authenticated;
