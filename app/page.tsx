"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { supabase } from "../lib/supabase";

type Profile = { id: string; full_name: string; role: "student" | "doctor" };
type Camp = { id: string; name: string; description?: string; starts_on?: string; ends_on?: string; status: string; capacity: number };
type Row = Record<string, any>;

const today = () => new Date().toISOString().slice(0, 10);
const dateTime = (d?: string) => d ? new Date(d).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }) : "غير محدد";

export default function Home() {
  const [session, setSession] = useState<any>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [camp, setCamp] = useState<Camp | null>(null);
  const [membership, setMembership] = useState<Row | null>(null);
  const [tab, setTab] = useState("home");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [tasks, setTasks] = useState<Row[]>([]);
  const [submissions, setSubmissions] = useState<Row[]>([]);
  const [members, setMembers] = useState<Row[]>([]);
  const [leaderboard, setLeaderboard] = useState<Row[]>([]);
  const [liveSessions, setLiveSessions] = useState<Row[]>([]);
  const [announcements, setAnnouncements] = useState<Row[]>([]);
  const [schedules, setSchedules] = useState<Row[]>([]);
  const [tests, setTests] = useState<Row[]>([]);
  const [testResults, setTestResults] = useState<Row[]>([]);
  const [reports, setReports] = useState<Row[]>([]);
  
  const [taskTitle, setTaskTitle] = useState("");
  const [taskSubject, setTaskSubject] = useState("");
  const [taskPoints, setTaskPoints] = useState("10");
  const [taskDay, setTaskDay] = useState("1");
  const [announceTitle, setAnnounceTitle] = useState("");
  const [announceBody, setAnnounceBody] = useState("");
  const [manualPoints, setManualPoints] = useState("5");
  const [manualReason, setManualReason] = useState("");
  const [selectedStudent, setSelectedStudent] = useState("");
  const [sessionSubject, setSessionSubject] = useState("");
  const [sessionMinutes, setSessionMinutes] = useState("50");
  const [sessionNote, setSessionNote] = useState("");
  const [timerSeconds, setTimerSeconds] = useState(50 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  const [zenMode, setZenMode] = useState(false);
  const [quoteIndex, setQuoteIndex] = useState(0);
  const [mood, setMood] = useState<"high" | "medium" | "low" | null>(null);
  
  const [ibadah, setIbadah] = useState({
    fajr: false, dhuhr: false, asr: false, maghrib: false, isha: false, azkarSabah: false, azkarMasaa: false, quran: false
  });

  const quotes = [
    "يا بطلة، افتكري إن حلم الطب وأوائل الجمهورية يستاهل كل دقيقة تعب بتتعبيها دلوقتي! 💪✨",
    "مفيش حاجة اسمها متراكمات مستحيلة، قسميها حتت صغيرة وابدئي بأول درس وهتلاقيها بتخلص لوحدها.",
    "الوقت اللي بتقضيه على مكتبك دلوقتي هو اللي هيرفع راسك وراس أهلك يوم النتيجة، كملي! 🚀"
  ];

  useEffect(() => {
    const savedIbadah = localStorage.getItem("qemma_ibadah");
    if (savedIbadah) { try { setIbadah(JSON.parse(savedIbadah)); } catch(e) {} }
  }, []);

  const saveIbadahState = (newState: typeof ibadah) => {
    setIbadah(newState);
    localStorage.setItem("qemma_ibadah", JSON.stringify(newState));
  };

  const toggleIbadahKey = (key: keyof typeof ibadah) => {
    saveIbadahState({ ...ibadah, [key]: !ibadah[key] });
  };

  const basePoints = useMemo(() => leaderboard.find(x => x.student_id === session?.user?.id)?.total_points ?? 0, [leaderboard, session]);
  const ibadahBonus = Object.values(ibadah).filter(Boolean).length * 10;
  const totalPoints = basePoints + ibadahBonus;

  const levelInfo = useMemo(() => {
    if (totalPoints >= 1000) return { title: "المستوى 5: أسطورة أوائل الجمهورية 👑", stage: "🍎🌳✨" };
    if (totalPoints >= 600) return { title: "المستوى 4: دكتورة المستقبل 🩺", stage: "🌳" };
    if (totalPoints >= 300) return { title: "المستوى 3: وحش المذاكرة 🔥", stage: "🌿" };
    if (totalPoints >= 100) return { title: "المستوى 2: مجتهدة وطموحة ⭐", stage: "🌱" };
    return { title: "المستوى 1: بداية الطريق 🌱", stage: "🌰" };
  }, [totalPoints]);

  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session) void loadAll(data.session.user.id);
      else setLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      if (s) void loadAll(s.user.id);
      else { setProfile(null); setCamp(null); setMembership(null); setLoading(false); }
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => setTimerSeconds(s => {
      if (s <= 1) { setTimerRunning(false); alert("عاش يا بطلة! خلصتي جلسة التركيز بنجاح 🎉🌳"); return 0; }
      return s - 1;
    }), 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  async function loadAll(userId: string) {
    if (!supabase) return;
    setLoading(true); setMessage("");
    const p = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
    setProfile(p.data as Profile | null);
    const c = await supabase.from("camps").select("*").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (c.data) setCamp(c.data as Camp);
    if (c.data && p.data?.role === "student") {
      const m = await supabase.from("camp_memberships").select("*").eq("camp_id", c.data.id).eq("student_id", userId).maybeSingle();
      setMembership(m.data);
    }
    if (c.data) {
      const [t, a, sc, lb, ts] = await Promise.all([
        supabase.from("tasks").select("*").eq("camp_id", c.data.id).eq("is_active", true).order("day_number"),
        supabase.from("announcements").select("*").eq("is_published", true).or(`camp_id.eq.${c.data.id},camp_id.is.null`).order("created_at", { ascending: false }).limit(10),
        supabase.from("study_schedules").select("*").eq("camp_id", c.data.id).order("starts_at"),
        supabase.rpc("get_camp_leaderboard", { p_camp_id: c.data.id }),
        supabase.from("tests").select("*").eq("camp_id", c.data.id).order("test_date", { ascending: false })
      ]);
      setTasks(t.data || []); setAnnouncements(a.data || []); setSchedules(sc.data || []); setLeaderboard(lb.data || []); setTests(ts.data || []);
      
      const live = await supabase
        .from("study_sessions")
        .select("*, student:profiles!study_sessions_student_id_fkey(full_name)")
        .eq("camp_id", c.data.id)
        .order("started_at", { ascending: false })
        .limit(50);
      setLiveSessions(live.data || []);

      if (p.data?.role === "doctor") {
        const [m, subs] = await Promise.all([
          supabase.from("camp_memberships").select("*, student:profiles!camp_memberships_student_id_fkey(id,full_name)").eq("camp_id", c.data.id).order("joined_at", { ascending: false }),
          supabase.from("task_submissions").select("*, task:tasks!task_submissions_task_id_fkey(title,subject,points), student:profiles!task_submissions_student_id_fkey(full_name)").order("submitted_at", { ascending: false }).limit(150)
        ]);
        setMembers(m.data || []); setSubmissions(subs.data || []);
      } else {
        const mine = await supabase.from("task_submissions").select("*").eq("student_id", userId);
        setSubmissions(mine.data || []);
      }
    }
    setLoading(false);
  }

  async function authSubmit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true); setMessage("");
    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name } } });
        if (error) throw error;
        setMessage("وصل طلب إنشاء الحساب."); setMode("login");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (e: any) { setMessage(e.message || "حدث خطأ."); }
    finally { setBusy(false); }
  }

  async function logout() { await supabase?.auth.signOut(); setSession(null); setProfile(null); }
  async function refresh() { if (session) await loadAll(session.user.id); }
  async function act(fn: () => Promise<any>, success: string) {
    setBusy(true); setMessage("");
    try { const r = await fn(); if (r?.error) throw r.error; setMessage(success); await refresh(); }
    catch (e: any) { setMessage(e.message || "تعذر التنفيذ."); }
    finally { setBusy(false); }
  }

  async function applyToCamp() {
    if (!supabase || !camp || !session) return;
    await act(async () => supabase!.rpc("request_camp_join", { p_camp_id: camp.id, p_application_note: null }), "تم إرسال طلب الانضمام بنجاح.");
  }

  async function createTask(e: FormEvent) {
    e.preventDefault(); 
    if (!supabase || !camp) return;
    await act(async () => supabase!.from("tasks").insert([{ camp_id: camp.id, title: taskTitle, subject: taskSubject || null, points: Number(taskPoints) || 10, day_number: Number(taskDay) || 1, is_active: true }]), "تمت إضافة المهمة بنجاح.");
    setTaskTitle(""); setTaskSubject("");
  }

  async function submitTask(taskId: string) {
    if (!supabase || !session) return;
    await act(async () => supabase!.from("task_submissions").upsert({ task_id: taskId, student_id: session.user.id, status: "submitted", student_note: "جارٍ المراجعة" }), "تم تسليم المهمة بنجاح.");
  }

  async function reviewSubmission(id: string, status: "approved" | "rejected") {
    if (!supabase || !session) return;
    await act(async () => supabase!.from("task_submissions").update({ status, reviewed_by: session.user.id, reviewed_at: new Date().toISOString() }).eq("id", id), "تم تحديث حالة التسليم.");
  }

  async function reviewMember(id: string, status: "active" | "rejected")  {
    if (!supabase) return;
    await act(async () => supabase!.from("camp_memberships").update({ status }).eq("id", id), status === "active" ? "تم قبول الطالب." : "تم رفض الطلب.");
  }

  async function addPointsManual(e: FormEvent) {
    e.preventDefault(); if (!supabase || !camp || !session || !selectedStudent) return;
    await act(async () => supabase!.from("points_ledger").insert({ camp_id: camp.id, student_id: selectedStudent, points: Number(manualPoints), reason: manualReason, source_type: Number(manualPoints) < 0 ? "penalty" : "manual", created_by: session.user.id }), "تم تسجيل النقاط.");
    setManualReason("");
  }

  async function saveSession() {
    if (!supabase || !camp || !session) return;
    const mins = Number(sessionMinutes) || 0;
    await act(async () => supabase!.from("study_sessions").insert({ camp_id: camp.id, student_id: session.user.id, subject: sessionSubject || null, started_at: new Date(Date.now() - mins * 60000).toISOString(), ended_at: new Date().toISOString(), focus_minutes: mins, session_note: sessionNote || null }), "تم تسجيل جلسة المذاكرة.");
    setSessionNote("");
  }

  const isDoctor = profile?.role === "doctor";
  const activeMember = isDoctor || membership?.status === "active";
  const pending = membership?.status === "pending";
  const mySub = (id: string) => submissions.find(s => s.task_id === id);

  const todayStats = useMemo(() => {
    const todayStr = today();
    const map: Record<string, { name: string; totalMins: number; lastSubject: string; lastTime: string }> = {};
    liveSessions.forEach(s => {
      if (s.started_at && s.started_at.startsWith(todayStr)) {
        const uid = s.student_id;
        if (!map[uid]) {
          map[uid] = { name: s.student?.full_name || "طالب", totalMins: 0, lastSubject: s.subject || "عام", lastTime: s.started_at };
        }
        map[uid].totalMins += (Number(s.focus_minutes) || 0);
      }
    });
    return Object.entries(map).sort((a, b) => b[1].totalMins - a[1].totalMins);
  }, [liveSessions]);

  const smartAnalytics = useMemo(() => {
    const activeStudents = members.filter(m => m.status === "active");
    const totalTasksCount = tasks.length;
    return activeStudents.map(m => {
      const studentId = m.student_id;
      const studentName = m.student?.full_name || "طالب";
      const studentSubs = submissions.filter(s => s.student_id === studentId);
      const approvedCount = studentSubs.filter(s => s.status === "approved").length;
      const studentPoints = leaderboard.find(l => l.student_id === studentId)?.total_points || 0;
      const studentTodayMins = liveSessions.filter(s => s.student_id === studentId && s.started_at?.startsWith(today())).reduce((acc, curr) => acc + (Number(curr.focus_minutes) || 0), 0);

      let statusLabel = "نشيط 🔥";
      if (studentTodayMins === 0 && approvedCount === 0) statusLabel = "يحتاج متابعة ⚠️";
      else if (approvedCount >= totalTasksCount && totalTasksCount > 0) statusLabel = "متفوق ومبجز ⭐";

      return { studentId, studentName, approvedCount, studentPoints, studentTodayMins, statusLabel };
    }).sort((a, b) => b.studentPoints - a.studentPoints);
  }, [members, submissions, leaderboard, liveSessions, tasks]);

  return (
    <main className={`appShell ${zenMode ? "zen-mode-active" : ""}`} style={zenMode ? { background: "#050811", minHeight: "100vh", display: "flex", justifyContent: "center", alignItems: "center" } : {}}>
      {!supabase ? (
        <section className="auth card"><h1>المنصة جاهزة</h1></section>
      ) : !session ? (
        <section className="auth card">
          <div className="eyebrow">رحلة 40 يومًا</div>
          <h1>كل يوم فرصة<br /><em>لإنجاز جديد.</em></h1>
          <div className="switch">
            <button className={mode === "login" ? "chosen" : ""} onClick={() => setMode("login")}>دخول</button>
            <button className={mode === "signup" ? "chosen" : ""} onClick={() => setMode("signup")}>حساب جديد</button>
          </div>
          <form onSubmit={authSubmit} className="form">
            {mode === "signup" && <label>الاسم<input value={name} onChange={e => setName(e.target.value)} required /></label>}
            <label>البريد<input type="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
            <label>كلمة المرور<input type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={6} /></label>
            <button className="primary" disabled={busy}>{busy ? "جارٍ..." : "تنفيذ"}</button>
          </form>
          {message && <Notice>{message}</Notice>}
        </section>
      ) : loading ? (
        <section className="card"><p>جارٍ التحميل...</p></section>
      ) : !profile ? (
        <section className="card"><h2>الحساب غير مكتمل</h2><button onClick={logout}>خروج</button></section>
      ) : zenMode ? (
        <div style={{ textAlign: "center", maxWidth: "500px", width: "100%", padding: "30px", background: "#1e293b", borderRadius: "16px", color: "#f8fafc" }}>
          <h2>🧘 وضع التركيز</h2>
          <div style={{ fontSize: "4rem", fontWeight: "900", margin: "20px 0", color: "#10b981" }}>{`${String(Math.floor(timerSeconds / 60)).padStart(2, "0")}:${String(timerSeconds % 60).padStart(2, "0")}`}</div>
          <button className="primary" onClick={() => setTimerRunning(!timerRunning)}>{timerRunning ? "إيقاف مؤقت" : "ابدأ"}</button>
          <button className="soft" onClick={() => setZenMode(false)} style={{ marginTop: "10px" }}>خروج</button>
        </div>
      ) : (
        <>
          <aside className="sidebar">
            <Brand compact />
            <div className="userbox">
              <div className="avatar">{profile.full_name?.slice(0, 1) || "م"}</div>
              <div><b>{profile.full_name}</b><small>{isDoctor ? "إدارة" : "طالب"}</small></div>
            </div>
            {!isDoctor && (
              <div style={{ background: "rgba(16, 185, 129, 0.1)", border: "1px solid #10b981", borderRadius: "12px", padding: "12px", margin: "10px 0", textAlign: "center" }}>
                <div style={{ fontSize: "2rem" }}>{levelInfo.stage}</div>
                <div style={{ fontSize: "0.8rem", fontWeight: "bold", color: "#10b981" }}>{levelInfo.title}</div>
                <div style={{ fontSize: "0.75rem", color: "#94a3b8" }}>⭐ النقاط: {totalPoints}</div>
              </div>
            )}
            <nav>
              {(isDoctor ? [
                ["home", "الرئيسية"],
                ["smart_analytics", "📊 تحليلات الأداء الذكية"],
                ["requests", "طلبات الانضمام"],
                ["tasks", "إدارة المهام"],
                ["reviews", "مراجعة الإنجازات"],
                ["students", "الطلاب والنقاط"],
                ["live_room", "غرفة المذاكرة 🔥"],
                ["announcements", "الإعلانات"]
              ] : [
                ["home", "لوحتي الشخصية"],
                ["ibadah", "جدول العبادات 🕌"],
                ["tasks", "مهامي"],
                ["study", "جلسة مذاكرة"],
                ["live_room", "غرفة المذاكرة 🔥"],
                ["leaderboard", "الترتيب"],
                ["announcements", "الإعلانات"]
              ]).map(([id, label]) => <button key={id} className={tab === id ? "navActive" : ""} onClick={() => setTab(id)}>{label}</button>)}
            </nav>
            <div style={{ display: "flex", flexDirection: "column", gap: "5px", marginTop: "auto" }}>
              <button className="primary" style={{ background: "#6366f1", fontSize: "0.85rem" }} onClick={() => setZenMode(true)}>🧘 وضع التركيز</button>
              <button className="logout" onClick={logout}>تسجيل الخروج</button>
            </div>
          </aside>

          <section className="content">
            <header className="pageHead">
              <div>
                <div className="eyebrow">40 DAYS CAMP</div>
                <h1>{isDoctor ? "لوحة إدارة المعسكر الذكية" : "مساحتك للدراسة والإنجاز"}</h1>
                <p className="muted">{camp?.name || "المعسكر"} · {today()}</p>
              </div>
              <button className="soft" onClick={refresh}>تحديث ↻</button>
            </header>

            {message && <Notice>{message}</Notice>}

            {!camp ? (
              <section className="card"><h2>لم يتم إنشاء المعسكر بعد</h2></section>
            ) : !isDoctor && !activeMember ? (
              <section className="card pendingCard">
                <div className="bigIcon">⌛</div>
                <h2>{pending ? "طلبك قيد المراجعة" : "أهلاً بك في المعسكر"}</h2>
                {!pending && <button className="primary" onClick={applyToCamp}>إرسال طلب الانضمام</button>}
              </section>
            ) : (
              <>
                {tab === "home" && (
                  <>
                    <div className="stats">
                      <Stat label="المهام" value={tasks.length} />
                      <Stat label="الإنجازات" value={submissions.filter(s => s.status === "approved").length} />
                      <Stat label="النقاط" value={totalPoints} />
                      <Stat label="الأيام" value="40" />
                    </div>
                    {!isDoctor && (
                      <div className="card" style={{ background: "linear-gradient(135deg, #1e293b, #0f172a)", borderRight: "4px solid #f59e0b" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                          <h3 style={{ color: "#f59e0b", margin: 0 }}>💡 تحفيز</h3>
                          <button className="soft small" onClick={() => setQuoteIndex((prev) => (prev + 1) % quotes.length)}>التالي ↻</button>
                        </div>
                        <p style={{ fontSize: "1.05rem", fontWeight: "600", color: "#ffffff" }}>{quotes[quoteIndex]}</p>
                      </div>
                    )}
                    {isDoctor && (
                      <div className="grid2">
                        <section className="card">
                          <h3>طلبات الانضمام</h3>
                          <b className="number">{members.filter(m => m.status === "pending").length}</b>
                          <button className="textBtn" onClick={() => setTab("requests")}>مراجعة الطلبات ←</button>
                        </section>
                        <section className="card">
                          <h3>تحليلات الأداء</h3>
                          <p className="muted">متابعة إنجاز ونشاط الطلاب.</p>
                          <button className="primary small" style={{ marginTop: "10px" }} onClick={() => setTab("smart_analytics")}>فتح التحليلات 📊</button>
                        </section>
                      </div>
                    )}
                  </>
                )}

                {tab === "smart_analytics" && isDoctor && (
                  <section className="card">
                    <h2>📊 لوحة تقارير الأداء والمتابعة الذكية للطلاب</h2>
                    <p className="muted" style={{ marginBottom: "20px" }}>ملخص شامل وفوري لحالة كل طالب بالمعسكر.</p>
                    <div className="stats" style={{ marginBottom: "25px" }}>
                      <Stat label="الطلاب النشطين" value={smartAnalytics.length} />
                      <Stat label="يحتاجون متابعة" value={smartAnalytics.filter(s => s.statusLabel.includes("متابعة")).length} />
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                      {smartAnalytics.map((st, idx) => (
                        <div key={st.studentId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#f8fafc", border: "1px solid #e2e8f0", padding: "14px 18px", borderRadius: "12px", flexWrap: "wrap", gap: "10px" }}>
                          <div>
                            <b style={{ color: "#101b36" }}>{idx === 0 ? "👑 " : "👤 "} {st.studentName}</b>
                            <div style={{ display: "flex", gap: "15px", marginTop: "4px", fontSize: "0.85rem", color: "#64748b" }}>
                              <span>✨ المعتمدة: <b>{st.approvedCount}</b></span>
                              <span>⏳ دقائق اليوم: <b>{st.studentTodayMins} دقيقة</b></span>
                              <span>⭐ النقاط: <b>{st.studentPoints}</b></span>
                            </div>
                          </div>
                          <span style={{ padding: "6px 12px", borderRadius: "8px", fontSize: "0.85rem", fontWeight: "bold", background: st.statusLabel.includes("متابعة") ? "#fef2f2" : "#f0fdf4", color: st.statusLabel.includes("متابعة") ? "#dc2626" : "#16a34a" }}>{st.statusLabel}</span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {tab === "ibadah" && !isDoctor && (
                  <section className="card">
                    <h2>🕌 جدول العبادات اليومي والأذكار (+10 نقاط لكل عبادة)</h2>
                    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                      {[
                        { key: "fajr", label: "صلاة الفجر في وقتها 🌅" },
                        { key: "dhuhr", label: "صلاة الظهر ☀️" },
                        { key: "asr", label: "صلاة العصر 🌤️" },
                        { key: "maghrib", label: "صلاة المغرب 🌇" },
                        { key: "isha", label: "صلاة العشاء 🌙" },
                        { key: "azkarSabah", label: "أذكار الصباح 📖" },
                        { key: "azkarMasaa", label: "أذكار المساء 🌙" },
                        { key: "quran", label: "ورد القرآن اليومي 📜" }
                      ].map(item => {
                        const done = (ibadah as any)[item.key];
                        return (
                          <div key={item.key} onClick={() => toggleIbadahKey(item.key as any)} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#101b36", padding: "14px 16px", borderRadius: "10px", cursor: "pointer", border: done ? "1px solid #10b981" : "1px solid #334155" }}>
                            <span style={done ? { textDecoration: "line-through", color: "#94a3b8" } : { fontWeight: "bold", color: "#ffffff" }}>{item.label}</span>
                            <input type="checkbox" checked={done} onChange={() => toggleIbadahKey(item.key as any)} style={{ width: "20px", height: "20px", accentColor: "#10b981", cursor: "pointer" }} />
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {tab === "live_room" && (
                  <section className="card">
                    <h2>🔥 غرفة المذاكرة الحية</h2>
                    {todayStats.length === 0 ? <Empty>مفيش حد سجل جلسات النهارده.</Empty> : todayStats.map(([uid, info], idx) => (
                      <div className="listrow" key={uid}>
                        <div><b>{idx === 0 ? "👑 " : ""}{info.name}</b><small>{info.lastSubject}</small></div>
                        <span className="points">⏳ {info.totalMins} دقيقة</span>
                      </div>
                    ))}
                  </section>
                )}

                {tab === "requests" && isDoctor && (
                  <section className="card">
                    <h2>طلبات الانضمام</h2>
                    {members.filter(m => m.status === "pending").length === 0 ? <Empty>لا توجد طلبات.</Empty> : members.filter(m => m.status === "pending").map(m => (
                      <div className="listrow" key={m.id}>
                        <div><b>{m.student?.full_name}</b></div>
                        <div className="actions">
                          <button className="primary small" onClick={() => reviewMember(m.id, "active")}>قبول</button>
                          <button className="danger small" onClick={() => reviewMember(m.id, "rejected")}>رفض</button>
                        </div>
                      </div>
                    ))}
                  </section>
                )}

                {tab === "tasks" && (
                  <>
                    {isDoctor && (
                      <section className="card">
                        <h2>إضافة مهمة جديدة</h2>
                        <form className="form inlineForm" onSubmit={createTask}>
                          <label>اسم المهمة<input value={taskTitle} onChange={e => setTaskTitle(e.target.value)} required /></label>
                          <label>المادة<input value={taskSubject} onChange={e => setTaskSubject(e.target.value)} /></label>
                          <div className="rowFields">
                            <label>اليوم<input type="number" min="1" max="40" value={taskDay} onChange={e => setTaskDay(e.target.value)} /></label>
                            <label>النقاط<input type="number" min="0" value={taskPoints} onChange={e => setTaskPoints(e.target.value)} /></label>
                          </div>
                          <button className="primary">إضافة</button>
                        </form>
                      </section>
                    )}
                    <section className="card">
                      <h2>{isDoctor ? "المهام المنشورة" : "مهامي"}</h2>
                      {tasks.map(t => {
                        const sub = mySub(t.id);
                        return (
                          <div className="task" key={t.id}>
                            <div className="taskTop">
                              <div><b>{t.title}</b><small>{t.subject || "عام"} · اليوم {t.day_number}</small></div>
                              <span className="points">{t.points} نقطة</span>
                            </div>
                            {!isDoctor && (
                              <div className="taskBottom">
                                {sub ? <span className={"status " + sub.status}>{sub.status}</span> : <button className="primary small" onClick={() => submitTask(t.id)}>إرسال الإنجاز</button>}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </section>
                  </>
                )}

                {tab === "reviews" && isDoctor && (
                  <section className="card">
                    <h2>مراجعة الإنجازات</h2>
                    {submissions.filter(s => s.status === "submitted").map(s => (
                      <div className="listrow" key={s.id}>
                        <div><b>{s.student?.full_name} — {s.task?.title}</b></div>
                        <div className="actions">
                          <button className="primary small" onClick={() => reviewSubmission(s.id, "approved")}>اعتماد</button>
                          <button className="danger small" onClick={() => reviewSubmission(s.id, "rejected")}>رفض</button>
                        </div>
                      </div>
                    ))}
                  </section>
                )}

                {tab === "students" && isDoctor && (
                  <section className="card">
                    <h2>إدارة نقاط الطلاب</h2>
                    <form className="form" onSubmit={addPointsManual}>
                      <label>الطالب
                        <select value={selectedStudent} onChange={e => setSelectedStudent(e.target.value)} required>
                          <option value="">اختار طالبًا</option>
                          {members.filter(m => m.status === "active").map(m => <option key={m.student_id} value={m.student_id}>{m.student?.full_name}</option>)}
                        </select>
                      </label>
                      <div className="rowFields">
                        <label>النقاط<input type="number" value={manualPoints} onChange={e => setManualPoints(e.target.value)} /></label>
                        <label>السبب<input value={manualReason} onChange={e => setManualReason(e.target.value)} /></label>
                      </div>
                      <button className="primary">تنفيذ</button>
                    </form>
                  </section>
                )}

                {tab === "study" && !isDoctor && (
                  <div className="grid2">
                    <section className="card centerCard">
                      <h2>توقيت بومودورو ⏱️</h2>
                      <div className="bigTimer">{`${String(Math.floor(timerSeconds / 60)).padStart(2, "0")}:${String(timerSeconds % 60).padStart(2, "0")}`}</div>
                      <div className="timerBtns">
                        <button className="primary" onClick={() => setTimerRunning(!timerRunning)}>{timerRunning ? "إيقاف" : "ابدأ"}</button>
                        <button className="soft" onClick={() => { setTimerRunning(false); setTimerSeconds(50 * 60); }}>إعادة</button>
                      </div>
                    </section>
                    <section className="card">
                      <h2>تسجيل جلسة مذاكرة</h2>
                      <form className="form" onSubmit={e => { e.preventDefault(); saveSession(); }}>
                        <label>المادة<input value={sessionSubject} onChange={e => setSessionSubject(e.target.value)} placeholder="فيزياء" /></label>
                        <label>الدقائق<input type="number" min="5" value={sessionMinutes} onChange={e => setSessionMinutes(e.target.value)} /></label>
                        <label>ملاحظة<input value={sessionNote} onChange={e => setSessionNote(e.target.value)} /></label>
                        <button className="primary">حفظ</button>
                      </form>
                    </section>
                  </div>
                )}

                {tab === "leaderboard" && (
                  <section className="card">
                    <h2>لوحة الشرف</h2>
                    {leaderboard.map((l, idx) => (
                      <div className="listrow" key={l.student_id}>
                        <div><b>{idx === 0 ? "🥇 " : "⚡ "} {l.student_name}</b></div>
                        <span className="points">{l.total_points} نقطة</span>
