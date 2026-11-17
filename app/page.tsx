"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { supabase } from "../lib/supabase";

type Profile = { id:string; full_name:string; role:"student"|"doctor" };
type Camp = { id:string; name:string; description?:string; starts_on?:string; ends_on?:string; status:string; capacity:number };
type Row = Record<string, any>;

const today = () => new Date().toISOString().slice(0,10);
const dateTime = (d?:string) => d ? new Date(d).toLocaleString("ar-EG",{dateStyle:"medium",timeStyle:"short"}) : "غير محدد";

export default function Home() {
  const [session,setSession] = useState<any>(null);
  const [profile,setProfile] = useState<Profile|null>(null);
  const [camp,setCamp] = useState<Camp|null>(null);
  const [membership,setMembership] = useState<Row|null>(null);
  const [tab,setTab] = useState("home");
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [name,setName] = useState("");
  const [mode,setMode] = useState<"login"|"signup">("login");
  const [tasks,setTasks] = useState<Row[]>([]);
  const [submissions,setSubmissions] = useState<Row[]>([]);
  const [members,setMembers] = useState<Row[]>([]);
  const [leaderboard,setLeaderboard] = useState<Row[]>([]);
  const [sessions,setSessions] = useState<Row[]>([]);
  const [liveSessions,setLiveSessions] = useState<Row[]>([]);
  const [announcements,setAnnouncements] = useState<Row[]>([]);
  const [schedules,setSchedules] = useState<Row[]>([]);
  const [notes,setNotes] = useState<Row[]>([]);
  const [tests,setTests] = useState<Row[]>([]);
  const [testResults,setTestResults] = useState<Row[]>([]);
  const [reports,setReports] = useState<Row[]>([]);
  const [taskTitle,setTaskTitle] = useState("");
  const [taskSubject,setTaskSubject] = useState("");
  const [taskPoints,setTaskPoints] = useState("10");
  const [taskDay,setTaskDay] = useState("1");
  const [announceTitle,setAnnounceTitle] = useState("");
  const [announceBody,setAnnounceBody] = useState("");
  const [manualPoints,setManualPoints] = useState("5");
  const [manualReason,setManualReason] = useState("");
  const [selectedStudent,setSelectedStudent] = useState("");
  const [privateNote,setPrivateNote] = useState("");
  const [sessionSubject,setSessionSubject] = useState("");
  const [sessionMinutes,setSessionMinutes] = useState("50");
  const [sessionNote,setSessionNote] = useState("");
  const [timerSeconds,setTimerSeconds] = useState(25*60);
  const [timerRunning,setTimerRunning] = useState(false);
  const [scheduleTitle,setScheduleTitle] = useState("");
  const [scheduleSubject,setScheduleSubject] = useState("");
  const [scheduleAt,setScheduleAt] = useState("");
  const [testTitle,setTestTitle] = useState("");
  const [testSubject,setTestSubject] = useState("");
  const [testTotal,setTestTotal] = useState("100");
  const [testDate,setTestDate] = useState("");
  const [resultTest,setResultTest] = useState("");
  const [resultScore,setResultScore] = useState("");
  const [resultFeedback,setResultFeedback] = useState("");
  const [reportTitle,setReportTitle] = useState("");
  const [reportSummary,setReportSummary] = useState("");
  const [reportType,setReportType] = useState<"daily"|"weekly"|"final"|"custom">("weekly");

  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    supabase.auth.getSession().then(({data}) => {
      setSession(data.session);
      if (data.session) void loadAll(data.session.user.id);
      else setLoading(false);
    });
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event,s) => {
      setSession(s);
      if (s) void loadAll(s.user.id);
      else { setProfile(null); setCamp(null); setMembership(null); setLoading(false); }
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => setTimerSeconds(s => {
      if (s <= 1) { setTimerRunning(false); return 0; }
      return s-1;
    }),1000);
    return () => window.clearInterval(id);
  },[timerRunning]);

  async function loadAll(userId:string) {
    if (!supabase) return;
    setLoading(true); setMessage("");
    const p = await supabase.from("profiles").select("*").eq("id",userId).maybeSingle();
    if (p.error) setMessage("تعذر قراءة الملف الشخصي: "+p.error.message);
    setProfile(p.data as Profile|null);
    const c = await supabase.from("camps").select("*").order("created_at",{ascending:false}).limit(1).maybeSingle();
    if (c.data) setCamp(c.data as Camp);
    if (c.data && p.data?.role === "student") {
      const m = await supabase.from("camp_memberships").select("*").eq("camp_id",c.data.id).eq("student_id",userId).maybeSingle();
      setMembership(m.data);
    }
    if (c.data) {
      const [t,a,sc,lb,ts] = await Promise.all([
        supabase.from("tasks").select("*").eq("camp_id",c.data.id).eq("is_active",true).order("day_number"),
        supabase.from("announcements").select("*").eq("is_published",true).or(`camp_id.eq.${c.data.id},camp_id.is.null`).order("created_at",{ascending:false}).limit(10),
        supabase.from("study_schedules").select("*").eq("camp_id",c.data.id).order("starts_at"),
        supabase.rpc("get_camp_leaderboard",{p_camp_id:c.data.id}),
        supabase.from("tests").select("*").eq("camp_id",c.data.id).order("test_date",{ascending:false})
      ]);
      setTasks(t.data||[]); setAnnouncements(a.data||[]); setSchedules(sc.data||[]); setLeaderboard(lb.data||[]); setTests(ts.data||[]);
      
      // جلسات الطالب الشخصية
      const ss = await supabase.from("study_sessions").select("*").eq("camp_id",c.data.id).eq("student_id",userId).order("started_at",{ascending:false}).limit(10);
      setSessions(ss.data||[]);

      // جلسات غرفة المذاكرة الحية لكل الطلاب في المعسكر
      const live = await supabase
        .from("study_sessions")
        .select("*, student:profiles!study_sessions_student_id_fkey(full_name)")
        .eq("camp_id", c.data.id)
        .order("started_at", { ascending: false })
        .limit(30);
      setLiveSessions(live.data || []);

      if (p.data?.role === "doctor") {
        const [m,subs] = await Promise.all([
          supabase.from("camp_memberships").select("*, student:profiles!camp_memberships_student_id_fkey(id,full_name)").eq("camp_id",c.data.id).order("joined_at",{ascending:false}),
          supabase.from("task_submissions").select("*, task:tasks!task_submissions_task_id_fkey(title,subject,points), student:profiles!task_submissions_student_id_fkey(full_name)").order("submitted_at",{ascending:false}).limit(100)
        ]);
        setMembers(m.data||[]); setSubmissions(subs.data||[]);
        const [tr,rp] = await Promise.all([
          supabase.from("test_results").select("*, test:tests(title,subject,total_score), student:profiles!test_results_student_id_fkey(full_name)").order("recorded_at",{ascending:false}).limit(150),
          supabase.from("student_reports").select("*, student:profiles!student_reports_student_id_fkey(full_name)").eq("camp_id",c.data.id).order("created_at",{ascending:false}).limit(100)
        ]);
        setTestResults(tr.data||[]); setReports(rp.data||[]);
      } else {
        const mine = await supabase.from("task_submissions").select("*").eq("student_id",userId);
        setSubmissions(mine.data||[]);
        const [tr,rp] = await Promise.all([
          supabase.from("test_results").select("*, test:tests(title,subject,total_score)").eq("student_id",userId).order("recorded_at",{ascending:false}),
          supabase.from("student_reports").select("*").eq("student_id",userId).order("created_at",{ascending:false})
        ]);
        setTestResults(tr.data||[]); setReports(rp.data||[]);
      }
    }
    setLoading(false);
  }

  async function authSubmit(e:FormEvent) {
    e.preventDefault();
    if (!supabase) { setMessage("إعدادات Supabase غير مكتملة. راجعي متغيرات البيئة في Vercel."); return; }
    setBusy(true); setMessage("");
    try {
      if (mode==="signup") {
        const {error} = await supabase.auth.signUp({email,password,options:{data:{full_name:name}}});
        if (error) throw error;
        setMessage("وصل طلب إنشاء الحساب. سجّلي الدخول بعد تأكيد البريد إذا طُلب منك ذلك، ثم أرسلي طلب الانضمام للمعسكر.");
        setMode("login");
      } else {
        const {error} = await supabase.auth.signInWithPassword({email,password});
        if (error) throw error;
      }
    } catch(e:any) { setMessage(e.message||"حدث خطأ، راجعي البيانات."); }
    finally { setBusy(false); }
  }

  async function logout() { await supabase?.auth.signOut(); setSession(null); setProfile(null); }
  async function refresh() { if(session) await loadAll(session.user.id); }
  async function act(fn:()=>Promise<any>,success:string) {
    setBusy(true); setMessage("");
    try { const r=await fn(); if(r?.error) throw r.error; setMessage(success); await refresh(); }
    catch(e:any) { setMessage(e.message||"تعذر تنفيذ العملية."); }
    finally { setBusy(false); }
  }

  async function applyToCamp() {
    if (!supabase || !camp || !session) return;
    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabase.rpc("request_camp_join", {
        p_camp_id: camp.id,
        p_application_note: null,
      });
      if (error) throw error;
      setMessage("تم إرسال طلب الانضمام بنجاح. انتظري موافقة الدكتور.");
      await refresh();
    } catch (e: any) {
      setMessage(e.message || "تعذر إرسال الطلب. حاولي مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  async function createTask(e:FormEvent) {
    e.preventDefault(); 
    if(!supabase||!camp||!session) return;
    const { error } = await supabase
      .from("tasks")
      .insert([
        {
          camp_id: camp.id,
          title: taskTitle,
          subject: taskSubject || null,
          points: Number(taskPoints) || 10,
          day_number: Number(taskDay) || 1,
          is_active: true
        }
      ]);
    if (error) {
      console.error("خطأ في الإضافة:", error.message);
      setMessage("خطأ في إضافة المهمة: " + error.message);
      return;
    }
    setMessage("تمت إضافة المهمة بنجاح.");
    setTaskTitle(""); setTaskSubject("");
    await refresh();
  }

  async function submitTask(taskId: string) {
    if (!supabase || !session) return;
    await act(async () => supabase!.from("task_submissions").upsert({ task_id: taskId, student_id: session.user.id, status: "submitted", student_note: "جارٍ المراجعة" }), "تم تسليم المهمة بنجاح");
  }

  async function reviewSubmission(id: string, status: "approved" | "rejected") {
    if (!supabase || !session) return;
    await act(async () => supabase!.from("task_submissions").update({ status, reviewed_by: session.user.id, reviewed_at: new Date().toISOString() }).eq("id", id), "تم تحديث حالة التسليم");
  }

  async function reviewMember(id: string, status: "active" | "rejected")  {
    if(!supabase) return;
    await act(async () => supabase!.from("camp_memberships").update({ status }).eq("id", id), status === "active" ? "تم قبول الطالب." : "تم رفض الطلب.");
  }

  async function publishAnnouncement(e:FormEvent) {
    e.preventDefault(); if(!supabase||!camp||!session) return;
    await act(async () => supabase!.from("announcements").insert({ camp_id: camp.id, title: announceTitle, body: announceBody, is_published: true, published_by: session.user.id }), "تم نشر الإعلان بنجاح.");
    setAnnounceTitle(""); setAnnounceBody("");
  }

  async function addPoints(e:FormEvent) {
    e.preventDefault(); if(!supabase||!camp||!session||!selectedStudent) return;
    await act(async()=>supabase!.from("points_ledger").insert({camp_id:camp.id,student_id:selectedStudent,points:Number(manualPoints),reason:manualReason,source_type:Number(manualPoints)<0?"penalty":"manual",created_by:session.user.id}),"تم تسجيل النقاط.");
    setManualReason("");
  }

  async function saveNote(e:FormEvent) {
    e.preventDefault(); if(!supabase||!session||!selectedStudent) return;
    await act(async()=>supabase!.from("student_private_notes").insert({student_id:selectedStudent,doctor_id:session.user.id,note:privateNote}),"تم حفظ الملاحظة الخاصة.");
    setPrivateNote("");
  }

  async function saveSession() {
    if(!supabase||!camp||!session) return;
    const mins=Number(sessionMinutes)||0;
    await act(async()=>supabase!.from("study_sessions").insert({camp_id:camp.id,student_id:session.user.id,subject:sessionSubject||null,started_at:new Date(Date.now()-mins*60000).toISOString(),ended_at:new Date().toISOString(),focus_minutes:mins,session_note:sessionNote||null}),"تم تسجيل جلسة المذاكرة.");
    setSessionNote("");
  }

  async function addSchedule(e:FormEvent) {
    e.preventDefault(); if(!supabase||!camp||!session) return;
    await act(async()=>supabase!.from("study_schedules").insert({camp_id:camp.id,title:scheduleTitle,subject:scheduleSubject||null,starts_at:scheduleAt?new Date(scheduleAt).toISOString():null,created_by:session.user.id}),"تمت إضافة الموعد.");
    setScheduleTitle(""); setScheduleSubject(""); setScheduleAt("");
  }

  async function createTest(e:FormEvent) {
    e.preventDefault(); if(!supabase||!camp||!session) return;
    await act(async()=>supabase!.from("tests").insert({camp_id:camp.id,title:testTitle,subject:testSubject||null,total_score:Number(testTotal)||100,test_date:testDate?new Date(testDate).toISOString():null,created_by:session.user.id}),"تم إنشاء الاختبار.");
    setTestTitle(""); setTestSubject(""); setTestDate("");
  }

  async function saveTestResult(e:FormEvent) {
    e.preventDefault(); if(!supabase||!session||!resultTest||!selectedStudent) return;
    await act(async()=>supabase!.from("test_results").upsert({test_id:resultTest,student_id:selectedStudent,score:Number(resultScore),doctor_feedback:resultFeedback||null,recorded_by:session.user.id},{onConflict:"test_id,student_id"}),"تم حفظ نتيجة الاختبار.");
    setResultScore(""); setResultFeedback("");
  }

  async function createReport(e:FormEvent) {
    e.preventDefault(); if(!supabase||!camp||!session||!selectedStudent) return;
    await act(async()=>supabase!.from("student_reports").insert({camp_id:camp.id,student_id:selectedStudent,report_type:reportType,title:reportTitle,summary:reportSummary,created_by:session.user.id,metrics:{}}),"تم حفظ التقرير.");
    setReportTitle(""); setReportSummary("");
  }

  const isDoctor = profile?.role==="doctor";
  const activeMember = isDoctor || membership?.status==="active";
  const pending = membership?.status==="pending";
  const mySub = (id:string) => submissions.find(s=>s.task_id===id);
  const myPoints = useMemo(()=>leaderboard.find(x=>x.student_id===session?.user?.id)?.total_points ?? 0,[leaderboard,session]);
  const fmtTimer = `${String(Math.floor(timerSeconds/60)).padStart(2,"0")}:${String(timerSeconds%60).padStart(2,"0")}`;

  // تجميع الدقائق لكل طالب اليوم في غرفة المذاكرة
  const todayStats = useMemo(() => {
    const todayStr = today();
    const map: Record<string, { name: string; totalMins: number; lastSubject: string; lastTime: string }> = {};
    liveSessions.forEach(s => {
      if (s.started_at && s.started_at.startsWith(todayStr)) {
        const uid = s.student_id;
        if (!map[uid]) {
          map[uid] = {
            name: s.student?.full_name || "طالب بالمعسكر",
            totalMins: 0,
            lastSubject: s.subject || "مذاكرة عامة",
            lastTime: s.started_at
          };
        }
        map[uid].totalMins += (Number(s.focus_minutes) || 0);
      }
    });
    return Object.entries(map).sort((a, b) => b[1].totalMins - a[1].totalMins);
  }, [liveSessions]);

  return (
    <main className="appShell">
      {!supabase ? (
        <section className="auth card">
          <h1>المنصة جاهزة للربط</h1>
          <p>أضيفي رابط Supabase والمفتاح العام في متغيرات البيئة داخل Vercel، ثم أعيدي النشر.</p>
          <code>NEXT_PUBLIC_SUPABASE_URL</code>
          <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>
        </section>
      ) : !session ? (
        <section className="auth card">
          <div className="eyebrow">رحلة 40 يومًا من الالتزام والإنجاز</div>
          <h1>كل يوم فرصة<br/><em>لإنجاز جديد.</em></h1>
          <p className="muted">منصة متابعة ومذاكرة وتحدي، تجمع الطالب والدكتور في مكان واحد.</p>
          <div className="switch">
            <button className={mode==="login"?"chosen":""} onClick={()=>{setMode("login");setMessage("");}}>تسجيل الدخول</button>
            <button className={mode==="signup"?"chosen":""} onClick={()=>{setMode("signup");setMessage("");}}>طلب حساب طالب</button>
          </div>
          <form onSubmit={authSubmit} className="form">
            {mode==="signup"&&<label>الاسم بالكامل<input value={name} onChange={e=>setName(e.target.value)} required placeholder="اكتبي الاسم" /></label>}
            <label>البريد الإلكتروني<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="البريد الإلكتروني" /></label>
            <label>كلمة المرور<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={6} placeholder="6 أحرف على الأقل" /></label>
            <button className="primary" disabled={busy}>{busy?"جارٍ التنفيذ...":mode==="login"?"دخول":"إرسال طلب إنشاء الحساب"}</button>
          </form>
          {message&&<Notice>{message}</Notice>}
          <p className="tiny">كل طلبات الانضمام للمعسكر تحتاج موافقة الدكتور.</p>
        </section>
      ) : loading ? (
        <section className="card"><p>جارٍ تحميل بيانات المعسكر...</p></section>
      ) : !profile ? (
        <section className="card">
          <h2>الحساب غير مكتمل</h2>
          <p>لم نعثر على ملف الحساب في قاعدة البيانات. راجعي إعدادات قاعدة البيانات.</p>
          {message&&<Notice>{message}</Notice>}
          <button onClick={logout}>تسجيل الخروج</button>
        </section>
      ) : (
        <>
          <aside className="sidebar">
            <Brand compact/>
            <div className="userbox">
              <div className="avatar">{profile.full_name?.slice(0,1)||"م"}</div>
              <div><b>{profile.full_name}</b><small>{isDoctor?"إدارة المعسكر":"حساب طالب"}</small></div>
            </div>
            <nav>
              {(isDoctor?[
                ["home","الرئيسية"],
                ["requests","طلبات الانضمام"],
                ["tasks","إدارة المهام"],
                ["reviews","مراجعة الإنجازات"],
                ["students","الطلاب والنقاط"],
                ["live_room","غرفة المذاكرة 🔥"],
                ["schedule","الجداول والجلسات"],
                ["tests","الاختبارات والتقارير"],
                ["announcements","الإعلانات"]
              ]:[
                ["home","لوحتي"],
                ["tasks","مهامي"],
                ["study","جلسة مذاكرة"],
                ["live_room","غرفة المذاكرة 🔥"],
                ["schedule","جدولي"],
                ["leaderboard","الترتيب"],
                ["tests","اختباراتي وتقاريري"],
                ["announcements","الإعلانات"]
              ]).map(([id,label])=><button key={id} className={tab===id?"navActive":""} onClick={()=>setTab(id)}>{label}</button>)}
            </nav>
            <button className="logout" onClick={logout}>تسجيل الخروج</button>
          </aside>

          <section className="content">
            <header className="pageHead">
              <div>
                <div className="eyebrow">40 DAYS CAMP</div>
                <h1>{isDoctor?"لوحة إدارة المعسكر":"مساحتك داخل المعسكر"}</h1>
                <p className="muted">{camp?.name||"بانتظار إعداد المعسكر"} · {today()}</p>
              </div>
              <button className="soft" onClick={refresh}>تحديث البيانات ↻</button>
            </header>

            {message&&<Notice>{message}</Notice>}

            {!camp ? (
              <section className="card">
                <h2>لم يتم إنشاء المعسكر بعد</h2>
                <p>يحتاج الدكتور إلى تشغيل المعسكر من قاعدة البيانات أولًا. تواصلي مع مسؤول إعداد المشروع.</p>
              </section>
            ) : !isDoctor && !activeMember ? (
              <section className="card pendingCard">
                <div className="bigIcon">⌛</div>
                <h2>{pending?"طلبك قيد المراجعة":"أهلًا بيك في 40 DAYS CAMP"}</h2>
                <p>{pending?"استلمنا طلبك، والدكتور هيشوفه ويوافق عليه. هتظهر مهامك بمجرد قبولك.":membership?.status==="rejected"?"لم تتم الموافقة على طلبك حاليًا. يمكنك التواصل مع الدكتور.":"حسابك جاهز. أرسلي طلب الانضمام للمعسكر وانتظري موافقة الدكتور."}</p>
                {!pending&&<button className="primary" onClick={applyToCamp}>إرسال طلب الانضمام</button>}
              </section>
            ) : (
              <>
                {tab==="home" && (
                  <>
                    <div className="stats">
                      <Stat label="المهام المتاحة" value={tasks.length}/>
                      <Stat label="إنجازاتي المعتمدة" value={submissions.filter(s=>s.status==="approved").length}/>
                      <Stat label="نقاطي" value={isDoctor?members.filter(m=>m.status==="active").length:myPoints}/>
                      <Stat label="أيام المعسكر" value="40"/>
                    </div>
                    {isDoctor ? (
                      <div className="grid2">
                        <section className="card">
                          <h3>طلبات تنتظر موافقتك</h3>
                          <b className="number">{members.filter(m=>m.status==="pending").length}</b>
                          <button className="textBtn" onClick={()=>setTab("requests")}>مراجعة الطلبات ←</button>
                        </section>
                        <section className="card">
                          <h3>إنجازات تنتظر المراجعة</h3>
                          <b className="number">{submissions.filter(s=>s.status==="submitted").length}</b>
                          <button className="textBtn" onClick={()=>setTab("reviews")}>مراجعة الإنجازات ←</button>
                        </section>
                      </div>
                    ) : (
                      <>
                        <div className="card">
                          <h3>ابدأ يومك بخطوة</h3>
                          <p className="muted">اختار مهمة، نفذها، وابعت إنجازك للدكتور عشان تعتمد وتكسب نقاطك.</p>
                          <div className="actions">
                            <button className="primary" onClick={()=>setTab("tasks")}>عرض مهامي</button>
                            <button className="soft" onClick={()=>setTab("live_room")}>دخول غرفة المذاكرة 🔥</button>
                          </div>
                        </div>
                        <div className="card">
                          <h3>آخر الإعلانات</h3>
                          <AnnouncementList items={announcements.slice(0,3)}/>
                        </div>
                      </>
                    )}
                  </>
                )}

                {tab==="live_room" && (
                  <>
                    <section className="card">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                        <div>
                          <h2>🔥 غرفة المذاكرة الحية</h2>
                          <p className="muted">شوفي إنجاز زمايلك النهارده ووصلوا لكام ساعة عشان تتشجعي معاهم!</p>
                        </div>
                        <div style={{ background: "#f0fdf4", color: "#15803d", padding: "8px 14px", borderRadius: "10px", fontWeight: "bold", border: "1px solid #bbf7d0" }}>
                          👥 يذاكر اليوم: {todayStats.length} {todayStats.length === 1 ? "طالب" : "طلاب"}
                        </div>
                      </div>

                      {todayStats.length === 0 ? (
                        <Empty>مفيش حد سجل جلسات النهارده لسه.. كوني أول واحدة تبدأ وتفتح التحدي من تبويب (جلسة مذاكرة)!</Empty>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginTop: "16px" }}>
                          {todayStats.map(([uid, info], idx) => {
                            const hours = (info.totalMins / 60).toFixed(1);
                            return (
                              <div className="listrow" key={uid} style={{ alignItems: "center" }}>
                                <div>
                                  <b>{idx === 0 ? "👑 " : "⚡ "}{info.name}</b>
                                  <small>آخر مادة: {info.lastSubject} · آخر نشاط: {dateTime(info.lastTime)}</small>
                                </div>
                                <div style={{ textAlign: "left" }}>
                                  <span className="points">
                                    ⏳ {info.totalMins} دقيقة ({hours} ساعة)
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>

                    <section className="card">
                      <h3>آخر الجلسات المسجلة في المعسكر</h3>
                      {liveSessions.length === 0 ? (
                        <Empty>لا توجد جلسات مسجلة بعد.</Empty>
                      ) : (
                        liveSessions.slice(0, 15).map(s => (
                          <div className="listrow" key={s.id}>
                            <div>
                              <b>{s.student?.full_name || "طالب"}</b>
                              <small>{s.subject || "مذاكرة عامة"} {s.session_note ? `— ${s.session_note}` : ""} · {dateTime(s.started_at)}</small>
                            </div>
                            <strong>+{s.focus_minutes} دقيقة</strong>
                          </div>
                        ))
                      )}
                    </section>
                  </>
                )}

                {tab==="requests" && isDoctor && (
                  <section className="card">
                    <h2>طلبات الانضمام</h2>
                    {members.filter(m=>m.status==="pending").length===0 ? (
                      <Empty>لا توجد طلبات جديدة.</Empty>
                    ) : (
                      members.filter(m=>m.status==="pending").map(m=>(
                        <div className="listrow" key={m.id}>
                          <div><b>{m.student?.full_name||"طالب"}</b><small>تاريخ الطلب: {dateTime(m.joined_at)}</small></div>
                          <div className="actions">
                            <button className="primary small" onClick={()=>reviewMember(m.id,"active")}>قبول</button>
                            <button className="danger small" onClick={()=>reviewMember(m.id,"rejected")}>رفض</button>
                          </div>
                        </div>
                      ))
                    )}
                  </section>
                )}

                {tab==="tasks" && (
                  <>
                    {isDoctor && (
                      <section className="card">
                        <h2>إضافة مهمة جديدة</h2>
                        <form className="form inlineForm" onSubmit={createTask}>
                          <label>اسم المهمة<input value={taskTitle} onChange={e=>setTaskTitle(e.target.value)} required placeholder="مثال: حل واجب الكيمياء"/></label>
                          <label>المادة<input value={taskSubject} onChange={e=>setTaskSubject(e.target.value)} placeholder="المادة"/></label>
                          <div className="rowFields">
                            <label>اليوم<input type="number" min="1" max="40" value={taskDay} onChange={e=>setTaskDay(e.target.value)}/></label>
                            <label>النقاط<input type="number" min="0" value={taskPoints} onChange={e=>setTaskPoints(e.target.value)}/></label>
                          </div>
                          <button className="primary">إضافة المهمة</button>
                        </form>
                      </section>
                    )}
                    <section className="card">
                      <h2>{isDoctor?"المهام المنشورة":"مهامي"}</h2>
                      {tasks.length===0 ? (
                        <Empty>لا توجد مهام مضافة حتى الآن.</Empty>
                      ) : (
                        tasks.map(t=>{
                          const sub=mySub(t.id);
                          return (
                            <div className="task" key={t.id}>
                              <div className="taskTop">
                                <div><b>{t.title}</b><small>{t.subject||"عام"} · اليوم {t.day_number||"—"}</small></div>
                                <span className="points">{t.points} نقطة</span>
                              </div>
                              {t.description&&<p>{t.description}</p>}
                              {isDoctor ? (
                                <small>المهمة متاحة للطلاب المعتمدين.</small>
                              ) : (
                                <div className="taskBottom">
                                  {sub ? (
                                    <span className={"status "+sub.status}>
                                      {sub.status==="approved"?"تم الاعتماد":sub.status==="submitted"?"بانتظار المراجعة":"مرفوض — أعيدي الإرسال"}
                                    </span>
                                  ) : (
                                    <button className="primary small" onClick={()=>submitTask(t.id)}>إرسال الإنجاز</button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </section>
                  </>
                )}

                {tab==="reviews" && isDoctor && (
                  <section className="card">
                    <h2>مراجعة الإنجازات</h2>
                    {submissions.filter(s=>s.status==="submitted").length===0 ? (
                      <Empty>لا توجد إنجازات تنتظر المراجعة.</Empty>
                    ) : (
                      submissions.filter(s=>s.status==="submitted").map(s=>(
                        <div className="listrow" key={s.id}>
                          <div><b>{s.student?.full_name||"طالب"} — {s.task?.title||"مهمة"}</b><small>{s.task?.subject||"عام"} · {dateTime(s.submitted_at)}</small></div>
                          <div className="actions">
                            <button className="primary small" onClick={()=>reviewSubmission(s.id,"approved")}>اعتماد</button>
                            <button className="danger small" onClick={()=>reviewSubmission(s.id,"rejected")}>رفض</button>
                          </div>
                        </div>
                      ))
                    )}
                  </section>
                )}

                {tab==="students" && isDoctor && (
                  <>
                    <section className="card">
                      <h2>الطلاب</h2>
                      {members.filter(m=>m.status==="active").map(m=>(
                        <div className="listrow" key={m.id}>
                          <div><b>{m.student?.full_name||"طالب"}</b><small>حالة الحساب: نشط</small></div>
                          <button className="soft small" onClick={()=>setSelectedStudent(m.student_id)}>اختيار الطالب</button>
                        </div>
                      ))}
                    </section>
                    <section className="card">
                      <h2>إضافة أو خصم نقاط</h2>
                      <form className="form" onSubmit={addPoints}>
                        <label>الطالب
                          <select value={selectedStudent} onChange={e=>setSelectedStudent(e.target.value)} required>
                            <option value="">اختاري طالبًا</option>
                            {members.filter(m=>m.status==="active").map(m=><option key={m.student_id} value={m.student_id}>{m.student?.full_name}</option>)}
                          </select>
                        </label>
                        <label>عدد النقاط (اكتبي رقمًا سالبًا للخصم)<input type="number" value={manualPoints} onChange={e=>setManualPoints(e.target.value)} required/></label>
                        <label>السبب<input value={manualReason} onChange={e=>setManualReason(e.target.value)} required/></label>
                        <button className="primary">حفظ النقاط</button>
                      </form>
                    </section>
                    <section className="card">
                      <h2>ملاحظة خاصة للطالب المحدد</h2>
                      <form className="form" onSubmit={saveNote}>
                        <textarea value={privateNote} onChange={e=>setPrivateNote(e.target.value)} required placeholder="ملاحظة لا يراها إلا الدكتور"/>
                        <button className="primary">حفظ الملاحظة</button>
                      </form>
                    </section>
                  </>
                )}

                {tab==="study" && !isDoctor && (
                  <>
                    <section className="card timerCard">
                      <div className="eyebrow">مؤقت التركيز</div>
                      <div className="timer">{fmtTimer}</div>
                      <div className="actions center">
                        <button className="primary" onClick={()=>setTimerRunning(!timerRunning)}>{timerRunning?"إيقاف مؤقت":"ابدأ التركيز"}</button>
                        <button className="soft" onClick={()=>{setTimerRunning(false);setTimerSeconds(25*60)}}>إعادة 25 دقيقة</button>
                      </div>
                    </section>
                    <section className="card">
                      <h2>تسجيل جلسة مذاكرة</h2>
                      <div className="form">
                        <label>المادة<input value={sessionSubject} onChange={e=>setSessionSubject(e.target.value)} placeholder="المادة"/></label>
                        <label>مدة التركيز بالدقائق<input type="number" min="1" max="1440" value={sessionMinutes} onChange={e=>setSessionMinutes(e.target.value)}/></label>
                        <label>ملاحظة<input value={sessionNote} onChange={e=>setSessionNote(e.target.value)} placeholder="أنجزت إيه؟"/></label>
                        <button className="primary" onClick={saveSession}>حفظ الجلسة</button>
                      </div>
                    </section>
                    <section className="card">
                      <h2>جلساتي الأخيرة</h2>
                      {sessions.map(s=>(
                        <div className="listrow" key={s.id}>
                          <b>{s.subject||"مذاكرة عامة"}</b>
                          <span>{s.focus_minutes} دقيقة</span>
                        </div>
                      ))}
                    </section>
                  </>
                )}

                {tab==="schedule" && (
                  <>
                    {isDoctor && (
                      <section className="card">
                        <h2>إضافة موعد للجدول</h2>
                        <form className="form" onSubmit={addSchedule}>
                          <label>عنوان الموعد<input value={scheduleTitle} onChange={e=>setScheduleTitle(e.target.value)} required/></label>
                          <label>المادة<input value={scheduleSubject} onChange={e=>setScheduleSubject(e.target.value)}/></label>
                          <label>التاريخ والوقت<input type="datetime-local" value={scheduleAt} onChange={e=>setScheduleAt(e.target.value)}/></label>
                          <button className="primary">إضافة الموعد</button>
                        </form>
                      </section>
                    )}
                    <section className="card">
                      <h2>جدول المعسكر</h2>
                      {schedules.length===0 ? <Empty>لم تتم إضافة مواعيد بعد.</Empty> : schedules.map(s=>(
                        <div className="listrow" key={s.id}>
                          <div><b>{s.title}</b><small>{s.subject||"عام"} · {dateTime(s.starts_at)}</small></div>
                        </div>
                      ))}
                    </section>
                  </>
                )}

                {tab==="leaderboard" && !isDoctor && (
                  <section className="card">
                    <h2>ترتيب المعسكر</h2>
                    {leaderboard.map((r,i)=>(
                      <div className="listrow" key={r.student_id}>
                        <b>#{i+1} {r.full_name}</b>
                        <strong>{r.total_points} نقطة</strong>
                      </div>
                    ))}
                  </section>
                )}

                {tab==="tests" && (
                  <>
                    {isDoctor ? (
                      <>
                        <section className="card">
                          <h2>إنشاء اختبار</h2>
                          <form className="form" onSubmit={createTest}>
                            <label>اسم الاختبار<input value={testTitle} onChange={e=>setTestTitle(e.target.value)} required/></label>
                            <label>المادة<input value={testSubject} onChange={e=>setTestSubject(e.target.value)}/></label>
                            <label>الدرجة النهائية<input type="number" min="1" step="0.5" value={testTotal} onChange={e=>setTestTotal(e.target.value)} required/></label>
                            <label>موعد الاختبار<input type="datetime-local" value={testDate} onChange={e=>setTestDate(e.target.value)}/></label>
                            <button className="primary">إنشاء الاختبار</button>
                          </form>
                        </section>
                        <section className="card">
                          <h2>تسجيل نتيجة طالب</h2>
                          <form className="form" onSubmit={saveTestResult}>
                            <label>الطالب
                              <select value={selectedStudent} onChange={e=>setSelectedStudent(e.target.value)} required>
                                <option value="">اختاري طالبًا</option>
                                {members.filter(m=>m.status==="active").map(m=><option key={m.student_id} value={m.student_id}>{m.student?.full_name}</option>)}
                              </select>
                            </label>
                            <label>الاختبار
                              <select value={resultTest} onChange={e=>setResultTest(e.target.value)} required>
                                <option value="">اختاري اختبارًا</option>
                                {tests.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}
                              </select>
                            </label>
                            <label>الدرجة<input type="number" min="0" step="0.5" value={resultScore} onChange={e=>setResultScore(e.target.value)} required/></label>
                            <label>ملاحظات الدكتور<textarea value={resultFeedback} onChange={e=>setResultFeedback(e.target.value)}/></label>
                            <button className="primary">حفظ النتيجة</button>
                          </form>
                        </section>
                        <section className="card">
                          <h2>إعداد تقرير طالب</h2>
                          <form className="form" onSubmit={createReport}>
                            <label>الطالب
                              <select value={selectedStudent} onChange={e=>setSelectedStudent(e.target.value)} required>
                                <option value="">اختاري طالبًا</option>
                                {members.filter(m=>m.status==="active").map(m=><option key={m.student_id} value={m.student_id}>{m.student?.full_name}</option>)}
                              </select>
                            </label>
                            <label>نوع التقرير
                              <select value={reportType} onChange={e=>setReportType(e.target.value as any)}>
                                <option value="daily">يومي</option>
                                <option value="weekly">أسبوعي</option>
                                <option value="final">نهائي</option>
                                <option value="custom">مخصص</option>
                              </select>
                            </label>
                            <label>عنوان التقرير<input value={reportTitle} onChange={e=>setReportTitle(e.target.value)} required/></label>
                            <label>ملخص التقرير<textarea value={reportSummary} onChange={e=>setReportSummary(e.target.value)}/></label>
                            <button className="primary">حفظ التقرير</button>
                          </form>
                        </section>
                        <section className="card">
                          <h2>آخر النتائج</h2>
                          {testResults.length===0 ? <Empty>لا توجد نتائج مسجلة.</Empty> : testResults.map(r=>(
                            <div className="listrow" key={r.id}>
                              <div><b>{r.student?.full_name||"طالب"} — {r.test?.title||"اختبار"}</b><small>{r.test?.subject||"عام"} · {r.doctor_feedback||"لا توجد ملاحظات"}</small></div>
                              <strong>{r.score} / {r.test?.total_score??"—"}</strong>
                            </div>
                          ))}
                        </section>
                        <section className="card">
                          <h2>التقارير المحفوظة</h2>
                          {reports.length===0 ? <Empty>لا توجد تقارير بعد.</Empty> : reports.map(r=>(
                            <div className="listrow" key={r.id}>
                              <div><b>{r.student?.full_name||"طالب"} — {r.title}</b><small>{r.summary||"بدون ملخص"}</small></div>
                              <span>{r.report_type==="weekly"?"أسبوعي":r.report_type==="daily"?"يومي":r.report_type==="final"?"نهائي":"مخصص"}</span>
                            </div>
                          ))}
                        </section>
                      </>
                    ) : (
                      <>
                        <section className="card">
                          <h2>الاختبارات المتاحة</h2>
                          {tests.length===0 ? <Empty>لا توجد اختبارات منشورة حاليًا.</Empty> : tests.map(t=>(
                            <div className="listrow" key={t.id}>
                              <div><b>{t.title}</b><small>{t.subject||"عام"} · الموعد: {dateTime(t.test_date)}</small></div>
                              <strong>{t.total_score} درجة</strong>
                            </div>
                          ))}
                        </section>
                        <section className="card">
                          <h2>نتائجي</h2>
                          {testResults.length===0 ? <Empty>لم تُسجل لك نتائج بعد.</Empty> : testResults.map(r=>(
                            <div className="listrow" key={r.id}>
                              <div><b>{r.test?.title||"اختبار"}</b><small>{r.doctor_feedback||"لا توجد ملاحظات"}</small></div>
                              <strong>{r.score} / {r.test?.total_score??"—"}</strong>
                            </div>
                          ))}
                        </section>
                        <section className="card">
                          <h2>تقاريري</h2>
                          {reports.length===0 ? <Empty>لم تتم إضافة تقارير لك بعد.</Empty> : reports.map(r=>(
                            <article className="announcement" key={r.id}>
                              <b>{r.title}</b>
                              <p>{r.summary}</p>
                            </article>
                          ))}
                        </section>
                      </>
                    )}
                  </>
                )}

                {tab==="announcements" && (
                  <>
                    {isDoctor && (
                      <section className="card">
                        <h2>نشر إعلان</h2>
                        <form className="form" onSubmit={publishAnnouncement}>
                          <label>العنوان<input value={announceTitle} onChange={e=>setAnnounceTitle(e.target.value)} required/></label>
                          <label>التفاصيل<textarea value={announceBody} onChange={e=>setAnnounceBody(e.target.value)} required/></label>
                          <button className="primary">نشر الإعلان</button>
                        </form>
                      </section>
                    )}
                    <section className="card">
                      <h2>إعلانات المعسكر</h2>
                      <AnnouncementList items={announcements}/>
                    </section>
                  </>
                )}
              </>
            )}
          </section>
        </>
      )}
    </main>
  );
}

function Brand({compact=false}:{compact?:boolean}) { 
  return <div className={"brand "+(compact?"compact":"")}><div className="brandMark">40</div><div><b>40 DAYS CAMP</b><small>معسكر الأربعين يومًا</small></div></div>; 
}
function Footer(){return <footer className="footer">40 DAYS CAMP <span>•</span> التزامك اليوم يصنع فرق بكرة</footer>}
function Notice({children}:{children:ReactNode}){return <div className="notice">{children}</div>}
function Empty({children}:{children:ReactNode}){return <div className="empty">{children}</div>}
function Stat({label,value}:{label:string,value:any}){return <div className="stat"><small>{label}</small><b>{value}</b></div>}
function AnnouncementList({items}:{items:Row[]}){return items.length===0?<Empty>لا توجد إعلانات حتى الآن.</Empty>:<div>{items.map(a=><article className="announcement" key={a.id}><b>{a.title}</b><p>{a.body}</p><small>{dateTime(a.published_at||a.created_at)}</small></article>)}</div>}
