"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { supabase } from "../lib/supabase";

type Profile = { id: string; full_name: string; role: "student" | "doctor" };
type Camp = { id: string; name: string; description?: string; status: string; capacity: number };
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
  const [discussions, setDiscussions] = useState<Row[]>([]);

  const [myTaskTitle, setMyTaskTitle] = useState("");
  const [myTaskSubject, setMyTaskSubject] = useState("");
  const [myTaskPoints, setMyTaskPoints] = useState("10");

  const [newDiscTitle, setNewDiscTitle] = useState("");
  const [newDiscBody, setNewDiscBody] = useState("");

  const [activeTimerTaskId, setActiveTimerTaskId] = useState<string | null>(null);
  const [taskSeconds, setTaskSeconds] = useState(0);

  const [quoteIndex, setQuoteIndex] = useState(0);

  const [ibadah, setIbadah] = useState({
    fajr: false, dhuhr: false, asr: false, maghrib: false, isha: false, azkarSabah: false, azkarMasaa: false, quran: false
  });

  const quotes = [
    "يا بطلة، افتكري إن حلم الطب وأوائل الجمهورية يستاهل كل دقيقة تعب! 💪✨",
    "مفيش حاجة اسمها متراكمات مستحيلة، قسميها حتت صغيرة وابدئي بأول درس.",
    "الوقت اللي بتقضيه على مكتبك دلوقتي هو اللي هيرفع راسك وراس أهلك يوم النتيجة! 🚀",
    "القمة مش استراحة، القمة استمرار في السعي لحد آخر لحظة. 🌟"
  ];

  useEffect(() => {
    const savedIbadah = localStorage.getItem("qemma_ibadah");
    if (savedIbadah) { try { setIbadah(JSON.parse(savedIbadah)); } catch(e) {} }
  }, []);

  const toggleIbadahKey = (key: keyof typeof ibadah) => {
    const updated = { ...ibadah, [key]: !ibadah[key] };
    setIbadah(updated);
    localStorage.setItem("qemma_ibadah", JSON.stringify(updated));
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
    if (!activeTimerTaskId) return;
    const id = window.setInterval(() => setTaskSeconds(s => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [activeTimerTaskId]);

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
      const [t, a, lb, disc] = await Promise.all([
        supabase.from("tasks").select("*").eq("camp_id", c.data.id).or(`student_id.eq.${userId},student_id.is.null`).order("created_at", { ascending: false }),
        supabase.from("announcements").select("*").eq("is_published", true).order("created_at", { ascending: false }).limit(10),
        supabase.rpc("get_camp_leaderboard", { p_camp_id: c.data.id }),
        supabase.from("discussions").select("*, student:profiles!discussions_student_id_fkey(full_name)").eq("camp_id", c.data.id).order("created_at", { ascending: false }).limit(30)
      ]);
      setTasks(t.data || []); 
      setAnnouncements(a.data || []); 
      setLeaderboard(lb.data || []);
      setDiscussions(disc.data || []);
      
      const live = await supabase.from("study_sessions").select("*, student:profiles!study_sessions_student_id_fkey(full_name)").eq("camp_id", c.data.id).limit(30);
      setLiveSessions(live.data || []);

      if (p.data?.role === "doctor") {
        const [m, subs] = await Promise.all([
          supabase.from("camp_memberships").select("*, student:profiles!camp_memberships_student_id_fkey(id,full_name)").eq("camp_id", c.data.id),
          supabase.from("task_submissions").select("*, task:tasks!task_submissions_task_id_fkey(title,subject,points), student:profiles!task_submissions_student_id_fkey(full_name)").limit(150)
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
        setMessage("تم إرسال طلب الحساب بنجاح."); setMode("login");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (e: any) { setMessage(e.message || "حدث خطأ أثناء المصادقة."); }
    finally { setBusy(false); }
  }

  async function logout() { await supabase?.auth.signOut(); setSession(null); setProfile(null); }
  async function refresh() { if (session) await loadAll(session.user.id); }

  async function applyToCamp() {
    if (!supabase || !camp || !session) return;
    await supabase.rpc("request_camp_join", { p_camp_id: camp.id, p_application_note: null });
    await refresh();
  }

  async function createMyTask(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !camp || !session) return;
    await supabase.from("tasks").insert([{
      camp_id: camp.id,
      student_id: session.user.id,
      title: myTaskTitle,
      subject: myTaskSubject || "عام",
      points: Number(myTaskPoints) || 10,
      is_active: true
    }]);
    setMyTaskTitle(""); setMyTaskSubject("");
    await refresh();
  }

  async function addDiscussion(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !camp || !session || !newDiscTitle.trim()) return;
    await supabase.from("discussions").insert([{
      camp_id: camp.id,
      student_id: session.user.id,
      title: newDiscTitle,
      body: newDiscBody
    }]);
    setNewDiscTitle(""); setNewDiscBody("");
    await refresh();
  }

  async function toggleTaskTimer(taskId: string, currentSpent: number) {
    if (!supabase || !session) return;
    if (activeTimerTaskId === taskId) {
      const addedMins = Math.round(taskSeconds / 60);
      const newTotal = (currentSpent || 0) + (addedMins > 0 ? addedMins : 1);
      await supabase.from("tasks").update({ time_spent: newTotal }).eq("id", taskId);
      
      const activeTask = tasks.find(t => t.id === taskId);
      await supabase.from("study_sessions").insert({
        camp_id: camp?.id,
        student_id: session.user.id,
        subject: activeTask?.subject || "مهمة شخصية",
        focus_minutes: addedMins > 0 ? addedMins : 1,
        session_note: activeTask?.title || "إنجاز مهمة"
      });

      setActiveTimerTaskId(null);
      setTaskSeconds(0);
      await refresh();
    } else {
      setActiveTimerTaskId(taskId);
      setTaskSeconds(0);
    }
  }

  async function submitTask(taskId: string) {
    if (!supabase || !session) return;
    await supabase.from("task_submissions").upsert({ task_id: taskId, student_id: session.user.id, status: "submitted", student_note: "أنجزها الطالب" });
    await refresh();
  }

  async function reviewSubmission(id: string, status: "approved" | "rejected") {
    if (!supabase || !session) return;
    await supabase.from("task_submissions").update({ status, reviewed_by: session.user.id }).eq("id", id);
    await refresh();
  }

  async function reviewMember(id: string, status: "active" | "rejected")  {
    if (!supabase) return;
    await supabase.from("camp_memberships").update({ status }).eq("id", id);
    await refresh();
  }

  const isDoctor = profile?.role === "doctor";
  const activeMember = isDoctor || membership?.status === "active";
  const pending = membership?.status === "pending";
  const mySub = (id: string) => submissions.find(s => s.task_id === id);

  const todayStats = useMemo(() => {
    const todayStr = today();
    const map: Record<string, { name: string; totalMins: number; lastSubject: string }> = {};
    liveSessions.forEach(s => {
      if (s.started_at && s.started_at.startsWith(todayStr)) {
        const uid = s.student_id;
        if (!map[uid]) map[uid] = { name: s.student?.full_name || "طالب", totalMins: 0, lastSubject: s.subject || "عام" };
        map[uid].totalMins += (Number(s.focus_minutes) || 0);
      }
    });
    return Object.entries(map).sort((a, b) => b[1].totalMins - a[1].totalMins);
  }, [liveSessions]);

  const smartAnalytics = useMemo(() => {
    return members.filter(m => m.status === "active").map(m => {
      const studentId = m.student_id;
      const studentName = m.student?.full_name || "طالب";
      const approvedCount = submissions.filter(s => s.student_id === studentId && s.status === "approved").length;
      const studentPoints = leaderboard.find(l => l.student_id === studentId)?.total_points || 0;
      return { studentId, studentName, approvedCount, studentPoints };
    }).sort((a, b) => b.studentPoints - a.studentPoints);
  }, [members, submissions, leaderboard]);

  return (
    <main className="appShell">
      {!supabase ? (
        <section className="auth card"><h1>ربط المنصة مطلوب</h1></section>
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
            <label>البريد الإلكتروني<input type="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
            <label>كلمة المرور<input type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={6} /></label>
            <button className="primary" disabled={busy}>{busy ? "جارٍ..." : "تنفيذ"}</button>
          </form>
          {message && <Notice>{message}</Notice>}
        </section>
      ) : loading ? (
        <section className="card"><p>جارٍ التحميل...</p></section>
      ) : !profile ? (
        <section className="card"><h2>الحساب غير مكتمل</h2><button onClick={logout}>خروج</button></section>
      ) : (
        <>
          <aside className="sidebar">
            <Brand compact />
            <div className="userbox">
              <div className="avatar">{profile.full_name?.slice(0, 1) || "م"}</div>
              <div><b>{profile.full_name}</b><small>{isDoctor ? "إدارة المعسكر" : "طالبة مجتهدة"}</small></div>
            </div>
            {!isDoctor && (
              <div style={{ background: "rgba(16, 185, 129, 0.1)", border: "1px solid #10b981", borderRadius: "12px", padding: "12px", margin: "10px 0", textAlign: "center" }}>
                <div style={{ fontSize: "2rem" }}>{levelInfo.stage}</div>
                <div style={{ fontSize: "0.8rem", fontWeight: "bold", color: "#10b981" }}>{levelInfo.title}</div>
                <div style={{ fontSize: "0.75rem", color: "#94a3b8" }}>⭐ مجموع النقاط: {totalPoints}</div>
              </div>
            )}
            <nav>
              {(isDoctor ? [
                ["home", "الرئيسية"],
                ["smart_analytics", "📊 تحليلات الأداء الذكية"],
                ["requests", "طلبات الانضمام"],
                ["reviews", "مراجعة إنجازات الطلاب"],
                ["live_room", "غرفة المذاكرة الحية 🔥"],
                ["discussions", "منتدى المناقشات 💬"],
                ["announcements", "الإعلانات"]
              ] : [
                ["home", "لوحتي الشخصية"],
                ["ibadah", "جدول العبادات 🕌"],
                ["tasks", "مهامي ومؤقاتها ⏱️"],
                ["live_room", "غرفة المذاكرة الحية 🔥"],
                ["discussions", "منتدى المناقشات 💬"],
                ["leaderboard", "لوحة الشرف 🏆"],
                ["announcements", "الإعلانات"]
              ]).map(([id, label]) => <button key={id} className={tab === id ? "navActive" : ""} onClick={() => setTab(id)}>{label}</button>)}
            </nav>
            <div style={{ display: "flex", flexDirection: "column", gap: "5px", marginTop: "auto" }}>
              <button className="logout" onClick={logout}>تسجيل الخروج</button>
            </div>
          </aside>

          <section className="content">
            <header className="pageHead">
              <div>
                <div className="eyebrow">40 DAYS CAMP</div>
                <h1>{isDoctor ? "لوحة إدارة المعسكر الذكية" : "مساحتك للدراسة والتشجيع اليومي"}</h1>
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
                <h2>{pending ? "طلبك قيد المراجعة من الإدارة" : "أهلاً بك في معسكر الأربعين يومًا"}</h2>
                {!pending && <button className="primary" onClick={applyToCamp}>إرسال طلب الانضمام للمعسكر</button>}
              </section>
            ) : (
              <>
                {tab === "home" && (
                  <>
                    <div className="stats">
                      <Stat label="مهامي المتاحة" value={tasks.filter(t => t.student_id === session.user.id || !t.student_id).length} />
                      <Stat label="الإنجازات المعتمدة" value={submissions.filter(s => s.status === "approved").length} />
                      <Stat label="مجموع النقاط" value={totalPoints} />
                      <Stat label="أيام المعسكر" value="40" />
                    </div>
                    {!isDoctor && (
                      <div className="card" style={{ background: "linear-gradient(135deg, #1e293b, #0f172a)", borderRight: "4px solid #f59e0b" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                          <h3 style={{ color: "#f59e0b", margin: 0 }}>💡 حائط التحفيز والرسائل الصباحية</h3>
                          <button className="soft small" onClick={() => setQuoteIndex((prev) => (prev + 1) % quotes.length)}>رسالة أخرى ↻</button>
                        </div>
                        <p style={{ fontSize: "1.05rem", fontWeight: "600", color: "#ffffff" }}>{quotes[quoteIndex]}</p>
                      </div>
                    )}
                    {isDoctor && (
                      <div className="grid2">
                        <section className="card">
                          <h3>طلبات الانضمام المعلقة</h3>
                          <b className="number">{members.filter(m => m.status === "pending").length}</b>
                          <button className="textBtn" onClick={() => setTab("requests")}>مراجعة الطلبات ←</button>
                        </section>
                        <section className="card">
                          <h3>تحليلات أداء الطلاب</h3>
                          <p className="muted">متابعة إنجازات ومهام ووقت مذاكرة الطلاب أول بأول.</p>
                          <button className="primary small" style={{ marginTop: "10px" }} onClick={() => setTab("smart_analytics")}>فتح التحليلات 📊</button>
                        </section>
                      </div>
                    )}
                  </>
                )}

                {/* لوحة تحليلات الدكتور */}
                {tab === "smart_analytics" && isDoctor && (
                  <section className="card">
                    <h2>📊 تقارير أداء وإنجازات الطلاب</h2>
                    <div className="stats" style={{ marginBottom: "25px", marginTop: "15px" }}>
                      <Stat label="الطلاب النشطين" value={smartAnalytics.length} />
                      <Stat label="إجمالي المهام المسجلة" value={tasks.length} />
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                      {smartAnalytics.map((st, idx) => (
                        <div key={st.studentId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#f8fafc", border: "1px solid #e2e8f0", padding: "14px 18px", borderRadius: "12px", flexWrap: "wrap", gap: "10px" }}>
                          <div>
                            <b style={{ color: "#101b36" }}>{idx === 0 ? "👑 " : "👤 "} {st.studentName}</b>
                            <div style={{ display: "flex", gap: "15px", marginTop: "4px", fontSize: "0.85rem", color: "#64748b" }}>
                              <span>✨ المهام المعتمدة: <b>{st.approvedCount}</b></span>
                              <span>⭐ النقاط: <b>{st.studentPoints}</b></span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* غرفة المذاكرة الحية */}
                {tab === "live_room" && (
                  <section className="card">
                    <h2>🔥 غرفة المذاكرة الحية والتفاعل الجماعي</h2>
                    <p className="muted" style={{ marginBottom: "15px" }}>شوفي إنجاز زمايلك النهارده والدقائق اللي قضوها على مهامهم عشان تتشجعي وتكملي معاهم بكل حماس!</p>
                    {todayStats.length === 0 ? (
                      <Empty>مفيش حد سجل جلسات مذاكرة النهارده لسه.. ابدأي شغلي المؤقت على مهمتك وكوني أول واحدة تظهر هنا!</Empty>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                        {todayStats.map(([uid, info], idx) => (
                          <div className="listrow" key={uid} style={{ alignItems: "center" }}>
                            <div>
                              <b>{idx === 0 ? "👑 " : "⚡ "}{info.name}</b>
                              <small>آخر نشاط: {info.lastSubject}</small>
                            </div>
                            <span className="points">⏳ {info.totalMins} دقيقة تركيز</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {/* منتدى المناقشات */}
                {tab === "discussions" && (
                  <section className="card">
                    <h2>💬 منتدى المناقشات وتبادل الخبرات</h2>
                    {!isDoctor && (
                      <form className="form" onSubmit={addDiscussion} style={{ marginBottom: "20px", background: "#faf9f5", padding: "15px", borderRadius: "12px" }}>
                        <h3>إضافة موضوع جديد للمناقشة</h3>
                        <label>عنوان الموضوع<input value={newDiscTitle} onChange={e => setNewDiscTitle(e.target.value)} required placeholder="مثال: استفسار في مادة الفيزياء أو طريقة تنظيم الوقت" /></label>
                        <label>التفاصيل<textarea value={newDiscBody} onChange={e => setNewDiscBody(e.target.value)} placeholder="اكتبي تفاصيل استفسارك أو فكرتك هنا..." /></label>
                        <button className="primary small" style={{ marginTop: "5px" }}>نشر الموضوع</button>
                      </form>
                    )}
                    {discussions.length === 0 ? (
                      <Empty>لا توجد مناقشات نشطة حالياً. ابدئي بطرح أول موضوع!</Empty>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                        {discussions.map(d => (
                          <div key={d.id} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", padding: "14px", borderRadius: "12px" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "5px" }}>
                              <b style={{ color: "#101b36" }}>{d.title}</b>
                              <small style={{ color: "#64748b" }}>{d.student?.full_name || "مشارِك"}</small>
                            </div>
                            <p style={{ margin: "5px 0 0", fontSize: "0.9rem", color: "#334155" }}>{d.body}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {/* مهام الطالب الشخصية مع المؤقت */}
                {tab === "tasks" && !isDoctor && (
                  <>
                    <section className="card">
                      <h2>➕ أضف مهمتك اليومية بنفسك</h2>
                      <form className="form inlineForm" onSubmit={createMyTask}>
                        <label>عنوان المهمة<input value={myTaskTitle} onChange={e => setMyTaskTitle(e.target.value)} required placeholder="مثال: مذاكرة 3 فصول فيزياء وباب جولوجيا" /></label>
                        <label>المادة<input value={myTaskSubject} onChange={e => setMyTaskSubject(e.target.value)} placeholder="فيزياء / أحياء / شريعة" /></label>
                        <button className="primary" style={{ marginTop: "10px" }}>إضافة المهمة لقائمتي</button>
                      </form>
                    </section>

                    <section className="card">
                      <h2>📋 مهامي الشخصية ومؤقت المذاكرة (Timer)</h2>
                      {tasks.filter(t => t.student_id === session.user.id || !t.student_id).length === 0 ? (
                        <Empty>لم تضيف أي مهام بعد. ابدأ بإضافة مهامك اليومية فوق!</Empty>
                      ) : (
                        tasks.filter(t => t.student_id === session.user.id || !t.student_id).map(t => {
                          const sub = mySub(t.id);
                          const isRunning = activeTimerTaskId === t.id;
                          return (
                            <div className="task" key={t.id} style={{ background: isRunning ? "#f0fdf4" : "transparent", padding: "12px", borderRadius: "8px" }}>
                              <div className="taskTop">
                                <div>
                                  <b>{t.title}</b>
                                  <small>{t.subject || "عام"} · الوقت المسجل: <b>{t.time_spent || 0} دقيقة</b></small>
                                </div>
                                <span className="points">{t.points} نقطة</span>
                              </div>

                              <div style={{ display: "flex", gap: "10px", alignItems: "center", marginTop: "10px", flexWrap: "wrap" }}>
                                {isRunning ? (
                                  <button className="danger small" onClick={() => toggleTaskTimer(t.id, t.time_spent)}>
                                    ⏹️ إيقاف وحفظ الوقت ({Math.floor(taskSeconds / 60)}د {taskSeconds % 60}ث)
                                  </button>
                                ) : (
                                  <button className="soft small" onClick={() => toggleTaskTimer(t.id, t.time_spent)}>
                                    ▶️ تشغيل المؤقت لهذه المهمة
                                  </button>
                                )}

                                {sub ? (
                                  <span className={"status " + sub.status}>{sub.status === "approved" ? "✔ معتمدة" : "قيد المراجعة"}</span>
                                ) : (
                                  <button className="primary small" onClick={() => submitTask(t.id)}>✔ تم إنجازها (أرسل للدكتور)</button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </section>
                  </>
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

                {tab === "requests" && isDoctor && (
                  <section className="card">
                    <h2>طلبات الانضمام للمعسكر</h2>
                    {members.filter(m => m.status === "pending").length === 0 ? <Empty>لا توجد طلبات معلقة حالياً.</Empty> : members.filter(m => m.status === "pending").map(m => (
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

                {tab === "reviews" && isDoctor && (
                  <section className="card">
                    <h2>مراجعة إنجازات الطلاب</h2>
                    {submissions.filter(s => s.status === "submitted").length === 0 ? <Empty>لا توجد إنجازات تنتظر المراجعة.</Empty> : submissions.filter(s => s.status === "submitted").map(s => (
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

                {tab === "leaderboard" && (
                  <section className="card">
                    <h2>🏆 لوحة الشرف وأبطال المعسكر</h2>
                    {leaderboard.map((l, idx) => (
                      <div className="listrow" key={l.student_id}>
                        <div><b>{idx === 0 ? "🥇 " : "⚡ "} {l.student_name}</b></div>
                        <span className="points">{l.total_points} نقطة</span>
                      </div>
                    ))}
                  </section>
                )}

                {tab === "announcements" && (
                  <section className="card">
                    <h2>الإعلانات والتوجيهات الرسمية</h2>
                    {announcements.map(a => (
                      <div className="task" key={a.id}><b>{a.title}</b><p>{a.body}</p></div>
                    ))}
                  </section>
                )}
              </>
            )}
          </section>
        </>
      )}
    </main>
  );
}

function Stat({ label, value }: { label: string, value: any }) {
  return (<div className="statCard card"><small>{label}</small><div className="statVal">{value}</div></div>);
}

function Notice({ children }: { children: ReactNode }) { return <div className="notice">{children}</div>; }
function Empty({ children }: { children: ReactNode }) { return <div className="empty">{children}</div>; }
function Brand({ compact }: { compact?: boolean }) {
  return (<div className="brand"><div className="brandBadge">40</div>{!compact && <div><b>40 Days Camp</b><small>رحلة التفوق</small></div>}</div>);
}
