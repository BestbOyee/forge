-- FORGE — planned Supabase / PostgreSQL schema.
--
-- NOT used in Phase 1. Phase 1 persists projects in browser localStorage behind the
-- ProjectRepository interface (lib/storage/project-repository.ts). Apply this file only
-- when a Supabase adapter replaces LocalStorageProjectRepository.
--
-- Access model: each signed-in user owns only their own project rows (row level security
-- below). The application server (or an authenticated client) reads and writes rows keyed
-- by auth.users.id.

create table if not exists public.projects (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,

  -- Core project fields (mirrors EngineeringProject in types/project.ts)
  title text not null,
  description text not null default '',
  discipline text not null
    check (discipline in ('robotics-electronics', 'aerospace', 'mechanical', 'environmental')),
  original_idea text not null,
  objective text not null default '',
  experience_level text not null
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

  -- Structured snapshots. These match IdeaInterpretation, EngineeringBlueprint,
  -- FeasibilityReport, and AssistantMessage[] from types/ai.ts and types/engineering.ts.
  interpretation jsonb,
  blueprint jsonb,
  feasibility jsonb,
  assistant_history jsonb not null default '[]'::jsonb,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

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

-- Row level security: users can only read and change their own projects.
alter table public.projects enable row level security;

drop policy if exists "projects_select_own" on public.projects;
create policy "projects_select_own"
  on public.projects for select
  using (auth.uid() = user_id);

drop policy if exists "projects_insert_own" on public.projects;
create policy "projects_insert_own"
  on public.projects for insert
  with check (auth.uid() = user_id);

drop policy if exists "projects_update_own" on public.projects;
create policy "projects_update_own"
  on public.projects for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "projects_delete_own" on public.projects;
create policy "projects_delete_own"
  on public.projects for delete
  using (auth.uid() = user_id);
