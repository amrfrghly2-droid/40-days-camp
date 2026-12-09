
-- ترقية 10-12-2026: وقت الجلسات الفعلي، غرفة المذاكرة المشتركة، ونقاط العبادات التراكمية.
-- آمن لإعادة التشغيل: لا يحذف سجلات ولا يعيد إنشاء الجداول الأساسية.

begin;

-- تأكيد وجود الأعمدة التي يستخدمها التطبيق الحالي.
alter table public.study_sessions
  add column if not exists task_id uuid references public.tasks(id) on delete set null,
  add column if not exists last_ping_at timestamptz,
  add column if not exists study_day date,
  add column if not exists focus_minutes integer not null default 0;

alter table public.ibadah_logs
  add column if not exists qiyam_layl boolean not null default false,
  add column if not exists cumulative_points integer not null default 0;

-- نقاط العبادات تُحسب من علامات اليوم على السيرفر وتظل في تزايد فقط حتى بعد تصفير العلامات.
create or replace function public.guard_cumulative_ibadah_points()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_previous_points integer := 0;
  v_checked_count integer;
begin
  if public.is_doctor() then
    return new;
  end if;
  if auth.uid() is null or new.student_id <> auth.uid()
     or not public.is_camp_member(new.camp_id, auth.uid()) then
    raise exception 'غير مصرح بتعديل سجل العبادات لهذا الطالب.';
  end if;
  if tg_op = 'UPDATE' then
    if old.student_id <> auth.uid() or new.student_id is distinct from old.student_id
       or new.study_day is distinct from old.study_day then
      raise exception 'لا يمكن نقل سجل العبادات إلى طالب أو يوم آخر.';
    end if;
    v_previous_points := coalesce(old.cumulative_points, 0);
  else
    new.study_day := ((clock_timestamp() at time zone 'Africa/Cairo' - interval '5 hours')::date);
  end if;

  v_checked_count :=
    (case when new.fajr then 1 else 0 end) +
    (case when new.dhuhr then 1 else 0 end) +
    (case when new.asr then 1 else 0 end) +
    (case when new.maghrib then 1 else 0 end) +
    (case when new.isha then 1 else 0 end) +
    (case when new.qiyam_layl then 1 else 0 end) +
    (case when new.duha then 1 else 0 end) +
    (case when new.azkar_sabah then 1 else 0 end) +
    (case when new.azkar_masaa then 1 else 0 end) +
    (case when new.quran then 1 else 0 end);

  new.cumulative_points := greatest(v_previous_points, v_checked_count * 10);
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

drop trigger if exists ibadah_logs_cumulative_points_guard on public.ibadah_logs;
create trigger ibadah_logs_cumulative_points_guard
  before insert or update on public.ibadah_logs
  for each row execute function public.guard_cumulative_ibadah_points();

create index if not exists study_sessions_task_id_idx
  on public.study_sessions(task_id) where task_id is not null;
create index if not exists study_sessions_camp_active_idx
  on public.study_sessions(camp_id, status, last_ping_at desc)
  where status = 'active' and ended_at is null;

-- لا نفتح صفوف جلسات الطالبات لبعضهن مباشرة؛ مشاركة الوقت تتم عبر RPC يعيد أعمدة عامة فقط.
drop policy if exists study_sessions_live_room_read on public.study_sessions;
alter table public.study_sessions enable row level security;
grant select, insert, update on public.study_sessions to authenticated;

-- تحديث الحارس الموجود في المشروع بدل إنشاء Trigger ثانٍ؛ يمنع التلاعب ويغلق الجلسة تلقائيًا عند 5 ساعات.
create or replace function public.guard_study_session_student_edits()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz;
  v_minutes integer;
begin
  if public.is_doctor() then
    return new;
  end if;

  v_now := clock_timestamp();
  if tg_op = 'INSERT' then
    if auth.uid() is null or new.student_id <> auth.uid()
       or not public.is_camp_member(new.camp_id, auth.uid()) then
      raise exception 'مش مسموح بفتح جلسة للحساب ده.';
    end if;
    if new.task_id is not null and not exists (
      select 1 from public.tasks t
      where t.id = new.task_id
        and t.camp_id = new.camp_id
        and (t.student_id is null or t.student_id = auth.uid())
    ) then
      raise exception 'المهمة دي مش مرتبطة بحسابك.';
    end if;

    new.started_at := v_now;
    new.ended_at := null;
    new.focus_minutes := 0;
    new.approval_status := 'pending';
    new.approved_minutes := null;
    new.reviewed_at := null;
    new.reviewed_by := null;
    new.status := 'active';
    new.last_ping_at := v_now;
    new.study_day := ((v_now at time zone 'Africa/Cairo' - interval '5 hours')::date);
    return new;
  end if;

  if auth.uid() is null or old.student_id <> auth.uid() then
    raise exception 'مش مسموح بتعديل الجلسة دي.';
  end if;
  if old.approval_status in ('approved','rejected') then
    raise exception 'الجلسة دي اتراجعت ومش مسموح بتعديلها.';
  end if;
  if new.id is distinct from old.id
     or new.student_id is distinct from old.student_id
     or new.camp_id is distinct from old.camp_id
     or new.started_at is distinct from old.started_at
     or new.study_day is distinct from old.study_day
     or new.task_id is distinct from old.task_id
     or new.approval_status is distinct from old.approval_status
     or new.approved_minutes is distinct from old.approved_minutes
     or new.reviewed_at is distinct from old.reviewed_at
     or new.reviewed_by is distinct from old.reviewed_by then
    raise exception 'بيانات الجلسة والاعتماد الأساسية مش قابلة للتعديل.';
  end if;
  if old.ended_at is not null then
    raise exception 'الجلسة اتقفلت بالفعل.';
  end if;
  if new.status not in ('active','paused','completed') then
    raise exception 'حالة الجلسة غير صحيحة.';
  end if;

  if v_now >= old.started_at + interval '5 hours' then
    new.status := 'completed';
    new.ended_at := old.started_at + interval '5 hours';
    new.focus_minutes := 300;
  elsif new.status = 'active' and new.ended_at is null then
    v_minutes := least(300, greatest(0, floor(extract(epoch from (v_now - old.started_at)) / 60)::integer));
    new.focus_minutes := greatest(coalesce(old.focus_minutes, 0), v_minutes);
    new.ended_at := null;
  else
    v_minutes := least(300, greatest(0, floor(extract(epoch from (v_now - old.started_at)) / 60)::integer));
    new.ended_at := v_now;
    new.focus_minutes := greatest(coalesce(old.focus_minutes, 0), v_minutes);
    if new.status = 'active' then new.status := 'completed'; end if;
  end if;

  new.last_ping_at := v_now;
  return new;
end;
$$;

-- ترتيب النقاط يجمع سجل النقاط ونقاط العبادات المحفوظة يوميًا.
-- ساعات التركيز تأتي من سجلات الجلسات الفعلية، بما فيها الجلسات الجارية التي تُحدّثها نبضات الاتصال.
create or replace function public.get_camp_leaderboard(p_camp_id uuid)
returns table (
  student_id uuid,
  full_name text,
  total_points bigint,
  approved_tasks bigint,
  focus_minutes bigint,
  rank_position bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_doctor() and not public.is_camp_member(p_camp_id) then
    raise exception 'غير مصرح لك بعرض ترتيب هذا المعسكر';
  end if;

  return query
  with active_members as (
    select m.student_id, p.full_name
    from public.camp_memberships m
    join public.profiles p on p.id = m.student_id
    where m.camp_id = p_camp_id and m.status = 'active'
  ), points_source as (
    select l.student_id, coalesce(l.points, 0)::bigint as points
    from public.points_ledger l
    where l.camp_id = p_camp_id

    union all

    select b.student_id, coalesce(b.points, 0)::bigint as points
    from public.bonus_points b
    where b.camp_id = p_camp_id

    union all

    select i.student_id,
      greatest(
        coalesce(i.cumulative_points, 0),
        (
          (case when i.fajr then 1 else 0 end) +
          (case when i.dhuhr then 1 else 0 end) +
          (case when i.asr then 1 else 0 end) +
          (case when i.maghrib then 1 else 0 end) +
          (case when i.isha then 1 else 0 end) +
          (case when i.qiyam_layl then 1 else 0 end) +
          (case when i.duha then 1 else 0 end) +
          (case when i.azkar_sabah then 1 else 0 end) +
          (case when i.azkar_masaa then 1 else 0 end) +
          (case when i.quran then 1 else 0 end)
        ) * 10
      )::bigint as points
    from public.ibadah_logs i
    where i.camp_id = p_camp_id
       or (i.camp_id is null and exists (
         select 1 from public.camp_memberships m
         where m.camp_id = p_camp_id and m.student_id = i.student_id and m.status = 'active'
       ))
  ), points as (
    select ps.student_id, coalesce(sum(ps.points), 0)::bigint as total_points
    from points_source ps
    group by ps.student_id
  ), approved as (
    select ts.student_id, count(*)::bigint as approved_tasks
    from public.task_submissions ts
    join public.tasks t on t.id = ts.task_id
    where t.camp_id = p_camp_id and ts.status = 'approved'
    group by ts.student_id
  ), focus as (
    select ss.student_id,
      coalesce(sum(least(300, greatest(0, coalesce(ss.focus_minutes, 0)))), 0)::bigint as focus_minutes
    from public.study_sessions ss
    where ss.camp_id = p_camp_id
    group by ss.student_id
  ), combined as (
    select m.student_id, m.full_name,
      coalesce(p.total_points, 0)::bigint as total_points,
      coalesce(a.approved_tasks, 0)::bigint as approved_tasks,
      coalesce(f.focus_minutes, 0)::bigint as focus_minutes
    from active_members m
    left join points p on p.student_id = m.student_id
    left join approved a on a.student_id = m.student_id
    left join focus f on f.student_id = m.student_id
  )
  select c.student_id, c.full_name, c.total_points, c.approved_tasks, c.focus_minutes,
    dense_rank() over(order by c.total_points desc, c.approved_tasks desc, c.focus_minutes desc) as rank_position
  from combined c
  order by rank_position, c.full_name;
end;
$$;

grant execute on function public.get_camp_leaderboard(uuid) to authenticated;

-- بيانات جلسات عامة آمنة للترتيب وغرفة المذاكرة: لا تُرجع ملاحظات الجلسة أو task_id.
-- بذلك تستطيع الطالبات رؤية ساعات بعضهن دون كشف التفاصيل الخاصة بكل مهمة.
create or replace function public.get_camp_public_study_sessions(p_camp_id uuid)
returns table (
  id uuid,
  camp_id uuid,
  student_id uuid,
  subject text,
  focus_minutes integer,
  status text,
  started_at timestamptz,
  ended_at timestamptz,
  last_ping_at timestamptz,
  study_day date,
  full_name text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول أولاً.';
  end if;
  if not public.is_doctor() and not public.is_camp_member(p_camp_id) then
    raise exception 'غير مصرح لك بعرض نشاط هذا المعسكر.';
  end if;

  return query
  select s.id, s.camp_id, s.student_id, s.subject,
    least(300, greatest(0, coalesce(s.focus_minutes, 0)))::integer,
    s.status, s.started_at, s.ended_at, s.last_ping_at, s.study_day,
    coalesce(p.full_name, 'طالب')::text
  from public.study_sessions s
  join public.profiles p on p.id = s.student_id
  where s.camp_id = p_camp_id
    and (
      public.is_doctor()
      or exists (
        select 1 from public.camp_memberships m
        where m.camp_id = p_camp_id
          and m.student_id = s.student_id
          and m.status = 'active'
      )
    )
  order by s.started_at desc;
end;
$$;

grant execute on function public.get_camp_public_study_sessions(uuid) to authenticated;

-- تفعيل بث تغييرات الجلسات إذا لم يكن الجدول مضافًا بالفعل إلى بث Supabase.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'study_sessions'
     ) then
    execute 'alter publication supabase_realtime add table public.study_sessions';
  end if;
end;
$$;

commit;
