-- منصة تيم متابعة دكتور عمر جمال | ترقية إضافية آمنة وقابلة لإعادة التشغيل
-- شغّلي الملف كاملًا مرة واحدة من Supabase > SQL Editor بعد أخذ Backup.
-- لا يحذف أي جدول أو سجل قديم، ولا يعيد إنشاء قاعدة البيانات.

create extension if not exists pgcrypto;

-- تجهيز أعمدة تستخدمها النسخة الحالية من التطبيق وقد لا تكون موجودة في المخطط القديم.
do $$
declare v_had_hours_approval boolean;
begin
  select exists (select 1 from information_schema.columns where table_schema='public' and table_name='tasks' and column_name='hours_approved') into v_had_hours_approval;
  alter table if exists public.tasks
    add column if not exists student_id uuid references public.profiles(id) on delete cascade,
    add column if not exists completed boolean not null default false,
    add column if not exists time_spent integer not null default 0,
    add column if not exists task_bucket text,
    add column if not exists due_date date,
    add column if not exists scheduled_day date,
    add column if not exists approved_minutes integer,
    add column if not exists hours_approved boolean not null default false,
    add column if not exists doctor_hours_note text,
    add column if not exists proof_image_url text,
    add column if not exists proof_submitted_at timestamptz,
    add column if not exists proof_status text;

  if not v_had_hours_approval then
    update public.tasks t set hours_approved=true, approved_minutes=coalesce(t.approved_minutes,t.time_spent)
    where coalesce(t.time_spent,0)>0 and (
      t.completed=true or exists (select 1 from public.task_submissions ts where ts.task_id=t.id and ts.status='approved')
    );
  end if;
end $$;

alter table if exists public.task_submissions
  add column if not exists proof_image_url text,
  add column if not exists proof_submitted_at timestamptz;

alter table if exists public.student_private_notes
  add column if not exists camp_id uuid references public.camps(id) on delete cascade,
  add column if not exists note_title text,
  add column if not exists note_body text,
  add column if not exists doctor_id uuid references public.profiles(id) on delete set null;

do $$
begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='student_private_notes' and column_name='note') then
    alter table public.student_private_notes alter column note drop not null;
  end if;
end $$;

alter table if exists public.camp_memberships
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references public.profiles(id) on delete set null,
  add column if not exists application_note text;

do $$
begin
  if to_regclass('public.camp_memberships') is not null then
    alter table public.camp_memberships drop constraint if exists camp_memberships_status_check;
    alter table public.camp_memberships add constraint camp_memberships_status_check
      check (status in ('pending','invited','active','paused','completed','removed','rejected')) not valid;
  end if;
end $$;

create table if not exists public.weekly_schedule_requests (
  id uuid primary key default gen_random_uuid(), camp_id uuid references public.camps(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade, subjects text not null,
  available_hours text not null, backlogs text, schedule_notes text, status text not null default 'pending',
  generated_plan text, created_at timestamptz not null default now()
);

create table if not exists public.discussions (
  id uuid primary key default gen_random_uuid(), camp_id uuid not null references public.camps(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade, title text not null, body text,
  created_at timestamptz not null default now()
);

-- جدول العبادات: يشمل قيام الليل والضحى مع الحفاظ على النقاط التراكمية وعدم حذفها عند زر التحديث
create table if not exists public.ibadah_logs (
  id uuid primary key default gen_random_uuid(),
  camp_id uuid references public.camps(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  study_day date not null,
  fajr boolean not null default false,
  dhuhr boolean not null default false,
  asr boolean not null default false,
  maghrib boolean not null default false,
  isha boolean not null default false,
  qiyam_layl boolean not null default false,
  duha boolean not null default false,
  azkar_sabah boolean not null default false,
  azkar_masaa boolean not null default false,
  quran boolean not null default false,
  cumulative_points integer not null default 0,
  updated_at timestamptz not null default now(),
  unique(student_id, study_day)
);

-- لوحة "خلصت مهامك النهاردة؟" العلوية لإرسال الحالة للدكتور باسم الطالب
create table if not exists public.daily_task_checkins (
  id uuid primary key default gen_random_uuid(),
  camp_id uuid not null references public.camps(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  study_day date not null default ((now() at time zone 'Africa/Cairo' - interval '5 hours')::date),
  completion_status text not null check (completion_status in ('all_done','partial_done','not_started')),
  doctor_points_awarded integer,
  doctor_note text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  submitted_at timestamptz not null default now(),
  unique(camp_id, student_id, study_day)
);

-- إعدادات تحدي الـ 100 ساعة (متوافق مع عمود id سواء كان uuid أو integer)
create table if not exists public.challenge_100h_settings (
  id uuid primary key default gen_random_uuid(),
  start_study_day date not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.bonus_points (
  id uuid primary key default gen_random_uuid(), camp_id uuid references public.camps(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade, points integer not null,
  reason text, created_by uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now()
);

alter table public.weekly_schedule_requests
  add column if not exists camp_id uuid references public.camps(id) on delete cascade,
  add column if not exists student_id uuid references public.profiles(id) on delete cascade,
  add column if not exists subjects text default '',
  add column if not exists available_hours text default '',
  add column if not exists backlogs text,
  add column if not exists schedule_notes text,
  add column if not exists status text default 'pending',
  add column if not exists generated_plan text,
  add column if not exists created_at timestamptz default now();

alter table public.discussions
  add column if not exists camp_id uuid references public.camps(id) on delete cascade,
  add column if not exists student_id uuid references public.profiles(id) on delete cascade,
  add column if not exists title text default 'مناقشة',
  add column if not exists body text,
  add column if not exists created_at timestamptz default now();

alter table public.ibadah_logs
  add column if not exists camp_id uuid references public.camps(id) on delete cascade,
  add column if not exists student_id uuid references public.profiles(id) on delete cascade,
  add column if not exists study_day date,
  add column if not exists fajr boolean not null default false,
  add column if not exists dhuhr boolean not null default false,
  add column if not exists asr boolean not null default false,
  add column if not exists maghrib boolean not null default false,
  add column if not exists isha boolean not null default false,
  add column if not exists qiyam_layl boolean not null default false,
  add column if not exists duha boolean not null default false,
  add column if not exists azkar_sabah boolean not null default false,
  add column if not exists azkar_masaa boolean not null default false,
  add column if not exists quran boolean not null default false,
  add column if not exists cumulative_points integer not null default 0,
  add column if not exists updated_at timestamptz default now();

alter table public.challenge_100h_settings
  add column if not exists start_study_day date,
  add column if not exists updated_at timestamptz default now();

do $$
begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='challenge_100h_settings' and column_name='challenge_start_day') then
    execute 'update public.challenge_100h_settings set start_study_day = challenge_start_day where start_study_day is null';
  end if;
end $$;

update public.challenge_100h_settings set start_study_day = date '2026-12-05' where start_study_day is null;

-- إدراج السجل الافتراضي لتحدي الـ 100 ساعة بما يتوافق مع نوع عمود id الموجود في الجدول
do $$
declare
  v_id_type text;
begin
  select data_type into v_id_type
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'challenge_100h_settings'
    and column_name = 'id';

  if not exists (select 1 from public.challenge_100h_settings) then
    if v_id_type = 'uuid' then
      insert into public.challenge_100h_settings (id, start_study_day)
      values ('00000000-0000-0000-0000-000000000001'::uuid, date '2026-12-05');
    elsif v_id_type in ('integer', 'bigint', 'smallint') then
      execute 'insert into public.challenge_100h_settings (id, start_study_day) values (1, date ''2026-12-05'')';
    end if;
  end if;
end $$;

create table if not exists public.study_confessions (
  id uuid primary key default gen_random_uuid(),
  camp_id uuid not null references public.camps(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  display_name text not null default 'طالب في كرسي الاعتراف',
  body text not null,
  is_anonymous boolean not null default true,
  is_public boolean not null default true,
  study_day date not null default ((now() at time zone 'Africa/Cairo' - interval '5 hours')::date),
  created_at timestamptz not null default now()
);

alter table public.bonus_points
  add column if not exists camp_id uuid references public.camps(id) on delete cascade,
  add column if not exists student_id uuid references public.profiles(id) on delete cascade,
  add column if not exists points integer default 0,
  add column if not exists reason text,
  add column if not exists created_by uuid references public.profiles(id) on delete set null,
  add column if not exists created_at timestamptz default now();

alter table public.study_confessions
  add column if not exists camp_id uuid references public.camps(id) on delete cascade,
  add column if not exists student_id uuid references public.profiles(id) on delete cascade,
  add column if not exists display_name text default 'طالب في كرسي الاعتراف',
  add column if not exists body text default '',
  add column if not exists is_anonymous boolean not null default true,
  add column if not exists is_public boolean not null default true,
  add column if not exists study_day date,
  add column if not exists created_at timestamptz default now();

create index if not exists weekly_requests_student_idx on public.weekly_schedule_requests(student_id, created_at desc);
create index if not exists discussions_camp_idx on public.discussions(camp_id, created_at desc);
create index if not exists ibadah_logs_student_day_idx on public.ibadah_logs(student_id, study_day desc);
create index if not exists daily_checkins_camp_day_idx on public.daily_task_checkins(camp_id, study_day desc);
create index if not exists tasks_student_day_idx on public.tasks(student_id, due_date);

-- توسيع بيانات جلسات المذاكرة بدون المساس بالسجلات القديمة.
do $$
declare v_had_approval_status boolean; v_had_status boolean;
begin
  select exists (select 1 from information_schema.columns where table_schema='public' and table_name='study_sessions' and column_name='approval_status') into v_had_approval_status;
  select exists (select 1 from information_schema.columns where table_schema='public' and table_name='study_sessions' and column_name='status') into v_had_status;
  alter table if exists public.study_sessions
    add column if not exists status text,
    add column if not exists approval_status text not null default 'pending',
    add column if not exists approved_minutes integer,
    add column if not exists reviewed_at timestamptz,
    add column if not exists reviewed_by uuid references public.profiles(id) on delete set null,
    add column if not exists last_ping_at timestamptz,
    add column if not exists study_day date,
    add column if not exists idempotency_key text,
    add column if not exists task_id uuid references public.tasks(id) on delete set null;
  if not v_had_status then
    update public.study_sessions set status = case when ended_at is null then 'active' else 'completed' end;
    alter table public.study_sessions alter column status set default 'completed';
    alter table public.study_sessions alter column status set not null;
  end if;
  if not v_had_approval_status then
    update public.study_sessions set approval_status='approved', approved_minutes=coalesce(approved_minutes,focus_minutes)
    where ended_at is not null and coalesce(focus_minutes,0)>0;
  end if;
end $$;

do $$
begin
  if to_regclass('public.student_reports') is not null then
    alter table public.student_reports drop constraint if exists student_reports_report_type_check;
    alter table public.student_reports add constraint student_reports_report_type_check
      check (report_type in ('daily','weekly','final','custom','daily_report','weekly_schedule','achievement_report')) not valid;
  end if;
end $$;

create table if not exists public.student_daily_reports (
  id uuid primary key default gen_random_uuid(),
  camp_id uuid not null references public.camps(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  study_day date not null,
  tasks_done jsonb not null default '[]'::jsonb,
  tasks_pending jsonb not null default '[]'::jsonb,
  focus_minutes integer not null default 0 check (focus_minutes >= 0),
  subjects_summary text,
  student_notes text,
  blockers text,
  screen_time_path text,
  status text not null default 'submitted' check (status in ('submitted','reviewed','needs_followup')),
  doctor_feedback text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (camp_id, student_id, study_day)
);

create table if not exists public.platform_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_role text not null default 'system',
  action_key text not null,
  target_table text not null,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.study_session_events (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references public.study_sessions(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  event_type text not null check (event_type in ('started','paused','resumed','finished','approved','rejected','auto_closed','flagged')),
  event_details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  camp_id uuid references public.camps(id) on delete set null,
  student_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  category text not null default 'technical',
  status text not null default 'open' check (status in ('open','in_progress','answered','closed')),
  doctor_reply text,
  assigned_to uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.support_tickets
  add column if not exists camp_id uuid references public.camps(id) on delete set null,
  add column if not exists student_id uuid references public.profiles(id) on delete cascade,
  add column if not exists title text default 'طلب مساعدة',
  add column if not exists body text default '',
  add column if not exists category text default 'technical',
  add column if not exists status text default 'open',
  add column if not exists doctor_reply text,
  add column if not exists assigned_to uuid references public.profiles(id) on delete set null,
  add column if not exists created_at timestamptz default now(),
  add column if not exists updated_at timestamptz default now();

do $$
begin
  alter table public.support_tickets drop constraint if exists support_tickets_status_check;
  alter table public.support_tickets add constraint support_tickets_status_check
    check (status in ('open','in_progress','answered','closed')) not valid;
end $$;

create index if not exists daily_reports_camp_day_idx on public.student_daily_reports(camp_id, study_day desc, status);
create index if not exists daily_reports_student_idx on public.student_daily_reports(student_id, submitted_at desc);
create index if not exists audit_logs_created_idx on public.platform_audit_logs(created_at desc);
create index if not exists session_events_student_idx on public.study_session_events(student_id, created_at desc);
create index if not exists confessions_camp_idx on public.study_confessions(camp_id, created_at desc);
create index if not exists support_tickets_status_idx on public.support_tickets(status, created_at desc);

-- سياسات الصلاحيات للجداول الجديدة
alter table public.student_daily_reports enable row level security;
alter table public.platform_audit_logs enable row level security;
alter table public.study_session_events enable row level security;
alter table public.study_confessions enable row level security;
alter table public.support_tickets enable row level security;
alter table public.daily_task_checkins enable row level security;

drop policy if exists daily_checkins_select_self_or_doctor on public.daily_task_checkins;
create policy daily_checkins_select_self_or_doctor on public.daily_task_checkins for select to authenticated
using (student_id = auth.uid() or public.is_doctor());
drop policy if exists daily_checkins_student_upsert on public.daily_task_checkins;
create policy daily_checkins_student_upsert on public.daily_task_checkins for insert to authenticated
with check (student_id = auth.uid() and public.is_camp_member(camp_id, auth.uid()));
drop policy if exists daily_checkins_student_update_own on public.daily_task_checkins;
create policy daily_checkins_student_update_own on public.daily_task_checkins for update to authenticated
using (student_id = auth.uid()) with check (student_id = auth.uid());
drop policy if exists daily_checkins_doctor_update on public.daily_task_checkins;
create policy daily_checkins_doctor_update on public.daily_task_checkins for update to authenticated
using (public.is_doctor()) with check (public.is_doctor());

drop policy if exists daily_reports_select_self_or_doctor on public.student_daily_reports;
create policy daily_reports_select_self_or_doctor on public.student_daily_reports for select to authenticated
using (student_id = auth.uid() or public.is_doctor());
drop policy if exists daily_reports_student_insert on public.student_daily_reports;
create policy daily_reports_student_insert on public.student_daily_reports for insert to authenticated
with check (student_id = auth.uid() and public.is_camp_member(camp_id));
drop policy if exists daily_reports_student_update_pending on public.student_daily_reports;
create policy daily_reports_student_update_pending on public.student_daily_reports for update to authenticated
using (student_id = auth.uid() and status in ('submitted','needs_followup'))
with check (student_id = auth.uid() and status = 'submitted');
drop policy if exists daily_reports_doctor_update on public.student_daily_reports;
create policy daily_reports_doctor_update on public.student_daily_reports for update to authenticated
using (public.is_doctor()) with check (public.is_doctor());

drop policy if exists audit_logs_doctor_read on public.platform_audit_logs;
create policy audit_logs_doctor_read on public.platform_audit_logs for select to authenticated using (public.is_doctor());

drop policy if exists session_events_self_or_doctor_read on public.study_session_events;
create policy session_events_self_or_doctor_read on public.study_session_events for select to authenticated
using (student_id = auth.uid() or public.is_doctor());

drop policy if exists confessions_read_camp on public.study_confessions;
create policy confessions_read_camp on public.study_confessions for select to authenticated
using (public.is_doctor() or (is_public and public.is_camp_member(camp_id)) or student_id = auth.uid());
drop policy if exists confessions_insert_self on public.study_confessions;
create policy confessions_insert_self on public.study_confessions for insert to authenticated
with check (student_id = auth.uid() and public.is_camp_member(camp_id));
drop policy if exists confessions_doctor_manage on public.study_confessions;
create policy confessions_doctor_manage on public.study_confessions for all to authenticated
using (public.is_doctor()) with check (public.is_doctor());

drop policy if exists support_tickets_select_self_or_doctor on public.support_tickets;
create policy support_tickets_select_self_or_doctor on public.support_tickets for select to authenticated
using (student_id = auth.uid() or public.is_doctor());
drop policy if exists support_tickets_insert_self on public.support_tickets;
create policy support_tickets_insert_self on public.support_tickets for insert to authenticated
with check (student_id = auth.uid() and (camp_id is null or public.is_camp_member(camp_id)));
drop policy if exists support_tickets_doctor_update on public.support_tickets;
create policy support_tickets_doctor_update on public.support_tickets for update to authenticated
using (public.is_doctor()) with check (public.is_doctor());

-- حماية حقول المهام: الطالب لا يقدر يعتمد ساعاته أو يغيّر نقاطه بنفسه.
create or replace function public.guard_student_task_edits()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if public.is_doctor() then return new; end if;
  if tg_op = 'INSERT' then
    if auth.uid() is null or new.student_id <> auth.uid() or not public.is_camp_member(new.camp_id, auth.uid()) then
      raise exception 'مش مسموح بإنشاء مهمة للحساب ده.';
    end if;
    new.points := 0;
    new.approved_minutes := null;
    new.hours_approved := false;
    new.doctor_hours_note := null;
    new.created_by := auth.uid();
    return new;
  end if;
  if auth.uid() is null or old.student_id <> auth.uid() or new.student_id <> old.student_id then
    raise exception 'مش مسموح بتعديل المهمة دي.';
  end if;
  if new.camp_id is distinct from old.camp_id
    or new.points is distinct from old.points
    or new.approved_minutes is distinct from old.approved_minutes
    or new.hours_approved is distinct from old.hours_approved
    or new.doctor_hours_note is distinct from old.doctor_hours_note
    or new.created_by is distinct from old.created_by then
    raise exception 'بيانات الاعتماد والنقاط بيعدلها الدكتور فقط.';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_student_task_edits_trigger on public.tasks;
create trigger guard_student_task_edits_trigger before insert or update on public.tasks
for each row execute function public.guard_student_task_edits();

-- وقت الجلسة بيتحسب من توقيت قاعدة البيانات، ومش من الرقم اللي المتصفح يبعتُه (حد أقصى 300 دقيقة = 5 ساعات).
create or replace function public.guard_study_session_student_edits()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_minutes integer;
begin
  if public.is_doctor() then return new; end if;
  if tg_op = 'INSERT' then
    if auth.uid() is null or new.student_id <> auth.uid() or not public.is_camp_member(new.camp_id, auth.uid()) then
      raise exception 'مش مسموح بفتح جلسة للحساب ده.';
    end if;
    new.started_at := now();
    new.ended_at := null;
    new.focus_minutes := 0;
    new.approval_status := 'pending';
    new.approved_minutes := null;
    new.reviewed_at := null;
    new.reviewed_by := null;
    new.status := 'active';
    new.last_ping_at := now();
    new.study_day := ((now() at time zone 'Africa/Cairo' - interval '5 hours')::date);
    if new.task_id is not null and not exists (
      select 1 from public.tasks t where t.id = new.task_id and t.camp_id = new.camp_id
        and (t.student_id is null or t.student_id = auth.uid())
    ) then raise exception 'المهمة دي مش مرتبطة بحسابك.'; end if;
    return new;
  end if;

  if auth.uid() is null or old.student_id <> auth.uid() then raise exception 'مش مسموح بتعديل الجلسة دي.'; end if;
  if old.approval_status in ('approved','rejected') then raise exception 'الجلسة دي اتراجعت ومش مسموح بتعديلها.'; end if;
  if new.student_id is distinct from old.student_id or new.camp_id is distinct from old.camp_id
    or new.started_at is distinct from old.started_at or new.task_id is distinct from old.task_id
    or new.approval_status is distinct from old.approval_status
    or new.approved_minutes is distinct from old.approved_minutes
    or new.reviewed_at is distinct from old.reviewed_at or new.reviewed_by is distinct from old.reviewed_by then
    raise exception 'بيانات الجلسة والاعتماد الأساسية مش قابلة للتعديل.';
  end if;
  if new.status not in ('active','paused','completed') then raise exception 'حالة الجلسة غير صحيحة.'; end if;
  if old.ended_at is null and new.status = 'active' and new.ended_at is null then
    v_minutes := least(300, greatest(0, floor(extract(epoch from (now() - old.started_at)) / 60)::integer));
    new.focus_minutes := v_minutes;
    new.ended_at := null;
  elsif old.ended_at is null then
    new.ended_at := now();
    v_minutes := least(300, greatest(0, floor(extract(epoch from (new.ended_at - old.started_at)) / 60)::integer));
    new.focus_minutes := v_minutes;
    if new.status = 'active' then new.status := 'paused'; end if;
  else
    raise exception 'الجلسة اتقفلت بالفعل.';
  end if;
  new.last_ping_at := now();
  return new;
end;
$$;
drop trigger if exists guard_study_session_student_edits_trigger on public.study_sessions;
create trigger guard_study_session_student_edits_trigger before insert or update on public.study_sessions
for each row execute function public.guard_study_session_student_edits();

-- الدكتور يعتمد الجلسة بعد ما السيرفر يحسب مدتها الفعلية (حد أقصى 300 دقيقة = 5 ساعات).
create or replace function public.doctor_approve_study_session(p_session_id uuid, p_minutes_override integer default null)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare v_session public.study_sessions%rowtype; v_elapsed integer; v_final integer;
begin
  if not public.is_doctor() then raise exception 'الاعتماد متاح للدكتور فقط.'; end if;
  select * into v_session from public.study_sessions where id = p_session_id for update;
  if not found then raise exception 'جلسة المذاكرة مش موجودة.'; end if;
  if v_session.ended_at is null then raise exception 'اقفلي الجلسة الأول قبل اعتمادها.'; end if;
  v_elapsed := least(300, greatest(0, floor(extract(epoch from (v_session.ended_at - v_session.started_at))/60)::integer));
  v_final := coalesce(p_minutes_override, least(v_elapsed, greatest(0, coalesce(v_session.focus_minutes,0))));
  if v_final < 0 or v_final > v_elapsed or v_final > 300 then raise exception 'عدد الدقائق المعتمدة أكبر من مدة الجلسة الفعلية أو الحد الأقصى (300 دقيقة).'; end if;
  update public.study_sessions set approval_status='approved', approved_minutes=v_final, reviewed_at=now(), reviewed_by=auth.uid() where id=p_session_id;
  return v_final;
end;
$$;

-- اعتماد ساعات المهمة من جلساتها المسجلة، مع سقف زمني 300 دقيقة (5 ساعات).
create or replace function public.doctor_approve_task_hours(p_task_id uuid, p_minutes_override integer default null)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_task public.tasks%rowtype;
  v_available integer;
  v_final integer;
  v_remaining integer;
  v_session record;
  v_piece integer;
begin
  if not public.is_doctor() then raise exception 'الاعتماد متاح للدكتور فقط.'; end if;
  select * into v_task from public.tasks where id=p_task_id for update;
  if not found then raise exception 'المهمة مش موجودة.'; end if;
  if v_task.student_id is null then raise exception 'المهمة دي عامة لكل الطلاب؛ اعتمدي وقت كل طالب من جلساته بشكل منفصل.'; end if;
  select coalesce(sum(least(300, greatest(0, focus_minutes))),0)::integer into v_available
  from public.study_sessions where task_id=p_task_id and ended_at is not null
    and status in ('paused','completed') and approval_status <> 'rejected';
  if v_available = 0 and v_task.created_at < timestamptz '2026-12-08 00:00:00+02' then
    v_available := least(300, greatest(0, coalesce(v_task.time_spent,0)));
  end if;
  v_final := coalesce(p_minutes_override, v_available);
  if v_final < 0 or v_final > v_available or v_final > 300 then raise exception 'الساعات المعتمدة ما ينفعش تزيد عن وقت الجلسات المسجلة أو الحد الأقصى (300 دقيقة).'; end if;

  update public.tasks set approved_minutes=v_final, hours_approved=true, doctor_hours_note=null where id=p_task_id;

  v_remaining := v_final;
  for v_session in
    select id, focus_minutes from public.study_sessions
    where task_id=p_task_id and ended_at is not null and status in ('paused','completed')
      and approval_status <> 'rejected'
    order by started_at, id
  loop
    v_piece := least(300, greatest(0, coalesce(v_session.focus_minutes,0)), v_remaining);
    update public.study_sessions set approval_status='approved', approved_minutes=v_piece,
      reviewed_at=now(), reviewed_by=auth.uid() where id=v_session.id;
    v_remaining := greatest(0, v_remaining - v_piece);
  end loop;
  return v_final;
end;
$$;

-- منع تشغيل جلستين مفتوحتين لنفس الطالب على مستوى قاعدة البيانات.
create or replace function public.prevent_overlapping_active_study_sessions()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_existing uuid;
begin
  if new.status = 'active' and new.ended_at is null then
    perform pg_advisory_xact_lock(hashtextextended(new.student_id::text, 0));
    select s.id into v_existing
    from public.study_sessions s
    where s.student_id = new.student_id
      and s.status = 'active'
      and s.ended_at is null
      and s.id is distinct from new.id
    limit 1;
    if v_existing is not null then
      raise exception 'لديك جلسة مذاكرة مفتوحة بالفعل. أوقفيها قبل بدء جلسة جديدة.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists study_sessions_no_overlap on public.study_sessions;
create trigger study_sessions_no_overlap before insert or update of status, ended_at, student_id
on public.study_sessions for each row execute function public.prevent_overlapping_active_study_sessions();

-- دالة تسجيل نقاط الدكتور في سجل النقاط الأساسي مع سجل تدقيق ذري.
create or replace function public.doctor_adjust_student_points(
  p_camp_id uuid,
  p_student_id uuid,
  p_points integer,
  p_reason text
)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
begin
  if not public.is_doctor() then raise exception 'العملية دي متاحة للدكتور فقط.'; end if;
  if p_points is null or p_points = 0 or p_points < -10000 or p_points > 10000 then raise exception 'عدد النقاط غير صالح.'; end if;
  if nullif(trim(coalesce(p_reason, '')), '') is null or length(trim(p_reason)) > 500 then raise exception 'اكتبي سبب واضح لا يزيد عن 500 حرف.'; end if;
  if not exists (select 1 from public.camp_memberships m where m.camp_id = p_camp_id and m.student_id = p_student_id and m.status = 'active') then
    raise exception 'الطالب مشتركش في المعسكر النشط.';
  end if;
  insert into public.points_ledger(camp_id, student_id, points, reason, source_type, created_by)
  values (p_camp_id, p_student_id, p_points, trim(p_reason), case when p_points < 0 then 'penalty' else 'manual' end, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- سجل التدقيق للأحداث المهمة في الجلسات والإثباتات والنقاط.
create or replace function public.audit_platform_row_change()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_target text;
  v_action text;
  v_student_id uuid;
  v_session_id uuid;
  v_event_type text;
  v_details jsonb;
begin
  if tg_op = 'DELETE' then
    v_target := coalesce(to_jsonb(old)->>'id', '');
    v_details := jsonb_build_object('operation', tg_op, 'old', to_jsonb(old));
  elsif tg_op = 'INSERT' then
    v_target := coalesce(to_jsonb(new)->>'id', '');
    v_details := jsonb_build_object('operation', tg_op, 'new', to_jsonb(new));
  else
    v_target := coalesce(to_jsonb(new)->>'id', '');
    v_details := jsonb_build_object('operation', tg_op, 'new', to_jsonb(new), 'old', to_jsonb(old));
  end if;
  v_action := lower(tg_table_name || '_' || lower(tg_op));
  insert into public.platform_audit_logs(actor_id, actor_role, action_key, target_table, target_id, details)
  values (auth.uid(), case when public.is_doctor() then 'doctor' when auth.uid() is null then 'system' else 'student' end,
    v_action, tg_table_name, v_target, v_details);

  if tg_table_name = 'study_sessions' then
    if tg_op = 'DELETE' then
      v_student_id := old.student_id;
      v_session_id := old.id;
      v_event_type := 'finished';
    else
      v_student_id := new.student_id;
      v_session_id := new.id;
      if tg_op = 'INSERT' then v_event_type := 'started';
      elsif coalesce(new.approval_status, '') = 'approved' then v_event_type := 'approved';
      elsif coalesce(new.approval_status, '') = 'rejected' then v_event_type := 'rejected';
      elsif coalesce(new.status, '') in ('paused','completed') then v_event_type := 'paused';
      else v_event_type := 'resumed'; end if;
    end if;
    insert into public.study_session_events(session_id, student_id, event_type, event_details)
    values (v_session_id, v_student_id, v_event_type, v_details);
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

drop trigger if exists audit_study_sessions_change on public.study_sessions;
drop trigger if exists audit_study_sessions_insert_delete on public.study_sessions;
create trigger audit_study_sessions_insert_delete after insert or delete on public.study_sessions
for each row execute function public.audit_platform_row_change();
drop trigger if exists audit_study_sessions_review on public.study_sessions;
create trigger audit_study_sessions_review after update of status, approval_status, approved_minutes on public.study_sessions
for each row execute function public.audit_platform_row_change();
drop trigger if exists audit_tasks_change on public.tasks;
create trigger audit_tasks_change after insert or delete on public.tasks
for each row execute function public.audit_platform_row_change();
drop trigger if exists audit_tasks_approval_change on public.tasks;
create trigger audit_tasks_approval_change after update of hours_approved, approved_minutes, doctor_hours_note, points, due_date, title on public.tasks
for each row execute function public.audit_platform_row_change();
drop trigger if exists audit_task_submissions_change on public.task_submissions;
create trigger audit_task_submissions_change after insert or update or delete on public.task_submissions
for each row execute function public.audit_platform_row_change();
drop trigger if exists audit_points_ledger_change on public.points_ledger;
create trigger audit_points_ledger_change after insert or update or delete on public.points_ledger
for each row execute function public.audit_platform_row_change();
drop trigger if exists audit_daily_reports_change on public.student_daily_reports;
create trigger audit_daily_reports_change after insert or update or delete on public.student_daily_reports
for each row execute function public.audit_platform_row_change();
drop trigger if exists audit_support_tickets_change on public.support_tickets;
create trigger audit_support_tickets_change after insert or update or delete on public.support_tickets
for each row execute function public.audit_platform_row_change();

drop policy if exists proofs_public_read on storage.objects;
drop policy if exists proofs_auth_upload on storage.objects;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('task-proofs', 'task-proofs', false, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('student-report-files', 'student-report-files', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','application/pdf'];

drop policy if exists task_proofs_insert_own on storage.objects;
create policy task_proofs_insert_own on storage.objects for insert to authenticated
with check (bucket_id = 'task-proofs' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists task_proofs_read_own_or_doctor on storage.objects;
create policy task_proofs_read_own_or_doctor on storage.objects for select to authenticated
using (bucket_id = 'task-proofs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_doctor()));
drop policy if exists task_proofs_delete_own on storage.objects;
create policy task_proofs_delete_own on storage.objects for delete to authenticated
using (bucket_id = 'task-proofs' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists student_report_files_insert_own on storage.objects;
create policy student_report_files_insert_own on storage.objects for insert to authenticated
with check (bucket_id = 'student-report-files' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists student_report_files_read_own_or_doctor on storage.objects;
create policy student_report_files_read_own_or_doctor on storage.objects for select to authenticated
using (bucket_id = 'student-report-files' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_doctor()));
drop policy if exists student_report_files_delete_own_pending on storage.objects;
create policy student_report_files_delete_own_pending on storage.objects for delete to authenticated
using (bucket_id = 'student-report-files' and (storage.foldername(name))[1] = auth.uid()::text);

-- التقرير اليومي: قاعدة البيانات تعيد حساب الساعات والمهام من السجلات الفعلية (حد أقصى 300 دقيقة = 5 ساعات).
create or replace function public.guard_student_daily_report()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_day date; v_focus integer;
begin
  if public.is_doctor() then new.updated_at := now(); return new; end if;
  if auth.uid() is null or new.student_id <> auth.uid() or not public.is_camp_member(new.camp_id, auth.uid()) then
    raise exception 'مش مسموح بتسليم التقرير ده.';
  end if;
  v_day := ((now() at time zone 'Africa/Cairo' - interval '5 hours')::date);
  new.study_day := v_day;
  select coalesce(sum(least(300, greatest(0, coalesce(s.approved_minutes,s.focus_minutes)))),0)::integer into v_focus
  from public.study_sessions s
  where s.student_id = auth.uid() and s.approval_status = 'approved'
    and coalesce(s.study_day, (s.started_at at time zone 'Africa/Cairo' - interval '5 hours')::date) = v_day;
  select v_focus + coalesce(sum(least(300, greatest(0, coalesce(t.approved_minutes,t.time_spent)))),0)::integer into v_focus
  from public.tasks t
  where t.student_id = auth.uid() and t.hours_approved = true
    and coalesce(t.due_date,t.scheduled_day,(t.created_at at time zone 'Africa/Cairo' - interval '5 hours')::date) = v_day
    and not exists (select 1 from public.study_sessions s where s.task_id=t.id and s.ended_at is not null);
  new.focus_minutes := greatest(0, coalesce(v_focus,0));
  select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'subject',t.subject,'status','done') order by t.created_at), '[]'::jsonb)
    into new.tasks_done
  from public.tasks t
  where t.camp_id=new.camp_id and (t.student_id=auth.uid() or t.student_id is null)
    and coalesce(t.due_date,t.scheduled_day,(t.created_at at time zone 'Africa/Cairo' - interval '5 hours')::date)=v_day
    and ( (t.student_id=auth.uid() and t.completed=true) or exists
      (select 1 from public.task_submissions ts where ts.task_id=t.id and ts.student_id=auth.uid() and ts.status in ('submitted','approved')) );
  select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'subject',t.subject,'status','pending') order by t.created_at), '[]'::jsonb)
    into new.tasks_pending
  from public.tasks t
  where t.camp_id=new.camp_id and (t.student_id=auth.uid() or t.student_id is null)
    and coalesce(t.due_date,t.scheduled_day,(t.created_at at time zone 'Africa/Cairo' - interval '5 hours')::date)=v_day
    and not ( (t.student_id=auth.uid() and t.completed=true) or exists
      (select 1 from public.task_submissions ts where ts.task_id=t.id and ts.student_id=auth.uid() and ts.status in ('submitted','approved')) );
  if new.screen_time_path is not null and (storage.foldername(new.screen_time_path))[1] <> auth.uid()::text then
    raise exception 'مسار صورة وقت الشاشة غير صحيح.';
  end if;
  new.status := 'submitted';
  new.doctor_feedback := null;
  new.reviewed_by := null;
  new.reviewed_at := null;
  new.submitted_at := now();
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists guard_student_daily_report_trigger on public.student_daily_reports;
create trigger guard_student_daily_report_trigger before insert or update on public.student_daily_reports
for each row execute function public.guard_student_daily_report();

create or replace function public.guard_student_support_ticket()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if public.is_doctor() then new.updated_at := now(); return new; end if;
  if auth.uid() is null or new.student_id <> auth.uid() or (new.camp_id is not null and not public.is_camp_member(new.camp_id,auth.uid())) then
    raise exception 'مش مسموح بإرسال البلاغ ده.';
  end if;
  new.status := 'open'; new.doctor_reply := null; new.assigned_to := null; new.created_at := now(); new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists guard_student_support_ticket_trigger on public.support_tickets;
create trigger guard_student_support_ticket_trigger before insert or update on public.support_tickets
for each row execute function public.guard_student_support_ticket();

create or replace function public.guard_student_weekly_request()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if public.is_doctor() then return new; end if;
  if auth.uid() is null or new.student_id <> auth.uid() or not public.is_camp_member(new.camp_id,auth.uid()) then
    raise exception 'مش مسموح بإرسال الطلب ده.';
  end if;
  new.status := 'pending'; new.generated_plan := null; new.created_at := now();
  return new;
end;
$$;
drop trigger if exists guard_student_weekly_request_trigger on public.weekly_schedule_requests;
create trigger guard_student_weekly_request_trigger before insert or update on public.weekly_schedule_requests
for each row execute function public.guard_student_weekly_request();

create or replace function public.guard_student_confession()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_name text;
begin
  if public.is_doctor() then return new; end if;
  if auth.uid() is null or new.student_id <> auth.uid() or not public.is_camp_member(new.camp_id,auth.uid()) then
    raise exception 'مش مسموح بنشر الاعتراف ده.';
  end if;
  if length(trim(coalesce(new.body,''))) = 0 or length(new.body) > 1200 then raise exception 'الاعتراف لازم يكون واضح وأقل من 1200 حرف.'; end if;
  select full_name into v_name from public.profiles where id=auth.uid();
  new.display_name := case when new.is_anonymous then 'طالب في كرسي الاعتراف' else coalesce(v_name,'طالب') end;
  new.is_public := true;
  new.study_day := ((now() at time zone 'Africa/Cairo' - interval '5 hours')::date);
  new.created_at := now();
  return new;
end;
$$;
drop trigger if exists guard_student_confession_trigger on public.study_confessions;
create trigger guard_student_confession_trigger before insert or update on public.study_confessions
for each row execute function public.guard_student_confession();

drop policy if exists study_sessions_self_or_doctor_read on public.study_sessions;
create policy study_sessions_self_or_doctor_read on public.study_sessions for select to authenticated
using (student_id = auth.uid() or public.is_doctor());
drop policy if exists study_sessions_student_insert_own on public.study_sessions;
create policy study_sessions_student_insert_own on public.study_sessions for insert to authenticated
with check (student_id = auth.uid() and public.is_camp_member(camp_id, auth.uid()));
drop policy if exists study_sessions_student_update_own on public.study_sessions;
create policy study_sessions_student_update_own on public.study_sessions for update to authenticated
using (student_id = auth.uid()) with check (student_id = auth.uid());

drop policy if exists task_submissions_self_or_doctor_read on public.task_submissions;
create policy task_submissions_self_or_doctor_read on public.task_submissions for select to authenticated
using (student_id = auth.uid() or public.is_doctor());
drop policy if exists task_submissions_student_insert_own on public.task_submissions;
create policy task_submissions_student_insert_own on public.task_submissions for insert to authenticated
with check (student_id = auth.uid() and exists (select 1 from public.tasks t where t.id = task_id and t.is_active and public.is_camp_member(t.camp_id, auth.uid())));
drop policy if exists task_submissions_doctor_manage on public.task_submissions;
create policy task_submissions_doctor_manage on public.task_submissions for all to authenticated
using (public.is_doctor()) with check (public.is_doctor());

drop policy if exists points_ledger_self_or_doctor_read on public.points_ledger;
create policy points_ledger_self_or_doctor_read on public.points_ledger for select to authenticated
using (student_id = auth.uid() or public.is_doctor());

drop policy if exists tasks_student_insert_own on public.tasks;
create policy tasks_student_insert_own on public.tasks for insert to authenticated
with check (student_id = auth.uid() and public.is_camp_member(camp_id));
drop policy if exists tasks_student_update_own on public.tasks;
create policy tasks_student_update_own on public.tasks for update to authenticated
using (student_id = auth.uid()) with check (student_id = auth.uid());
drop policy if exists tasks_student_delete_own on public.tasks;
create policy tasks_student_delete_own on public.tasks for delete to authenticated
using (student_id = auth.uid());

drop policy if exists private_notes_select_self_or_doctor on public.student_private_notes;
create policy private_notes_select_self_or_doctor on public.student_private_notes for select to authenticated
using (student_id = auth.uid() or public.is_doctor());
drop policy if exists private_notes_student_insert on public.student_private_notes;
create policy private_notes_student_insert on public.student_private_notes for insert to authenticated
with check (student_id = auth.uid());

drop policy if exists notifications_student_to_doctor_insert on public.notifications;
create policy notifications_student_to_doctor_insert on public.notifications for insert to authenticated
with check (
  exists (select 1 from public.profiles p where p.id = user_id and p.role = 'doctor')
  and not public.is_doctor()
);

drop function if exists public.request_camp_join(uuid, text);
create function public.request_camp_join(p_camp_id uuid, p_application_note text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'سجّلي دخولك الأول.'; end if;
  if public.is_doctor() then raise exception 'حساب الدكتور مش محتاج طلب انضمام.'; end if;
  if not exists (select 1 from public.camps c where c.id = p_camp_id and c.status = 'active') then raise exception 'المنصة مش فاتحة طلبات انضمام حاليًا.'; end if;
  insert into public.camp_memberships(camp_id, student_id, status, application_note)
  values (p_camp_id, auth.uid(), 'pending', nullif(trim(coalesce(p_application_note,'')),''))
  on conflict (camp_id, student_id) do update
    set status = case when public.camp_memberships.status = 'active' then 'active' else 'pending' end,
        application_note = excluded.application_note
  returning id into v_id;
  return v_id;
end;
$$;

alter table public.weekly_schedule_requests enable row level security;
alter table public.discussions enable row level security;
alter table public.ibadah_logs enable row level security;
alter table public.bonus_points enable row level security;
alter table public.challenge_100h_settings enable row level security;

drop policy if exists challenge_settings_read_members on public.challenge_100h_settings;
create policy challenge_settings_read_members on public.challenge_100h_settings for select to authenticated
using (public.is_doctor() or exists (select 1 from public.camp_memberships m where m.status = 'active' and m.student_id = auth.uid()));
drop policy if exists challenge_settings_doctor_manage on public.challenge_100h_settings;
create policy challenge_settings_doctor_manage on public.challenge_100h_settings for all to authenticated
using (public.is_doctor()) with check (public.is_doctor());

drop policy if exists weekly_requests_self_or_doctor_read on public.weekly_schedule_requests;
create policy weekly_requests_self_or_doctor_read on public.weekly_schedule_requests for select to authenticated using (student_id = auth.uid() or public.is_doctor());
drop policy if exists weekly_requests_self_insert on public.weekly_schedule_requests;
create policy weekly_requests_self_insert on public.weekly_schedule_requests for insert to authenticated with check (student_id = auth.uid() and public.is_camp_member(camp_id));
drop policy if exists weekly_requests_doctor_manage on public.weekly_schedule_requests;
create policy weekly_requests_doctor_manage on public.weekly_schedule_requests for all to authenticated using (public.is_doctor()) with check (public.is_doctor());

drop policy if exists discussions_read_camp on public.discussions;
create policy discussions_read_camp on public.discussions for select to authenticated using (public.is_doctor() or public.is_camp_member(camp_id));
drop policy if exists discussions_insert_member on public.discussions;
create policy discussions_insert_member on public.discussions for insert to authenticated with check (student_id = auth.uid() and public.is_camp_member(camp_id));
drop policy if exists discussions_doctor_manage on public.discussions;
create policy discussions_doctor_manage on public.discussions for all to authenticated using (public.is_doctor()) with check (public.is_doctor());

drop policy if exists ibadah_self_or_doctor_read on public.ibadah_logs;
create policy ibadah_self_or_doctor_read on public.ibadah_logs for select to authenticated using (student_id = auth.uid() or public.is_doctor());
drop policy if exists ibadah_self_write on public.ibadah_logs;
create policy ibadah_self_write on public.ibadah_logs for insert to authenticated with check (student_id = auth.uid() and public.is_camp_member(camp_id));
drop policy if exists ibadah_self_update on public.ibadah_logs;
create policy ibadah_self_update on public.ibadah_logs for update to authenticated using (student_id = auth.uid()) with check (student_id = auth.uid());
drop policy if exists ibadah_doctor_read on public.ibadah_logs;
create policy ibadah_doctor_read on public.ibadah_logs for select to authenticated using (public.is_doctor());

drop policy if exists bonus_points_self_or_doctor_read on public.bonus_points;
create policy bonus_points_self_or_doctor_read on public.bonus_points for select to authenticated using (student_id = auth.uid() or public.is_doctor());
drop policy if exists bonus_points_doctor_write on public.bonus_points;
create policy bonus_points_doctor_write on public.bonus_points for all to authenticated using (public.is_doctor()) with check (public.is_doctor());

grant execute on function public.request_camp_join(uuid, text) to authenticated;
grant select, insert, update on public.weekly_schedule_requests to authenticated;
grant select, insert, update on public.discussions to authenticated;
grant select, insert, update on public.ibadah_logs to authenticated;
grant select, insert, update on public.daily_task_checkins to authenticated;
grant select, insert, update, delete on public.bonus_points to authenticated;
grant select, insert, update, delete on public.challenge_100h_settings to authenticated;

-- ترتيب الساعات يعتمد على الوقت المعتمد والنقاط التراكمية المحفوظة.
create or replace function public.get_camp_leaderboard(p_camp_id uuid)
returns table (
  student_id uuid,
  full_name text,
  total_points bigint,
  approved_tasks bigint,
  focus_minutes bigint,
  rank_position bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_doctor() and not public.is_camp_member(p_camp_id) then
    raise exception 'غير مصرح لك بعرض ترتيب هذا المعسكر';
  end if;
  return query
  with active_members as (
    select m.student_id, p.full_name from public.camp_memberships m
    join public.profiles p on p.id = m.student_id
    where m.camp_id = p_camp_id and m.status = 'active'
  ), points as (
    select l.student_id, coalesce(sum(l.points),0)::bigint as total_points
    from public.points_ledger l where l.camp_id = p_camp_id group by l.student_id
  ), approved as (
    select ts.student_id, count(*)::bigint as approved_tasks
    from public.task_submissions ts join public.tasks t on t.id = ts.task_id
    where t.camp_id = p_camp_id and ts.status = 'approved' group by ts.student_id
  ), session_focus as (
    select ss.student_id, coalesce(sum(case when ss.approval_status = 'approved'
      then coalesce(ss.approved_minutes, ss.focus_minutes) else 0 end),0)::bigint as minutes
    from public.study_sessions ss where ss.camp_id = p_camp_id group by ss.student_id
  ), task_focus as (
    select t.student_id, coalesce(sum(case when t.hours_approved then coalesce(t.approved_minutes,t.time_spent) else 0 end),0)::bigint as minutes
    from public.tasks t where t.camp_id = p_camp_id and t.student_id is not null
      and not exists (select 1 from public.study_sessions ss where ss.task_id=t.id and ss.ended_at is not null)
    group by t.student_id
  ), focus as (
    select m.student_id, (coalesce(sf.minutes,0)+coalesce(tf.minutes,0))::bigint as focus_minutes
    from active_members m left join session_focus sf on sf.student_id=m.student_id
    left join task_focus tf on tf.student_id=m.student_id
  ), combined as (
    select m.student_id, m.full_name, coalesce(p.total_points,0)::bigint as total_points,
      coalesce(a.approved_tasks,0)::bigint as approved_tasks, coalesce(f.focus_minutes,0)::bigint as focus_minutes
    from active_members m left join points p on p.student_id=m.student_id
    left join approved a on a.student_id=m.student_id left join focus f on f.student_id=m.student_id
  )
  select c.student_id,c.full_name,c.total_points,c.approved_tasks,c.focus_minutes,
    dense_rank() over(order by c.total_points desc,c.approved_tasks desc,c.focus_minutes desc) as rank_position
  from combined c order by rank_position,c.full_name;
end;
$$;

grant execute on function public.doctor_adjust_student_points(uuid, uuid, integer, text) to authenticated;
grant execute on function public.doctor_approve_study_session(uuid, integer) to authenticated;
grant execute on function public.doctor_approve_task_hours(uuid, integer) to authenticated;
grant select, insert, update on public.student_daily_reports to authenticated;
grant select on public.platform_audit_logs to authenticated;
grant select on public.study_session_events to authenticated;
grant select, insert, update on public.study_confessions to authenticated;
grant select, insert, update on public.support_tickets to authenticated;
