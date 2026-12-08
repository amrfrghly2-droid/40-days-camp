alter table if exists public.study_sessions
  add column if not exists is_break boolean not null default false,
  add column if not exists approved_by_doctor boolean not null default false,
  add column if not exists approved_minutes integer,
  add column if not exists approved_at timestamptz;

alter table if exists public.tasks
  add column if not exists approved_hours numeric(6,2) not null default 0,
  add column if not exists approved_by_doctor boolean not null default false;

alter table if exists public.profiles
  add column if not exists challenge_100_start_day date,
  add column if not exists challenge_100_target_hours integer not null default 100,
  add column if not exists earned_badges text[] not null default '{}';

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_role text not null check (actor_role in ('doctor', 'student', 'system')),
  actor_name text not null,
  action_type text not null,
  target_id text not null,
  details text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created_at
  on public.audit_logs (created_at desc);

alter table public.audit_logs enable row level security;

drop policy if exists "audit_logs_select_authenticated" on public.audit_logs;
create policy "audit_logs_select_authenticated"
  on public.audit_logs
  for select
  to authenticated
  using (true);

drop policy if exists "audit_logs_insert_authenticated" on public.audit_logs;
create policy "audit_logs_insert_authenticated"
  on public.audit_logs
  for insert
  to authenticated
  with check (true);
