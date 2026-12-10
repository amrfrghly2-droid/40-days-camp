-- منصة دكتور عمر جمال: إصلاح موحد لتسجيل الوقت وغرفة المذاكرة والترتيب والنقاط
-- شغّلي هذا الملف بعد أخذ نسخة احتياطية من قاعدة البيانات.
-- لا يحذف جلسات أو نقاطًا أو مهامًا.

begin;

create index if not exists study_sessions_camp_started_idx
  on public.study_sessions(camp_id, started_at desc);
create index if not exists study_sessions_active_heartbeat_idx
  on public.study_sessions(camp_id, last_ping_at desc)
  where status = 'active' and ended_at is null;

-- 1) تسوية الجلسات المغلقة القديمة من وقت البداية والنهاية المحفوظين على الخادم.
-- لا نعدّل الجلسات النشطة القديمة تلقائيًا؛ لأنها تحتاج مراجعة آخر نبضة موثوقة.
drop trigger if exists guard_study_session_student_edits_trigger on public.study_sessions;

update public.study_sessions
set
  focus_minutes = least(
    300,
    greatest(
      0,
      floor(
        extract(epoch from (least(ended_at, started_at + interval '5 hours') - started_at)) / 60
      )::integer
    )
  ),
  study_day = ((started_at at time zone 'Africa/Cairo' - interval '5 hours')::date)
where started_at is not null
  and ended_at is not null
  and ended_at > started_at;

update public.study_sessions
set status = 'completed'
where ended_at is not null and status = 'active';

create trigger guard_study_session_student_edits_trigger
before insert or update on public.study_sessions
for each row execute function public.guard_study_session_student_edits();

-- 2) جلسات آمنة للعرض العام: كل طالب/دكتور في المعسكر يرى أسماء وساعات جميع الأعضاء.
-- لا نكشف task_id أو session_note أو أي بيانات خاصة بالمهمة.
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
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول أولاً.';
  end if;

  if not public.is_doctor() and not exists (
    select 1 from public.camp_memberships m
    where m.camp_id = p_camp_id
      and m.student_id = auth.uid()
      and m.status = 'active'
  ) then
    raise exception 'غير مصرح لك بعرض بيانات هذا المعسكر.';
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
    coalesce(s.study_day, ((s.started_at at time zone 'Africa/Cairo' - interval '5 hours')::date)),
    coalesce(p.full_name, 'طالبة')::text
  from public.study_sessions s
  join public.profiles p on p.id = s.student_id
  where s.camp_id = p_camp_id
    and exists (
      select 1 from public.camp_memberships m
      where m.camp_id = p_camp_id
        and m.student_id = s.student_id
        and m.status = 'active'
    )
  order by s.started_at desc;
end;
$$;

revoke all on function public.get_camp_public_study_sessions(uuid) from public, anon;
grant execute on function public.get_camp_public_study_sessions(uuid) to authenticated;

-- 3) غرفة المذاكرة: ترجع الجلسات النشطة ذات النبضة الحديثة فقط.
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

  if not public.is_doctor() and not exists (
    select 1 from public.camp_memberships m
    where m.camp_id = p_camp_id
      and m.student_id = auth.uid()
      and m.status = 'active'
  ) then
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
    coalesce(s.study_day, ((s.started_at at time zone 'Africa/Cairo' - interval '5 hours')::date)),
    coalesce(p.full_name, 'طالبة')::text
  from public.study_sessions s
  join public.profiles p on p.id = s.student_id
  where s.camp_id = p_camp_id
    and s.status = 'active'
    and s.ended_at is null
    and s.started_at <= clock_timestamp()
    and s.started_at > clock_timestamp() - interval '5 hours'
    and coalesce(s.last_ping_at, s.started_at) >= clock_timestamp() - interval '2 minutes'
    and exists (
      select 1 from public.camp_memberships m
      where m.camp_id = p_camp_id
        and m.student_id = s.student_id
        and m.status = 'active'
    )
  order by s.started_at desc;
end;
$$;

revoke all on function public.get_camp_active_study_sessions(uuid) from public, anon;
grant execute on function public.get_camp_active_study_sessions(uuid) to authenticated;

-- 4) بدء جلسة ذري: يقفل أي جلسة قديمة مفتوحة للطالبة ثم ينشئ جلسة واحدة جديدة.
-- قفل الصف/المستخدم يمنع ضغطات متزامنة من فتح جلستين.
create or replace function public.start_camp_study_session(
  p_camp_id uuid,
  p_task_id uuid default null,
  p_subject text default null,
  p_session_note text default null
)
returns table (session_id uuid, started_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_student_id uuid;
  v_task public.tasks%rowtype;
  v_new_session_id uuid;
  v_new_started_at timestamptz;
begin
  v_student_id := auth.uid();
  if v_student_id is null then raise exception 'يجب تسجيل الدخول أولاً.'; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_student_id::text, 0));

  if not exists (
    select 1 from public.camp_memberships m
    where m.camp_id = p_camp_id
      and m.student_id = v_student_id
      and m.status = 'active'
  ) then
    raise exception 'العضوية غير مفعلة في هذا المعسكر.';
  end if;

  if p_task_id is not null then
    select * into v_task from public.tasks t
    where t.id = p_task_id and t.camp_id = p_camp_id
      and (t.student_id is null or t.student_id = v_student_id);
    if not found then raise exception 'المهمة غير موجودة أو غير مرتبطة بحسابك.'; end if;
    if coalesce(v_task.completed, false) then raise exception 'لا يمكن تشغيل مؤقت لمهمة مكتملة.'; end if;
  end if;

  -- إغلاق أي جلسات سابقة مفتوحة وفق توقيت قاعدة البيانات.
  update public.study_sessions s
  set status = 'completed',
      ended_at = clock_timestamp(),
      last_ping_at = clock_timestamp()
  where s.student_id = v_student_id
    and s.status = 'active'
    and s.ended_at is null
    and coalesce(s.approval_status, 'pending') not in ('approved', 'rejected');

  insert into public.study_sessions (
    camp_id, student_id, task_id, subject, focus_minutes, status,
    started_at, ended_at, study_day, last_ping_at, session_note
  )
  values (
    p_camp_id, v_student_id, p_task_id, coalesce(nullif(trim(p_subject), ''), 'مهمة شخصية'),
    0, 'active', clock_timestamp(), null,
    ((clock_timestamp() at time zone 'Africa/Cairo' - interval '5 hours')::date),
    clock_timestamp(), coalesce(nullif(trim(p_session_note), ''), 'جلسة مذاكرة')
  )
  returning id, started_at into v_new_session_id, v_new_started_at;
  session_id := v_new_session_id;
  started_at := v_new_started_at;
  return next;
end;
$$;

revoke all on function public.start_camp_study_session(uuid, uuid, text, text) from public, anon;
grant execute on function public.start_camp_study_session(uuid, uuid, text, text) to authenticated;

-- 5) نبضة الخادم: تحفظ آخر نشاط وتحسب الدقائق من started_at على قاعدة البيانات نفسها.
create or replace function public.heartbeat_camp_study_session(p_session_id uuid)
returns table (focus_minutes integer, last_ping_at timestamptz, is_active boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_session public.study_sessions%rowtype;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً.'; end if;

  select * into v_session
  from public.study_sessions s
  where s.id = p_session_id
    and s.student_id = auth.uid()
  for update;

  if not found then raise exception 'جلسة المذاكرة غير موجودة أو غير مملوكة لهذا الحساب.'; end if;

  if v_session.status <> 'active' or v_session.ended_at is not null then
    return query select
      least(300, greatest(0, coalesce(v_session.focus_minutes, 0)))::integer,
      coalesce(v_session.last_ping_at, v_session.ended_at, v_session.started_at),
      false;
    return;
  end if;

  update public.study_sessions
  set status = 'active',
      ended_at = null,
      last_ping_at = clock_timestamp(),
      focus_minutes = least(
        300,
        greatest(0, floor(extract(epoch from (clock_timestamp() - started_at)) / 60)::integer)
      )
  where id = p_session_id;

  return query
  select least(300, greatest(0, coalesce(s.focus_minutes, 0)))::integer,
         s.last_ping_at,
         (s.status = 'active' and s.ended_at is null)
  from public.study_sessions s where s.id = p_session_id;
end;
$$;

revoke all on function public.heartbeat_camp_study_session(uuid) from public, anon;
grant execute on function public.heartbeat_camp_study_session(uuid) to authenticated;

-- 6) إنهاء الجلسة من توقيت قاعدة البيانات، وإرجاع الدقائق المحفوظة.
create or replace function public.finish_camp_study_session(p_session_id uuid)
returns table (focus_minutes integer, ended_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_session public.study_sessions%rowtype;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً.'; end if;

  select * into v_session
  from public.study_sessions s
  where s.id = p_session_id
    and s.student_id = auth.uid()
  for update;

  if not found then raise exception 'جلسة المذاكرة غير موجودة أو غير مملوكة لهذا الحساب.'; end if;

  if v_session.status = 'active' and v_session.ended_at is null then
    update public.study_sessions
    set status = 'completed',
        ended_at = clock_timestamp(),
        last_ping_at = clock_timestamp(),
        focus_minutes = least(
          300,
          greatest(0, floor(extract(epoch from (clock_timestamp() - started_at)) / 60)::integer)
        )
    where id = p_session_id
    returning * into v_session;
  end if;

  return query
  select least(300, greatest(0, coalesce(v_session.focus_minutes, 0)))::integer,
         coalesce(v_session.ended_at, v_session.last_ping_at, v_session.started_at);
end;
$$;

revoke all on function public.finish_camp_study_session(uuid) from public, anon;
grant execute on function public.finish_camp_study_session(uuid) to authenticated;

-- 7) ترتيب موحد: النقاط تراكمية من سجل النقاط + النقاط اليدوية + نقاط العبادات اليومية.
-- ساعات المذاكرة من الجلسات الفعلية، مع fallback للمهام القديمة التي لا تملك أي جلسة.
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
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً.'; end if;

  if not public.is_doctor() and not exists (
    select 1 from public.camp_memberships m
    where m.camp_id = p_camp_id
      and m.student_id = auth.uid()
      and m.status = 'active'
  ) then
    raise exception 'غير مصرح لك بعرض ترتيب هذا المعسكر.';
  end if;

  return query
  with active_members as (
    select m.student_id, p.full_name
    from public.camp_memberships m
    join public.profiles p on p.id = m.student_id
    where m.camp_id = p_camp_id and m.status = 'active'
  ),
  point_rows as (
    select l.student_id, coalesce(l.points, 0)::bigint as points
    from public.points_ledger l where l.camp_id = p_camp_id
    union all
    select b.student_id, coalesce(b.points, 0)::bigint
    from public.bonus_points b where b.camp_id = p_camp_id
    union all
    select i.student_id, coalesce(i.cumulative_points, 0)::bigint
    from public.ibadah_logs i
    where i.camp_id = p_camp_id
       or (i.camp_id is null and exists (
         select 1 from active_members am where am.student_id = i.student_id
       ))
  ),
  points as (
    select pr.student_id, coalesce(sum(pr.points), 0)::bigint as total_points
    from point_rows pr group by pr.student_id
  ),
  approved as (
    select ts.student_id, count(*)::bigint as approved_tasks
    from public.task_submissions ts
    join public.tasks t on t.id = ts.task_id
    where t.camp_id = p_camp_id and ts.status = 'approved'
    group by ts.student_id
  ),
  session_focus as (
    select ss.student_id,
      coalesce(sum(
        case
          when ss.started_at is null then least(300, greatest(0, coalesce(ss.focus_minutes, 0)))
          when ss.ended_at is not null then least(
            300,
            greatest(0, floor(extract(epoch from (
              least(ss.ended_at, ss.started_at + interval '5 hours') - ss.started_at
            )) / 60)::integer)
          )
          when ss.status = 'active' then least(
            300,
            greatest(0, floor(extract(epoch from (
              least(now(), ss.started_at + interval '5 hours') - ss.started_at
            )) / 60)::integer)
          )
          else least(300, greatest(0, coalesce(ss.focus_minutes, 0)))
        end
      ), 0)::bigint as minutes
    from public.study_sessions ss
    where ss.camp_id = p_camp_id
    group by ss.student_id
  ),
  legacy_task_focus as (
    select t.student_id,
      coalesce(sum(least(300, greatest(0, coalesce(t.time_spent, 0)))), 0)::bigint as minutes
    from public.tasks t
    where t.camp_id = p_camp_id
      and t.student_id is not null
      and not exists (
        select 1 from public.study_sessions ss
        where ss.task_id = t.id and ss.camp_id = p_camp_id
      )
    group by t.student_id
  ),
  focus as (
    select am.student_id,
      (coalesce(sf.minutes, 0) + coalesce(tf.minutes, 0))::bigint as focus_minutes
    from active_members am
    left join session_focus sf on sf.student_id = am.student_id
    left join legacy_task_focus tf on tf.student_id = am.student_id
  ),
  combined as (
    select
      am.student_id,
      am.full_name,
      coalesce(pt.total_points, 0)::bigint as total_points,
      coalesce(ap.approved_tasks, 0)::bigint as approved_tasks,
      coalesce(f.focus_minutes, 0)::bigint as focus_minutes
    from active_members am
    left join points pt on pt.student_id = am.student_id
    left join approved ap on ap.student_id = am.student_id
    left join focus f on f.student_id = am.student_id
  )
  select
    c.student_id,
    c.full_name,
    c.total_points,
    c.approved_tasks,
    c.focus_minutes,
    dense_rank() over (
      order by c.total_points desc, c.approved_tasks desc, c.focus_minutes desc
    ) as rank_position
  from combined c
  order by rank_position, c.full_name;
end;
$$;

revoke all on function public.get_camp_leaderboard(uuid) from public, anon;
grant execute on function public.get_camp_leaderboard(uuid) to authenticated;

commit;

-- فحوصات بعد التنفيذ:
-- select count(*) as active_sessions
-- from public.study_sessions
-- where status = 'active' and ended_at is null
--   and coalesce(last_ping_at, started_at) >= now() - interval '2 minutes';
--
-- select * from public.get_camp_leaderboard('ضع-معرف-المعسكر-هنا'::uuid);
