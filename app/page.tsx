"use client";

import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent, FormEvent, ReactNode } from "react";
import { supabase } from "../lib/supabase";

type Profile = { id: string; full_name: string; role: "student" | "doctor" };
type Camp = { id: string; name: string; description?: string; status: string; capacity: number };
type Row = Record<string, any>;

const today = () => new Date().toISOString().slice(0, 10);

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
  const [notifications, setNotifications] = useState<Row[]>([]);
  const [studentReports, setStudentReports] = useState<Row[]>([]);
  const [discussions, setDiscussions] = useState<Row[]>([]);
  const [studentNotes, setStudentNotes] = useState<Row[]>([]);
  const [scheduleRequests, setScheduleRequests] = useState<Row[]>([]);

  const [inspectingStudentId, setInspectingStudentId] = useState<string | null>(null);

  const [myTaskTitle, setMyTaskTitle] = useState("");
  const [myTaskSubject, setMyTaskSubject] = useState("الفيزياء");
  const [myTaskPoints, setMyTaskPoints] = useState("10");

  const [doctorMsgTitle, setDoctorMsgTitle] = useState("");
  const [doctorMsgBody, setDoctorMsgBody] = useState("");

  const [replyText, setReplyText] = useState("");
  const [replyingToStudentId, setReplyingToStudentId] = useState<string | null>(null);

  const [newDiscTitle, setNewDiscTitle] = useState("");
  const [newDiscBody, setNewDiscBody] = useState("");

  const [activeTimerTaskId, setActiveTimerTaskId] = useState<string | null>(null);
  const [activeLiveSessionId, setActiveLiveSessionId] = useState<string | null>(null);
  const [taskSeconds, setTaskSeconds] = useState(0);
  const [quoteIndex, setQuoteIndex] = useState(0);

  const [backlogSubject, setBacklogSubject] = useState("");
  const [backlogLessons, setBacklogLessons] = useState("");
  const [backlogDays, setBacklogDays] = useState("");
  const [backlogPlan, setBacklogPlan] = useState<{ subject: string; daily: number; lessons: number; days: number } | null>(null);

  const [pomoSeconds, setPomoSeconds] = useState(60 * 60);
  const [pomoRunning, setPomoRunning] = useState(false);
  const [pomoMode, setPomoMode] = useState<"focus" | "break">("focus");

  const [ibadah, setIbadah] = useState({
    fajr: false, dhuhr: false, asr: false, maghrib: false, isha: false, azkarSabah: false, azkarMasaa: false, quran: false
  });

  // حالات نافذة إثبات الإنجاز بالصورة
  const [proofTask, setProofTask] = useState<Row | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string>("");
  const [proofSubmitting, setProofSubmitting] = useState(false);

  // حالات قسم الـ AI للطالب وطلب الجدول الأسبوعي
  const [studentAiMode, setStudentAiMode] = useState<"explain" | "organize">("explain");
  const [studentAiPrompt, setStudentAiPrompt] = useState("");
  const [studentAiReply, setStudentAiReply] = useState("");
  const [studentAiTasks, setStudentAiTasks] = useState<{ subject: string; title: string }[]>([]);
  const [studentAiLoading, setStudentAiLoading] = useState(false);

  const [reqSubjects, setReqSubjects] = useState("");
  const [reqHours, setReqHours] = useState("");
  const [reqBacklogs, setReqBacklogs] = useState("");
  const [reqNotes, setReqNotes] = useState("");
  const [reqSending, setReqSending] = useState(false);

  // حالات لوحة الـ AI للدكتور
  const [docAiAction, setDocAiAction] = useState<"weekly_schedule" | "daily_report">("daily_report");
  const [docTargetStudentId, setDocTargetStudentId] = useState("");
  const [docSelectedRequestId, setDocSelectedRequestId] = useState("");
  const [docSubjects, setDocSubjects] = useState("");
  const [docHours, setDocHours] = useState("");
  const [docBacklogs, setDocBacklogs] = useState("");
  const [docNotes, setDocNotes] = useState("");
  const [docGeneratedText, setDocGeneratedText] = useState("");
  const [docReportTitle, setDocReportTitle] = useState("");
  const [docAiLoading, setDocAiLoading] = useState(false);
  const [docSendingReport, setDocSendingReport] = useState(false);

  const quotes = [
    "يا بطل، افتكر إن حلم الطب وأوائل الجمهورية يستاهل كل دقيقة تعب!",
    "مفيش حاجة اسمها متراكمات مستحيلة، قسمها أجزاء صغيرة وابدأ بأول درس.",
    "الوقت اللي بتقضيه على مكتبك دلوقتي هو اللي هيرفع راسك وراس أهلك يوم النتيجة!",
    "القمة استمرار في السعي لحد آخر لحظة."
  ];

  const availableSubjects = [
    "الفيزياء",
    "الكيمياء",
    "الأحياء",
    "الجيولوجيا",
    "الرياضيات",
    "اللغة العربية",
    "اللغة الإنجليزية",
    "الفقه",
    "الحديث",
    "التفسير",
    "التوحيد"
  ];

  useEffect(() => {
    const savedIbadah = localStorage.getItem("qemma_ibadah");
    if (savedIbadah) {
      try { setIbadah(JSON.parse(savedIbadah)); } catch (_e) {}
    }
  }, []);

  useEffect(() => {
    return () => {
      if (proofPreview) {
        URL.revokeObjectURL(proofPreview);
      }
    };
  }, [proofPreview]);

  const toggleIbadahKey = (key: keyof typeof ibadah) => {
    const updated = { ...ibadah, [key]: !ibadah[key] };
    setIbadah(updated);
    localStorage.setItem("qemma_ibadah", JSON.stringify(updated));
  };

  const basePoints = useMemo(() => leaderboard.find(x => x.student_id === session?.user?.id)?.total_points ?? 0, [leaderboard, session]);
  const ibadahBonus = Object.values(ibadah).filter(Boolean).length * 10;
  const totalPoints = basePoints + ibadahBonus;

  const levelInfo = useMemo(() => {
    if (totalPoints >= 1000) return { title: "المستوى 5: أسطورة أوائل الجمهورية", stage: "🍎" };
    if (totalPoints >= 600) return { title: "المستوى 4: طبيب المستقبل", stage: "🩺" };
    if (totalPoints >= 300) return { title: "المستوى 3: وحش المذاكرة", stage: "🔥" };
    if (totalPoints >= 100) return { title: "المستوى 2: مجتهد وطموح", stage: "⭐" };
    return { title: "المستوى 1: بداية الطريق", stage: "🌱" };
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
    const savedTimer = localStorage.getItem("qemma_active_task_timer");
    if (!savedTimer) return;
    try {
      const parsed = JSON.parse(savedTimer) as { taskId: string; startedAt: number; sessionId?: string };
      if (parsed?.taskId && parsed?.startedAt) {
        setActiveTimerTaskId(parsed.taskId);
        if (parsed.sessionId) setActiveLiveSessionId(parsed.sessionId);
        const elapsedSec = Math.max(0, Math.floor((Date.now() - parsed.startedAt) / 1000));
        setTaskSeconds(elapsedSec);
      }
    } catch (_e) {}
  }, []);

  useEffect(() => {
    if (!activeTimerTaskId) return;
    const savedTimer = localStorage.getItem("qemma_active_task_timer");
    let startedAt = Date.now() - taskSeconds * 1000;
    if (savedTimer) {
      try {
        const parsed = JSON.parse(savedTimer);
        if (parsed?.taskId === activeTimerTaskId && parsed?.startedAt) {
          startedAt = parsed.startedAt;
        }
      } catch (_e) {}
    }

    const syncElapsed = () => {
      const elapsedSec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
      setTaskSeconds(elapsedSec);
    };

    syncElapsed();
    const id = window.setInterval(syncElapsed, 1000);
    const onFocus = () => syncElapsed();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);

    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [activeTimerTaskId]);

  useEffect(() => {
    if (!pomoRunning) return;
    const id = window.setInterval(() => {
      setPomoSeconds(prev => {
        if (prev <= 1) {
          setPomoRunning(false);
          if (pomoMode === "focus") {
            setPomoMode("break");
            alert("عاش يا بطل! خلصت ساعة كاملة من التركيز، خذ 10 دقائق استراحة لتجديد طاقتك والأذكار.");
            return 10 * 60;
          } else {
            setPomoMode("focus");
            alert("انتهت الاستراحة! يلا بينا نكمل ساعة جديدة في رحلة القمة.");
            return 60 * 60;
          }
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [pomoRunning, pomoMode]);
  async function loadAll(userId: string) {
    if (!supabase) return;
    setLoading(true);
    setMessage("");
    const p = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
    setProfile(p.data as Profile | null);
    const c = await supabase.from("camps").select("*").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (c.data) setCamp(c.data as Camp);
    if (c.data && p.data?.role === "student") {
      const m = await supabase.from("camp_memberships").select("*").eq("camp_id", c.data.id).eq("student_id", userId).maybeSingle();
      setMembership(m.data);
    }
    if (c.data) {
      const [t, a, lb, notif, rep, discRaw, liveRaw, profilesRes] = await Promise.all([
        supabase.from("tasks").select("*").eq("camp_id", c.data.id).order("created_at", { ascending: false }),
        supabase.from("announcements").select("*").eq("is_published", true).order("created_at", { ascending: false }),
        supabase.rpc("get_camp_leaderboard", { p_camp_id: c.data.id }),
        supabase.from("notifications").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
        supabase.from("student_reports").select("*").eq("student_id", userId),
        supabase.from("discussions").select("*").eq("camp_id", c.data.id).order("created_at", { ascending: false }),
        supabase.from("study_sessions").select("*").eq("camp_id", c.data.id).order("started_at", { ascending: false }),
        supabase.from("profiles").select("id, full_name")
      ]);

      const nameMap: Record<string, string> = {};
      (profilesRes.data || []).forEach((pr: any) => {
        if (pr?.id) nameMap[pr.id] = pr.full_name || "طالب";
      });

      const enrichedDisc = (discRaw.data || []).map((d: any) => ({
        ...d,
        student: { full_name: nameMap[d.student_id] || "مشارِك" }
      }));

      const enrichedLive = (liveRaw.data || []).map((s: any) => ({
        ...s,
        student: { full_name: nameMap[s.student_id] || "طالب" }
      }));

      setTasks(t.data || []);
      setAnnouncements(a.data || []);
      setLeaderboard(lb.data || []);
      setNotifications(notif.data || []);
      setStudentReports(rep.data || []);
      setDiscussions(enrichedDisc);
      setLiveSessions(enrichedLive);

      if (p.data?.role === "doctor") {
        const [m, subs, allRep, notesRaw, reqsRaw] = await Promise.all([
          supabase.from("camp_memberships").select("*, student:profiles!camp_memberships_student_id_fkey(id,full_name)").eq("camp_id", c.data.id),
          supabase.from("task_submissions").select("*, task:tasks!task_submissions_task_id_fkey(title,subject,points,proof_image_url), student:profiles!task_submissions_student_id_fkey(full_name)"),
          supabase.from("student_reports").select("*, student:profiles!student_reports_student_id_fkey(full_name)"),
          supabase.from("student_private_notes").select("*").order("created_at", { ascending: false }),
          supabase.from("weekly_schedule_requests").select("*").order("created_at", { ascending: false })
        ]);
        setMembers(m.data || []);
        setSubmissions(subs.data || []);
        setStudentReports(allRep.data || []);
        setStudentNotes(
          (notesRaw.data || []).map((n: any) => ({
            ...n,
            student: { full_name: nameMap[n.student_id] || "طالب" }
          }))
        );
        setScheduleRequests(
          (reqsRaw.data || []).map((r: any) => ({
            ...r,
            student: { full_name: nameMap[r.student_id] || "طالب" }
          }))
        );
      } else {
        const [mine, myReqs] = await Promise.all([
          supabase.from("task_submissions").select("*").eq("student_id", userId),
          supabase.from("weekly_schedule_requests").select("*").eq("student_id", userId).order("created_at", { ascending: false })
        ]);
        setSubmissions(mine.data || []);
        setScheduleRequests(myReqs.data || []);
      }
    }
    setLoading(false);
  }

  async function authSubmit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setMessage("");
    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name } } });
        if (error) throw error;
        setMessage("تم إرسال طلب الحساب بنجاح.");
        setMode("login");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (err: any) {
      setMessage(err.message || "حدث خطأ أثناء المصادقة.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await supabase?.auth.signOut();
    setSession(null);
    setProfile(null);
  }

  async function refresh() {
    if (session) await loadAll(session.user.id);
  }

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
      subject: myTaskSubject || "الفيزياء",
      points: Number(myTaskPoints) || 10,
      is_active: true
    }]);
    setMyTaskTitle("");
    await refresh();
  }

  async function addSuggestedTaskToBoard(item: { subject: string; title: string }) {
    if (!supabase || !camp || !session) return;
    const matchedSubject = availableSubjects.includes(item.subject) ? item.subject : "الفيزياء";
    await supabase.from("tasks").insert([{
      camp_id: camp.id,
      student_id: session.user.id,
      title: item.title,
      subject: matchedSubject,
      points: 10,
      is_active: true
    }]);
    alert(`تمت إضافة المهمة "${item.title}" إلى جدول مهامك!`);
    await refresh();
  }

  async function handleStudentAiSubmit(e: FormEvent) {
    e.preventDefault();
    if (!studentAiPrompt.trim()) return;
    setStudentAiLoading(true);
    setStudentAiReply("");
    setStudentAiTasks([]);
    try {
      const res = await fetch("/api/student-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: studentAiPrompt,
          mode: studentAiMode,
          studentName: profile?.full_name || "طالب"
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر الحصول على رد المساعد الذكي.");
      setStudentAiReply(data.reply || "");
      setStudentAiTasks(Array.isArray(data.suggestedTasks) ? data.suggestedTasks : []);
    } catch (err: any) {
      setStudentAiReply(`تنبيه: ${err.message || "حدث خطأ أثناء التواصل مع المساعد الذكي."}`);
    } finally {
      setStudentAiLoading(false);
    }
  }

  async function submitWeeklyScheduleRequest(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !camp || !session) return;
    setReqSending(true);
    try {
      const { error } = await supabase.from("weekly_schedule_requests").insert([{
        camp_id: camp.id,
        student_id: session.user.id,
        subjects: reqSubjects,
        available_hours: reqHours,
        backlogs: reqBacklogs || null,
        schedule_notes: reqNotes || null,
        status: "pending"
      }]);
      if (error) {
        alert("تعذر إرسال الطلب: " + error.message);
        return;
      }
      setReqSubjects("");
      setReqHours("");
      setReqBacklogs("");
      setReqNotes("");
      alert("تم إرسال بياناتك لطلب الجدول الأسبوعي للدكتور بنجاح!");
      await refresh();
    } finally {
      setReqSending(false);
    }
  }

  function handleSelectScheduleRequest(reqId: string) {
    setDocSelectedRequestId(reqId);
    const found = scheduleRequests.find(r => r.id === reqId);
    if (found) {
      setDocTargetStudentId(found.student_id);
      setDocSubjects(found.subjects || "");
      setDocHours(found.available_hours || "");
      setDocBacklogs(found.backlogs || "");
      setDocNotes(found.schedule_notes || "");
    }
  }

  function autofillStudentDayData(studentId: string) {
    setDocTargetStudentId(studentId);
    const studentTasks = tasks.filter(t => t.student_id === studentId);
    const todayStr = today();
    const todaySessions = liveSessions.filter(s => s.student_id === studentId && s.started_at?.startsWith(todayStr));
    const minsToday = todaySessions.reduce((acc, s) => acc + (Number(s.focus_minutes) || 0), 0);
    const taskTitles = studentTasks.slice(0, 8).map(t => `${t.title} (${t.subject || "عام"})`).join(" - ");

    setDocSubjects(taskTitles || "مهام اليوم الدراسية");
    setDocHours(`${minsToday} دقيقة مسجلة اليوم`);
    setDocNotes(studentTasks.length > 0 ? `عدد المهام المسجلة: ${studentTasks.length}` : "متابعة يومية");
    setDocReportTitle(`تقرير يومي | ${todayStr}`);
  }

  async function handleDoctorAiGenerate(e: FormEvent) {
    e.preventDefault();
    setDocAiLoading(true);
    setDocGeneratedText("");
    const targetMember = members.find(m => m.student_id === docTargetStudentId);
    const targetName = targetMember?.student?.full_name || "طالب";
    const todayStr = today();
    const minsToday = liveSessions
      .filter(s => s.student_id === docTargetStudentId && s.started_at?.startsWith(todayStr))
      .reduce((acc, s) => acc + (Number(s.focus_minutes) || 0), 0);

    try {
      const res = await fetch("/api/doctor-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: docAiAction,
          studentName: targetName,
          dateStr: todayStr,
          subjects: docSubjects,
          availableHours: docHours,
          backlogs: docBacklogs,
          scheduleNotes: docNotes,
          totalMinutesToday: minsToday
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر توليد النص من الذكاء الاصطناعي.");
      setDocGeneratedText(data.text || "");
      if (!docReportTitle) {
        setDocReportTitle(
          docAiAction === "weekly_schedule"
            ? `جدول أسبوعي منظم | ${targetName}`
            : `تقرير يومي | ${todayStr}`
        );
      }
    } catch (err: any) {
      setDocGeneratedText(`تنبيه: ${err.message || "حدث خطأ أثناء التوليد."}`);
    } finally {
      setDocAiLoading(false);
    }
  }

  async function sendGeneratedToStudent() {
    if (!supabase || !docTargetStudentId || !docGeneratedText.trim()) return;
    setDocSendingReport(true);
    try {
      const titleToSave = docReportTitle.trim() || (docAiAction === "weekly_schedule" ? "جدولك الأسبوعي المعتمد" : `تقرير يومي · ${today()}`);
      const { error: repError } = await supabase.from("student_reports").insert([{
        student_id: docTargetStudentId,
        report_title: titleToSave,
        report_body: docGeneratedText.trim()
      }]);
      if (repError) {
        alert("تعذر إرسال التقرير: " + repError.message);
        return;
      }

      await supabase.from("notifications").insert([{
        user_id: docTargetStudentId,
        title: docAiAction === "weekly_schedule" ? "تم اعتماد جدولك الأسبوعي الجديد!" : "وصلتك تقرير يومي جديد من الدكتور!", 
          const isDoctor = profile?.role === "doctor";
  const activeMember = isDoctor || membership?.status === "active";
  const pending = membership?.status === "pending";
  const mySub = (id: string) => submissions.find(s => s.task_id === id);

  const currentlyStudying = useMemo(() => {
    const activeMap = new Map<string, { id: string; name: string; subject: string; taskTitle: string; elapsedMins: number }>();

    liveSessions.forEach(s => {
      const note = String(s.session_note || "");
      const isLiveNow = note.startsWith("جاري المذاكرة الآن") || Number(s.focus_minutes || 0) === 0;
      if (!isLiveNow) return;

      const uid = s.student_id;
      if (!uid || activeMap.has(uid)) return;

      const startedAtMs = s.started_at ? new Date(s.started_at).getTime() : Date.now();
      const elapsedMins = Math.max(0, Math.floor((Date.now() - startedAtMs) / 60000));
      const cleanTaskTitle = note.replace(/^جاري المذاكرة الآن:\s*/i, "") || "قيد التركيز";

      activeMap.set(uid, {
        id: uid,
        name: uid === session?.user?.id ? (profile?.full_name || "أنت") : (s.student?.full_name || "طالب"),
        subject: s.subject || "عام",
        taskTitle: cleanTaskTitle,
        elapsedMins
      });
    });

    if (activeTimerTaskId && session?.user?.id && !activeMap.has(session.user.id)) {
      const activeTask = tasks.find(t => t.id === activeTimerTaskId);
      activeMap.set(session.user.id, {
        id: session.user.id,
        name: profile?.full_name || "أنت",
        subject: activeTask?.subject || "مهمة خاصة",
        taskTitle: activeTask?.title || "قيد التركيز",
        elapsedMins: Math.floor(taskSeconds / 60)
      });
    }

    return Array.from(activeMap.values());
  }, [liveSessions, activeTimerTaskId, tasks, session, profile, taskSeconds]);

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

  const weeklyStats = useMemo(() => {
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const map: Record<string, { name: string; totalMins: number }> = {};
    liveSessions.forEach(s => {
      if (s.started_at && new Date(s.started_at) >= sevenDaysAgo) {
        const uid = s.student_id;
        if (!map[uid]) map[uid] = { name: s.student?.full_name || "طالب", totalMins: 0 };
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
      const activeSession = liveSessions.find(s => s.student_id === studentId);

      let statusBadge = "ممتاز ومنتظم";
      if (approvedCount < 2) statusBadge = "يحتاج للمتابعة والتشجيع";
      if (studentPoints > 100) statusBadge = "متفوق ونشط جداً";

      return { studentId, studentName, approvedCount, studentPoints, activeSession, statusBadge };
    }).sort((a, b) => b.studentPoints - a.studentPoints);
  }, [members, submissions, leaderboard, liveSessions]);

  const subjectProgress = useMemo(() => {
    const myTasks = tasks.filter(t => t.student_id === session?.user?.id || !t.student_id);
    const map: Record<string, { total: number; completed: number; totalMins: number }> = {};

    availableSubjects.forEach(sub => {
      map[sub] = { total: 0, completed: 0, totalMins: 0 };
    });

    myTasks.forEach(t => {
      const sub = t.subject || "الفيزياء";
      if (!map[sub]) map[sub] = { total: 0, completed: 0, totalMins: 0 };
      map[sub].total += 1;
      map[sub].totalMins += (Number(t.time_spent) || 0);
      const subObj = submissions.find(s => s.task_id === t.id);
      if (subObj && subObj.status === "approved") {
        map[sub].completed += 1;
      }
    });

    return availableSubjects.map(sub => {
      const data = map[sub];
      const percent = data.total > 0 ? Math.round((data.completed / data.total) * 100) : 0;
      return { subject: sub, ...data, percent };
    });
  }, [tasks, submissions, session]);

  return (
    <main className="appShell">
      {!supabase ? (
        <section className="auth card"><h1>ربط المنصة مطلوب</h1></section>
      ) : !session ? (
        <section className="auth card">
          <div className="eyebrow">منصة متابعة دكتور عمر جمال</div>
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
            <Brand />
            <div className="userbox">
              <div className="avatar">{profile.full_name?.slice(0, 1) || "م"}</div>
              <div><b>{profile.full_name}</b><small>{isDoctor ? "إدارة المنصة" : "طالب مجتهد"}</small></div>
            </div>
            {!isDoctor && (
              <div style={{ background: "rgba(16, 185, 129, 0.1)", border: "1px solid #10b981", borderRadius: "12px", padding: "12px", margin: "10px 0", textAlign: "center" }}>
                <div style={{ fontSize: "2rem" }}>{levelInfo.stage}</div>
                <div style={{ fontSize: "0.8rem", fontWeight: "bold", color: "#10b981" }}>{levelInfo.title}</div>
                <div style={{ fontSize: "0.75rem", color: "#94a3b8" }}>مجموع النقاط: {totalPoints}</div>
              </div>
            )}
            <nav>
              {(isDoctor ? [
                ["home", "الرئيسية"],
                ["doctor_ai", "لوحة الـ AI (جداول وتقارير)"],
                ["smart_analytics", "لوحة إحصائيات الطلاب والرسوم البيانية 📊"],
                ["doctor_inbox", "صندوق رسائل الطلاب"],
                ["requests", "طلبات الانضمام"],
                ["reviews", "مراجعة إنجازات الطلاب"],
                ["live_room", "غرفة المذاكرة الحية"],
                ["discussions", "منتدى المناقشات"],
                ["competitions", "لوحة الشرف وأبطال الأسبوع"],
                ["announcements", "الإعلانات"]
              ] : [
                ["home", "الرئيسية"],
                ["student_ai", "مساعد المذاكرة الذكي (AI)"],
                ["weekly_req", "طلب جدول أسبوعي من الدكتور"],
                ["tasks", "جدول المهام"],
                ["subject_progress", "لوحة إنجاز المواد الدراسية 📚"],
                ["submission", "إثبات الإنجاز"],
                ["analytics_dashboard", "تقرير الأداء وإحصائيات الإنجاز 📊"],
                ["backlog_plan", "خطة إنقاذ التراكمات"],
                ["ibadah", "جدول العبادات"],
                ["live_room", "غرفة المذاكرة وساعة التركيز"],
                ["discussions", "منتدى المناقشات"],
                ["reports", "تقارير الأداء"],
                ["doctor_chat", "تواصل مع الدكتور"],
                ["competitions", "المنافسات وأبطال الأسبوع"],
                ["notifications", "الإشعارات"],
                ["profile", "ملفي الشخصي"]
              ]).map(([id, label]) => <button key={id} className={tab === id ? "navActive" : ""} onClick={() => setTab(id)}>{label}</button>)}
            </nav>
            <div style={{ display: "flex", flexDirection: "column", gap: "5px", marginTop: "auto" }}>
              <button className="logout" onClick={logout}>تسجيل الخروج</button>
            </div>
          </aside>

          <section className="content">
            <header className="pageHead" style={{ borderBottom: "2px solid #e2e8f0", paddingBottom: "15px", marginBottom: "20px" }}>
              <div>
                <div className="eyebrow" style={{ color: "#2563eb", fontWeight: "bold" }}>منصة متابعة دكتور عمر جمال</div>
                <h1>{isDoctor ? "لوحة متابعة وإدارة المنصة الاحترافية" : "مساحتك للدراسة والتشجيع اليومي"}</h1>
                <p className="muted">{camp?.name || "المنصة"} · {today()}</p>
              </div>
              <button className="soft" onClick={refresh}>تحديث</button>
            </header>

            <div style={{ background: "linear-gradient(135deg, #0f172a, #1e293b)", border: "1px solid #334155", borderRight: "4px solid #38bdf8", padding: "18px 22px", borderRadius: "14px", marginBottom: "20px", display: "flex", alignItems: "center", gap: "15px" }}>
              <div>
                <h3 style={{ color: "#38bdf8", margin: "0 0 4px 0", fontSize: "1.15rem" }}>أهلاً بك يا {profile.full_name} في منصة متابعة دكتور عمر جمال!</h3>
                <p style={{ margin: 0, color: "#94a3b8", fontSize: "0.9rem" }}>خطوة بخطوة نحو القمة وطب 2027.. تابع إنجازاتك اليومية، نظم مهامك بلا حدود، وكن دائماً في صدارة أوائل الجمهورية.</p>
              </div>
            </div>

            {message && <Notice>{message}</Notice>}

            {!camp ? (
              <section className="card"><h2>لم يتم إنشاء المنصة بعد</h2></section>
            ) : !isDoctor && !activeMember ? (
              <section className="card pendingCard">
                <div className="bigIcon">⌛</div>
                <h2>{pending ? "طلبك قيد المراجعة من الإدارة" : "أهلاً بك في منصة متابعة الدكتور عمر جمال"}</h2>
                {!pending && <button className="primary" onClick={applyToCamp}>إرسال طلب الانضمام للمنصة</button>}
              </section>
            ) : (
              <>
                {tab === "home" && (
                  <>
                    <div className="stats">
                      <Stat label="مهامي المتاحة (بلا حدود)" value={tasks.filter(t => t.student_id === session.user.id || !t.student_id).length} />
                      <Stat label="الإنجازات المعتمدة" value={submissions.filter(s => s.status === "approved").length} />
                      <Stat label="مجموع النقاط" value={totalPoints} />
                      <Stat label="أيام المعسكر" value="∞" />
                    </div>
                    {!isDoctor && (
                      <div className="card" style={{ background: "linear-gradient(135deg, #1e293b, #0f172a)", borderRight: "4px solid #f59e0b" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                          <h3 style={{ color: "#f59e0b", margin: 0 }}>حائط التحفيز والرسائل الصباحية</h3>
                          <button className="soft small" onClick={() => setQuoteIndex((prev) => (prev + 1) % quotes.length)}>رسالة أخرى</button>
                        </div>
                        <p style={{ fontSize: "1.05rem", fontWeight: "600", color: "#ffffff" }}>{quotes[quoteIndex]}</p>
                      </div>
                    )}
                    {isDoctor && (
                      <div className="grid2">
                        <section className="card">
                          <h3>طلبات الانضمام المعلقة</h3>
                          <b className="number">{members.filter(m => m.status === "pending").length}</b>
                          <button className="textBtn" onClick={() => setTab("requests")}>مراجعة الطلبات</button>
                        </section>
                        <section className="card">
                          <h3>صندوق أسئلة الطلاب</h3>
                          <b className="number">{studentNotes.length}</b>
                          <button className="textBtn" onClick={() => setTab("doctor_inbox")}>مراجعة الردود والرسائل</button>
                        </section>
                      </div>
                    )}
                  </>
                )}

                {tab === "subject_progress" && !isDoctor && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "22px" }}>
                      <span style={{ fontSize: "2rem" }}>📚</span>
                      <div>
                        <h2 style={{ color: "#38bdf8", margin: 0, fontSize: "1.4rem" }}>لوحة إنجاز المواد الدراسية (حساب التقدم والنسب)</h2>
                        <p style={{ margin: "
                    {tab === "analytics_dashboard" && !isDoctor && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "26px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "22px" }}>
                      <span style={{ fontSize: "2rem" }}>📈</span>
                      <div>
                        <h2 style={{ color: "#38bdf8", margin: 0, fontSize: "1.4rem" }}>تقرير الأداء وإحصائيات الإنجاز الرهيبة 📊</h2>
                        <p style={{ margin: "4px 0 0", fontSize: "0.9rem", color: "#94a3b8" }}>لوحة تحكمك الذكية المتقدمة لمتابعة تفوقك المستمر نحو طب 2027</p>
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "16px", marginBottom: "28px" }}>
                      <div style={{ background: "#1e293b", border: "1px solid #334155", padding: "20px", borderRadius: "16px", textAlign: "center" }}>
                        <div style={{ fontSize: "0.85rem", color: "#94a3b8" }}>إجمالي النقاط</div>
                        <div style={{ fontSize: "2.5rem", fontWeight: "900", color: "#38bdf8", margin: "8px 0" }}>{totalPoints}</div>
                        <div style={{ fontSize: "0.82rem", color: "#34d399", fontWeight: "bold" }}>{levelInfo.title}</div>
                      </div>
                      <div style={{ background: "#1e293b", border: "1px solid #334155", padding: "20px", borderRadius: "16px", textAlign: "center" }}>
                        <div style={{ fontSize: "0.85rem", color: "#94a3b8" }}>المهام المعتمدة (بلا حدود)</div>
                        <div style={{ fontSize: "2.5rem", fontWeight: "900", color: "#34d399", margin: "8px 0" }}>{submissions.filter(s => s.status === "approved").length}</div>
                        <div style={{ fontSize: "0.82rem", color: "#94a3b8" }}>إنجازات متواصلة</div>
                      </div>
                      <div style={{ background: "#1e293b", border: "1px solid #334155", padding: "20px", borderRadius: "16px", textAlign: "center" }}>
                        <div style={{ fontSize: "0.85rem", color: "#94a3b8" }}>نقاط العبادات والبركة</div>
                        <div style={{ fontSize: "2.5rem", fontWeight: "900", color: "#fbbf24", margin: "8px 0" }}>+{ibadahBonus}</div>
                        <div style={{ fontSize: "0.82rem", color: "#94a3b8" }}>أذكار وصلوات</div>
                      </div>
                    </div>

                    <div style={{ background: "#1e293b", border: "1px solid #334155", padding: "22px", borderRadius: "16px" }}>
                      <h3 style={{ color: "#38bdf8", marginTop: 0, marginBottom: "18px" }}>مؤشرات التقدم والرسوم البيانية للمواد:</h3>
                      <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
                        <div>
                          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", fontSize: "0.92rem", color: "#cbd5e1" }}>
                            <b>إنجاز المهام الدراسية</b>
                            <span style={{ color: "#34d399", fontWeight: "bold" }}>{submissions.filter(s => s.status === "approved").length} مهام</span>
                          </div>
                          <div style={{ width: "100%", background: "#0f172a", height: "14px", borderRadius: "7px", overflow: "hidden" }}>
                            <div style={{ width: `${Math.min((submissions.filter(s => s.status === "approved").length / 15) * 100, 100)}%`, background: "linear-gradient(90deg, #10b981, #34d399)", height: "100%", borderRadius: "7px" }}></div>
                          </div>
                        </div>

                        <div>
                          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", fontSize: "0.92rem", color: "#cbd5e1" }}>
                            <b>الالتزام بالعبادات والأذكار</b>
                            <span style={{ color: "#38bdf8", fontWeight: "bold" }}>{Object.values(ibadah).filter(Boolean).length} من 8 عبادات</span>
                          </div>
                          <div style={{ width: "100%", background: "#0f172a", height: "14px", borderRadius: "7px", overflow: "hidden" }}>
                            <div style={{ width: `${(Object.values(ibadah).filter(Boolean).length / 8) * 100}%`, background: "linear-gradient(90deg, #3b82f6, #60a5fa)", height: "100%", borderRadius: "7px" }}></div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </section>
                )}

                {tab === "doctor_inbox" && isDoctor && (
                  <section className="card">
                    <h2>صندوق استفسارات ورسائل الطلاب (مع إمكانية الرد الفوري)</h2>
                    <p className="muted" style={{ marginBottom: "15px" }}>الرسائل الخاصة التي أرسلها الطلاب لإرسال الردود لتظهر فوراً في إشعاراتهم:</p>
                    {studentNotes.length === 0 ? (
                      <Empty>لا توجد رسائل أو استفسارات من الطلاب حالياً.</Empty>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                        {studentNotes.map(note => (
                          <div key={note.id} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", padding: "16px", borderRadius: "12px" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                              <b style={{ color: "#101b36", fontSize: "1.02rem" }}>{note.note_title}</b>
                              <span style={{ color: "#059669", fontWeight: "bold", fontSize: "0.9rem" }}>{note.student?.full_name || "طالب"}</span>
                            </div>
                            <p style={{ margin: "5px 0 12px", fontSize: "0.95rem", color: "#334155" }}>{note.note_body}</p>

                            {replyingToStudentId === note.id ? (
                              <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "10px", background: "#fff", padding: "12px", borderRadius: "8px", border: "1px solid #cbd5e1" }}>
                                <label style={{ fontSize: "0.85rem", fontWeight: "bold" }}>اكتب ردك للطالب (سيصله في الإشعارات):</label>
                                <textarea value={replyText} onChange={e => setReplyText(e.target.value)} placeholder="اكتب الرد هنا..." style={{ padding: "8px", borderRadius: "6px", border: "1px solid #cbd5e1" }} />
                                <div style={{ display: "flex", gap: "8px" }}>
                                  <button className="primary small" onClick={() => sendReplyToStudent(note.student_id, note.student?.full_name || "الطالب")}>إرسال الرد الفوري</button>
                                  <button className="soft small" onClick={() => setReplyingToStudentId(null)}>إلغاء</button>
                                </div>
                              </div>
                            ) : (
                              <button className="soft small" onClick={() => { setReplyingToStudentId(note.id); setReplyText(""); }}>
                                الرد على هذه الرسالة
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {tab === "backlog_plan" && !isDoctor && (
                  <section className="card">
                    <h2>حاسبة التراكمات وخطة الإنقاذ الذكية</h2>
                    <p className="muted" style={{ marginBottom: "15px" }}>عندك دروس متراكمة ومحتار تخلصها إزاي؟ اكتب اسم المادة وعدد الدروس والأيام المتاحة، والنظام هيقسمها لك فوراً من غير توتر!</p>
                    <form className="form" onSubmit={calculateBacklog} style={{ background: "#faf9f5", padding: "16px", borderRadius: "12px", marginBottom: "18px" }}>
                      <label>اسم المادة<input value={backlogSubject} onChange={e => setBacklogSubject(e.target.value)} required placeholder="مثال: الفيزياء / الكيمياء العضوية / الفقه" /></label>
                      <label>عدد الدروس أو المحاضرات المتراكمة<input type="number" min="1" value={backlogLessons} onChange={e => setBacklogLessons(e.target.value)} required placeholder="مثال: 12" /></label>
                      <label>عدد الأيام اللي عايز تخلصهم فيها<input type="number" min="1" value={backlogDays} onChange={e => setBacklogDays(e.target.value)} required placeholder="مثال: 6" /></label>
                      <button className="primary" style={{ marginTop: "8px" }}>احسب خطة الإنقاذ</button>
                    </form>

                    {backlogPlan && (
                      <div style={{ background: "#ecfdf5", border: "1px solid #10b981", padding: "18px", borderRadius: "14px" }}>
                        <h3 style={{ color: "#065f46", margin: "0 0 8px 0" }}>خطتك المقترحة لإنهاء {backlogPlan.subject}:</h3>
                        <p style={{ margin: 0, fontSize: "0.95rem", color: "#047857", lineHeight: "1.8" }}>
                          عشان تخلص <b>{backlogPlan.lessons} دروس</b> في خلال <b>{backlogPlan.days} أيام</b>، كل اللي مطلوب منك تذاكر <b>{backlogPlan.daily} {backlogPlan.daily === 1 ? "درس واحد" : "دروس"} يومياً</b> فقط! ابدأ دلوقتي وضعهم في جدول مهامك اليومية.
                        </p>
                      </div>
                    )}
                  </section>
                )}

                {tab === "tasks" && !isDoctor && (
                  <section className="card">
                    <h2>جدول المهام ومؤقت المذاكرة (بلا حدود)</h2>
                    <form className="form inlineForm" onSubmit={createMyTask} style={{ marginBottom: "20px", background: "#faf9f5", padding: "15px", borderRadius: "12px" }}>
                      <h3>أضف مهمة جديدة</h3>
                      <label>عنوان المهمة<input value={myTaskTitle} onChange={e => setMyTaskTitle(e.target.value)} required placeholder="مثال: مذاكرة 3 فصول فيزياء وباب جولوجيا" /></label>
                      <label>المادة
                        <select value={myTaskSubject} onChange={e => setMyTaskSubject(e.target.value)} style={{ padding: "8px", borderRadius: "6px", border: "1px solid #cbd5e1", width: "100%", marginTop: "4px" }}>
                          {availableSubjects.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                        </select>
                      </label>
                      <button className="primary" style={{ marginTop: "10px" }}>إضافة المهمة لقائمتي</button>
                    </form>

                    {tasks.filter(t => t.student_id === session.user.id || !t.student_id).length === 0 ? (
                      <Empty>لم تضف أي مهام بعد.</Empty>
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
                                  إيقاف وحفظ الوقت ({Math.floor(taskSeconds / 60)}د {taskSeconds % 60}ث)
                                </button>
                              ) : (
                                <button className="soft small" onClick={() => toggleTaskTimer(t.id, t.time_spent)}>
                                  تشغيل المؤقت للمهمة
                                </button>
                              )}
                              {sub && <span className={"status " + sub.status}>{sub.status === "approved" ? "معتمدة" : "قيد المراجعة"}</span>}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </section>
                )}

                {tab === "submission" && !isDoctor && (
                  <section className="card">
                    <h2>إثبات الإنجاز وإرساله للدكتور</h2>
                    <p className="muted" style={{ marginBottom: "15px" }}>
                      بعد ما تخلص المهمة، اضغط إرسال للدكتور وهيظهر لك إثبات الإنجاز لتصوير اللي ذاكرته وإرفاق صورته مع المهمة:
                    </p>
                    {tasks.filter(t => t.student_id === session.user.id || !t.student_id).map(t => {
                      const sub = mySub(t.id);
                      const proofUrl = sub?.proof_image_url || t.proof_image_url;
                      return (
                        <div className="task" key={t.id}>
                          <div className="taskTop">
                            <div><b>{t.title}</b><small>{t.subject}</small></div>
                            <span className="points">{t.points} نقطة</span>
                          </div>
                          {proofUrl && (
                            <div style={{ marginTop: "10px" }}>
                              <a href={proofUrl} target="_blank" rel="noreferrer" style={{ fontSize: "0.85rem", color: "#0284c7", fontWeight: "bold" }}>
                                عرض صورة إثبات الإنجاز المرفوعة
                              </a>
                            </div>
                          )}
                          <div style={{ marginTop: "10px" }}>
                            {sub ? (
                              <span className={"status " + sub.status}>{sub.status === "approved" ? "معتمدة" : "قيد المراجعة"}</span>
                            ) : (
                              <button className="primary small" onClick={() => openProofModal(t)}>تم إنجازها (إثبات الإنجاز وإرسال للدكتور)</button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </section>
                )}

                {tab === "live_room" && (
                  <>
                    {!isDoctor && (
                      <section className="card" style={{ background: pomoMode === "focus" ? "#101b36" : "#065f46", color: "#fff", textAlign: "center" }}>
                        <h3 style={{ color: "#d9b66c", marginBottom: "6px" }}>
                          {pomoMode === "focus" ? "ساعة التركيز المستمر (60 دقيقة)" : "وقت الاستراحة والأذكار (10 دقائق)"}
                        </h3>
                        <div style={{ fontSize: "2.8rem", fontWeight: "900", margin: "10px 0", letterSpacing: "2px" }}>
                          {String(Math.floor(pomoSeconds / 60)).padStart(2, "0")}:{String(pomoSeconds % 60).padStart(2, "0")}
                        </div>
                        <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap" }}>
                          <button className="primary" style={{ background: "#d9b66c", color: "#101b36" }} onClick={() => setPomoRunning(!pomoRunning)}>
                            {pomoRunning ? "إيقاف مؤقت" : "ابدأ الساعة"}
                          </button>
                          <button className="soft" onClick={() => { setPomoRunning(false); setPomoMode("focus"); setPomoSeconds(60 * 60); }}>
                            إعادة ضبط (ساعة)
                          </button>
                          <button className="soft" onClick={() => { setPomoRunning(false); setPomoMode("break"); setPomoSeconds(10 * 60); }}>
                            استراحة (10د)
                          </button>
                        </div>
                      </section>
                    )}

                    <section className="card" style={{ border: "2px solid #10b981" }}>
                      <h2>من يذاكرون الآن في هذه اللحظة (الحالة النشطة)</h2>
                      <p className="muted" style={{ marginBottom: "15px" }}>هنا يظهر الطلاب الذين يشغلون مؤقت المذاكرة حالياً:</p>
                      {currentlyStudying.length === 0 ? (
                        <Empty>لا توجد جلسات مذاكرة نشطة حالياً. شغل مؤقت إحدى مهامك لتدخل قائمة النشطين الآن!</Empty>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          {currentlyStudying.map((st, i) => (
                            <div key={st.id || i} style={{ background: "#f0fdf4", border: "1px solid #10b981", padding: "12px 16px", borderRadius: "10px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                              <div>
                                <b style={{ color: "#065f46" }}>{st.name} (يذاكر الآن)</b>
                                <div style={{ fontSize: "0.85rem", color: "#334155", marginTop: "3px" }}>المادة: <b>{st.subject}</b> — المهمة: {st.taskTitle}</div>
                              </div>
                              <span style={{ background: "#10b981", color: "#fff", padding: "4px 10px", borderRadius: "20px", fontSize: "0.8rem", fontWeight: "bold" }}>
                                مركز منذ {st.elapsedMins} دقيقة
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <section className="card">
                      <h2>سجل إنجازات وجلسات اليوم</h2>
                      <p className="muted" style={{ marginBottom: "15px" }}>إجمالي دقائق التركيز والدراسة التي أنجزها أبطال المنصة اليوم:</p>
                      {todayStats.length === 0 ? (
                        <Empty>مفيش حد سجل جلسات مذاكرة النهارده لسه.</Empty>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          {todayStats.map(([uid, info], idx) => (
                            <div className="listrow" key={uid} style={{ alignItems: "center" }}>
                              <div>
                                <b>{idx === 0 ? "الأول: " : "نشط: "} {info.name}</b>
                                <small>آخر نشاط: {info.lastSubject}</small>
                              </div>
                              <span className="points">{info.totalMins} دقيقة تركيز</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </>
                )}

                {tab === "discussions" && (
                  <section className="card">
                    <h2>منتدى وجروب المناقشات وتبادل الخبرات</h2>
                    <p className="muted" style={{ marginBottom: "15px" }}>مكان مخصص لطرح الأسئلة، الأفكار، ومناقشة مسائل المواد الدراسية مع الدكتور والزملاء.</p>
                    <form className="form" onSubmit={addDiscussion} style={{ marginBottom: "20px", background: "#faf9f5", padding: "15px", borderRadius: "12px" }}>
                      <h3>طرح موضوع أو سؤال جديد للمناقشة</h3>
                      <label>عنوان الموضوع أو السؤال<input value={newDiscTitle} onChange={e => setNewDiscTitle(e.target.value)} required placeholder="مثال: استفسار في مسألة كيمياء أو شرح فقه" /></label>
                      <label>التفاصيل<textarea value={newDiscBody} onChange={e => setNewDiscBody(e.target.value)} placeholder="اكتب تفاصيل سؤالك أو موضوعك هنا ليراه الزملاء والدكتور..." /></label>
                      <button className="primary small" style={{ marginTop: "5px" }}>نشر في جروب المناقشة</button>
                    </form>

                    {discussions.length === 0 ? (
                      <Empty>لا توجد مناقشات نشطة حالياً. ابدأ بطرح أول سؤال أو فكرة!</Empty>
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

                {tab === "reports" && !isDoctor && (
                  <section className="card">
                    <h2>تقارير الأداء وإنجازاتك</h2>
                    {studentReports.length === 0 ? (
                      <Empty>لا توجد تقارير مسجلة بعد. تواصل مع الدكتور للمزيد من التوجيهات.</Empty>
                    ) : (
                      studentReports.map((r, i) => (
                        <div key={i} className="task">
                          <b>{r.report_title || "تقرير أداء"}</b>
                          <p style={{ whiteSpace: "pre-wrap", lineHeight: "1.8" }}>{r.report_body}</p>
                        </div>
                      ))
                    )}
                  </section>
                )}

                {tab === "doctor_chat" && !isDoctor && (
                  <section className="card">
                    <h2>تواصل مع الدكتور / اسأل الدكتور</h2>
                    <p className="muted" style={{ marginBottom: "15px" }}>أسئلتك واستفساراتك هنا خاصة وترسل بشكل مباشر إلى الدكتور ليطلع عليها ويرد عليك.</p>
                    <form className="form" onSubmit={sendDoctorMessage} style={{ marginBottom: "20px", background: "#faf9f5", padding: "15px", borderRadius: "12px" }}>
                      <h3>إرسال رسالة أو استفسار خاص للدكتور</h3>
                      <label>عنوان الرسالة أو السؤال<input value={doctorMsgTitle} onChange={e => setDoctorMsgTitle(e.target.value)} required placeholder="مثال: استفسار بخصوص جدول المذاكرة اليوم" /></label>
                      <label>تفاصيل الرسالة<textarea value={doctorMsgBody} onChange={e => setDoctorMsgBody(e.target.value)} placeholder="اكتب سؤالك أو استفسارك هنا وسيطلع عليه الدكتور..." /></label>
                      <button className="primary small" style={{ marginTop: "5px" }}>إرسال للدكتور</button>
                    </form>
                  </section>
                )}

                {tab === "competitions" && (
                  <div className="grid2">
                    <section className="card">
                      <h2>لوحة الشرف العامة (إجمالي النقاط)</h2>
                      {leaderboard.length === 0 ? <Empty>لا توجد نقاط مسجلة بعد.</Empty> : leaderboard.map((l, idx) => (
                        <div className="listrow" key={l.student_id}>
                          <div><b>{idx === 0 ? "الأول: " : "متنافس: "} {l.student_name}</b></div>
                          <span className="points">{l.total_points} نقطة</span>
                        </div>
                      ))}
                    </section>

                    {sectionCard("أبطال الأسبوع (أعلى ساعات تركيز)", weeklyStats)}
                  </div>
                )}

                {tab === "notifications" && !isDoctor && (
                  <section className="card">
                    <h2>الإشعارات ورسائل التشجيع وردود الدكتور</h2>
                    {notifications.length === 0 ? <Empty>لا توجد إشعارات جديدة.</Empty> : notifications.map(n => (
                      <div key={n.id} className="task"><b>{n.title || "تنبيه"}</b><p>{n.body}</p></div>
                    ))}
                  </section>
                )}

                {tab === "profile" && !isDoctor && (
                  <section className="card">
                    <h2>ملفي الشخصي</h2>
                    <p><b>الاسم:</b> {profile.full_name}</p>
                    <p><b>المستوى الحالي:</b> {levelInfo.title}</p>
                    <p><b>إجمالي النقاط:</b> {totalPoints} نقطة</p>
                  </section>
                )}

                {tab === "ibadah" && !isDoctor && (
                  <section className="card">
                    <h2>جدول العبادات اليومي والأذكار (+10 نقاط لكل عبادة)</h2>
                    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                      {[
                        { key: "fajr", label: "صلاة الفجر في وقتها" },
                        { key: "dhuhr", label: "صلاة الظهر" },
                        { key: "asr", label: "صلاة العصر" },
                        { key: "maghrib", label: "صلاة المغرب" },
                        { key: "isha", label: "صلاة العشاء" },
                        { key: "azkarSabah", label: "أذكار الصباح" },
                        { key: "azkarMasaa", label: "أذكار المساء" },
                        { key: "quran", label: "ورد القرآن اليومي" }
                      ].map(item => {
                        const done = (ibadah as any)[item.key];
                        return (
                          <div
