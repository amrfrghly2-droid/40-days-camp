-- إصلاح استعادة الساعات التاريخية وتحديث غرفة المذاكرة لحظيًا.
-- يعتمد على ترقية 20261210_live_time_points_upgrade.sql والجداول الموجودة بالفعل.
-- لا يحذف جلسات أو نقاطًا أو مهام.

begin;

-- 1) إعادة احتساب الجلسات المغلقة من وقت البداية والنهاية المسجلين في قاعدة البيانات.
-- هذا يصلح الجلسات التي كان focus_minutes فيها أقل من المدة الحقيقية.
-- الحد الأقصى يظل 5 ساعات لكل جلسة، ولا نستخدم وقت الجهاز.
drop trigger if exists guard_study_session_student_edits_trigger on public.study_sessions;

update public.study_sessions
set focus_minutes = least(
  300,
  greatest(
    0,
    floor(
      extract(epoch from (
        least(ended_at, started_at + interval '5 hours') - started_at
      )) / 60
    )::integer
  )
)
where started_at is not null
  and ended_at is not null
  and ended_at > started_at
  and status in ('paused', 'completed');

-- إعادة تشغيل الحارس نفسه بعد تسوية السجلات التاريخية.
create trigger guard_study_session_student_edits_trigger
before insert or update on public.study_sessions
for each row execute function public.guard_study_session_student_edits();

-- 2) واجهة آمنة ترجع الجلسات النشطة فقط لغرفة المذاكرة لجميع أعضاء المعسكر.
-- لا تكشف task_id أو session_note أو أي بيانات خاصة بالمهمة.
create or replace function public.get_camp_active_study_sessions(p_camp_id uuid)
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
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول أولاً.';
  end if;

  if not public.is_doctor() and not public.is_camp_member(p_camp_id) then
    raise exception 'غير مصرح لك بعرض غرفة مذاكرة هذا المعسكر.';
  end if;

  return query
  select
    s.id,
    s.camp_id,
    s.student_id,
    s.subject,
    least(300, greatest(0, coalesce(s.focus_minutes, 0)))::integer,
    s.status,
    s.started_at,
    s.ended_at,
    s.last_ping_at,
    s.study_day,
    coalesce(p.full_name, 'طالبة')::text
  from public.study_sessions s
  join public.profiles p on p.id = s.student_id
  where s.camp_id = p_camp_id
    and s.status = 'active'
    and s.ended_at is null
    and s.started_at <= clock_timestamp()
    and s.started_at > clock_timestamp() - interval '5 hours'
    and coalesce(s.last_ping_at, s.started_at) >= clock_timestamp() - interval '2 minutes'
    and (
      public.is_doctor()
      or exists (
        select 1
        from public.camp_memberships m
        where m.camp_id = p_camp_id
          and m.student_id = s.student_id
          and m.status = 'active'
      )
    )
  order by s.started_at desc;
end;
$$;

revoke all on function public.get_camp_active_study_sessions(uuid) from public;
revoke all on function public.get_camp_active_study_sessions(uuid) from anon;
grant execute on function public.get_camp_active_study_sessions(uuid) to authenticated;

commit;

-- فحص بعد التنفيذ:
-- select count(*) from public.study_sessions
-- where status = 'active' and ended_at is null
--   and coalesce(last_ping_at, started_at) >= now() - interval '2 minutes';
