"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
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
          supabase.from("task_submissions").select("*, task:tasks!task_submissions_task_id_fkey(title,subject,points), student:profiles!task_submissions_student_id_fkey(full_name)"),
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
    } catch (err: any) { setMessage(err.message || "حدث خطأ أثناء المصادقة."); }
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
        body: `راجع قسم تقارير الأداء للاطلاع على: ${titleToSave}`
      }]);

      if (docAiAction === "weekly_schedule" && docSelectedRequestId) {
        await supabase.from("weekly_schedule_requests").update({
          status: "completed",
          generated_plan: docGeneratedText.trim()
        }).eq("id", docSelectedRequestId);
      }

      alert("تم إرسال التقرير/الجدول للطالب بنجاح وإشعاره فوراً!");
      await refresh();
    } finally {
      setDocSendingReport(false);
    }
  }

  async function sendDoctorMessage(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !session || !doctorMsgTitle.trim()) return;
    const { error } = await supabase.from("student_private_notes").insert([{
      camp_id: camp?.id || null,
      student_id: session.user.id,
      note_title: doctorMsgTitle.trim(),
      note_body: doctorMsgBody.trim()
    }]);
    if (error) {
      alert("تعذر إرسال الرسالة للدكتور: " + error.message);
      return;
    }
    setDoctorMsgTitle("");
    setDoctorMsgBody("");
    alert("تم إرسال رسالتك للدكتور بنجاح!");
    await refresh();
  }

  async function sendReplyToStudent(studentId: string, studentName: string) {
    if (!supabase || !replyText.trim()) return;
    const { error } = await supabase.from("notifications").insert([{
      user_id: studentId,
      title: "رد جديد من الدكتور على استفسارك",
      body: `رد الدكتور: "${replyText.trim()}"`
    }]);
    if (error) {
      alert("تعذر إرسال الرد: " + error.message);
      return;
    }
    alert(`تم إرسال الرد بنجاح إلى الطالب ${studentName}!`);
    setReplyText("");
    setReplyingToStudentId(null);
    await refresh();
  }

  async function addDiscussion(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !camp || !session || !newDiscTitle.trim()) return;
    const { error } = await supabase.from("discussions").insert([{
      camp_id: camp.id,
      student_id: session.user.id,
      title: newDiscTitle.trim(),
      body: newDiscBody.trim()
    }]);
    if (error) {
      alert("تعذر نشر المناقشة: " + error.message);
      return;
    }
    setNewDiscTitle(""); setNewDiscBody("");
    await refresh();
  }

  async function sendEncouragementNudge(studentId: string, studentName: string) {
    if (!supabase) return;
    const { error } = await supabase.from("notifications").insert([{
      user_id: studentId,
      title: "دفعة طاقة وتشجيع من الدكتور!",
      body: "يا " + studentName + "، إحنا فخورين بمجهودك ومتابعينك خطوة بخطوة.. كمل تركيزك وارفع راسنا، القمة مستنياك!"
    }]);
    if (error) {
      alert("تعذر إرسال التشجيع: " + error.message);
      return;
    }
    alert("تم إرسال إشعار التشجيع الفوري إلى " + studentName + " بنجاح!");
  }

  function calculateBacklog(e: FormEvent) {
    e.preventDefault();
    const lessons = Number(backlogLessons);
    const days = Number(backlogDays);
    if (lessons > 0 && days > 0) {
      setBacklogPlan({
        subject: backlogSubject || "المادة المتراكمة",
        lessons,
        days,
        daily: Math.ceil(lessons / days)
      });
    }
  }

  async function toggleTaskTimer(taskId: string, currentSpent: number) {
    if (!supabase || !session) return;
    if (activeTimerTaskId === taskId) {
      const savedTimer = localStorage.getItem("qemma_active_task_timer");
      let finalSeconds = taskSeconds;
      let savedSessionId = activeLiveSessionId;
      if (savedTimer) {
        try {
          const parsed = JSON.parse(savedTimer);
          if (parsed?.taskId === taskId && parsed?.startedAt) {
            finalSeconds = Math.max(0, Math.floor((Date.now() - parsed.startedAt) / 1000));
          }
          if (parsed?.sessionId) {
            savedSessionId = parsed.sessionId;
          }
        } catch (_e) {}
      }

      const addedMins = Math.round(finalSeconds / 60);
      const minsToAdd = addedMins > 0 ? addedMins : 1;
      const newTotal = (currentSpent || 0) + minsToAdd;

      await supabase.from("tasks").update({ time_spent: newTotal }).eq("id", taskId);

      const activeTask = tasks.find(t => t.id === taskId);
      const sessionPayload = {
        camp_id: camp?.id,
        student_id: session.user.id,
        subject: activeTask?.subject || "مهمة شخصية",
        focus_minutes: minsToAdd,
        session_note: `${activeTask?.title || "إنجاز مهمة"} (مكتملة)`
      };

      if (savedSessionId) {
        await supabase.from("study_sessions").update(sessionPayload).eq("id", savedSessionId);
      } else {
        await supabase.from("study_sessions").insert(sessionPayload);
      }

      localStorage.removeItem("qemma_active_task_timer");
      setActiveTimerTaskId(null);
      setActiveLiveSessionId(null);
      setTaskSeconds(0);
      await refresh();
    } else {
      const startedAt = Date.now();
      const activeTask = tasks.find(t => t.id === taskId);
      let createdSessionId: string | null = null;

      if (camp?.id) {
        const { data: insertedSession } = await supabase
          .from("study_sessions")
          .insert({
            camp_id: camp.id,
            student_id: session.user.id,
            subject: activeTask?.subject || "مهمة شخصية",
            focus_minutes: 0,
            session_note: `جاري المذاكرة الآن: ${activeTask?.title || "مهمة"}`
          })
          .select("id")
          .maybeSingle();
        createdSessionId = insertedSession?.id || null;
      }

      localStorage.setItem(
        "qemma_active_task_timer",
        JSON.stringify({ taskId, startedAt, sessionId: createdSessionId })
      );
      setActiveTimerTaskId(taskId);
      setActiveLiveSessionId(createdSessionId);
      setTaskSeconds(0);
      await refresh();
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

  async function reviewMember(id: string, status: "active" | "rejected") {
    if (!supabase) return;
    await supabase.from("camp_memberships").update({ status }).eq("id", id);
    await refresh();
  }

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
                        <p style={{ margin: "4px 0 0", fontSize: "0.88rem", color: "#94a3b8" }}>حدد مهامك لكل مادة، شغل المؤقت، وتابع نسبة إنجازك بدقة نحو القمة</p>
                      </div>
                    </div>

                    <form className="form" onSubmit={createMyTask} style={{ background: "#1e293b", border: "1px solid #334155", padding: "16px", borderRadius: "14px", marginBottom: "24px" }}>
                      <h3 style={{ color: "#38bdf8", marginTop: 0, marginBottom: "12px", fontSize: "1.05rem" }}>إضافة مهمة جديدة لمادة دراسية</h3>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px" }}>
                        <label style={{ color: "#cbd5e1" }}>اختر المادة
                          <select value={myTaskSubject} onChange={e => setMyTaskSubject(e.target.value)} style={{ padding: "10px", borderRadius: "8px", background: "#0f172a", color: "#fff", border: "1px solid #334155", width: "100%", marginTop: "4px" }}>
                            {availableSubjects.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                          </select>
                        </label>
                        <label style={{ color: "#cbd5e1" }}>عنوان المهمة أو الفصل
                          <input value={myTaskTitle} onChange={e => setMyTaskTitle(e.target.value)} required placeholder="مثال: الباب الأول جولوجيا / أحكام النون / فقه" style={{ marginTop: "4px" }} />
                        </label>
                      </div>
                      <button className="primary" style={{ marginTop: "12px", background: "#0284c7" }}>إضافة المهمة لجدول المادة</button>
                    </form>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "16px" }}>
                      {subjectProgress.map(item => (
                        <div key={item.subject} style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "16px", padding: "18px", boxShadow: "0 4px 6px rgba(0,0,0,0.2)" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                            <b style={{ color: "#fff", fontSize: "1.1rem" }}>{item.subject}</b>
                            <span style={{ background: "rgba(56, 189, 248, 0.15)", color: "#38bdf8", padding: "3px 10px", borderRadius: "20px", fontSize: "0.85rem", fontWeight: "bold" }}>{item.percent}% مكتمل</span>
                          </div>
                          <div style={{ fontSize: "0.82rem", color: "#94a3b8", marginBottom: "6px" }}>
                            <span>المهام المنجزة: <b>{item.completed} من {item.total}</b></span>
                            <span style={{ float: "left" }}>وقت التركيز: <b>{item.totalMins} دقيقة</b></span>
                          </div>
                          <div style={{ width: "100%", background: "#0f172a", height: "10px", borderRadius: "5px", overflow: "hidden", marginBottom: "12px" }}>
                            <div style={{ width: `${item.percent}%`, background: "linear-gradient(90deg, #38bdf8, #34d399)", height: "100%", borderRadius: "5px", transition: "width 0.6s ease" }}></div>
                          </div>
                          <button className="soft small" style={{ width: "100%", background: "#334155", color: "#fff", border: "none" }} onClick={() => setTab("tasks")}>
                            إدارة مهام {item.subject}
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {tab === "smart_analytics" && isDoctor && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "22px" }}>
                      <span style={{ fontSize: "2rem" }}>📊</span>
                      <div>
                        <h2 style={{ color: "#38bdf8", margin: 0, fontSize: "1.4rem" }}>لوحة إحصائيات أداء الطلاب والرسوم البيانية</h2>
                        <p style={{ margin: "4px 0 0", fontSize: "0.88rem", color: "#94a3b8" }}>متابعة تفصيلية ولحظية لكل الطلاب بلا حدود لضمان الوصول لأوائل الجمهورية</p>
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "18px", marginBottom: "30px" }}>
                      {smartAnalytics.map(st => {
                        const maxPts = Math.max(...smartAnalytics.map(x => x.studentPoints), 100);
                        const pct = Math.min(Math.round((st.studentPoints / maxPts) * 100), 100);
                        return (
                          <div key={st.studentId} style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "16px", padding: "20px", boxShadow: "0 10px 15px -3px rgba(0,0,0,0.3)" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                              <b style={{ color: "#ffffff", fontSize: "1.1rem" }}>{st.studentName}</b>
                              <span style={{ background: "rgba(56, 189, 248, 0.15)", color: "#38bdf8", padding: "4px 12px", borderRadius: "20px", fontSize: "0.82rem", fontWeight: "bold" }}>{st.studentPoints} نقطة</span>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", color: "#94a3b8", marginBottom: "6px" }}>
                              <span>المهام المعتمدة: <b>{st.approvedCount}</b></span>
                              <span>مؤشر التميز: <b style={{ color: "#34d399" }}>{pct}%</b></span>
                            </div>
                            <div style={{ width: "100%", background: "#0f172a", height: "12px", borderRadius: "6px", overflow: "hidden", marginBottom: "15px" }}>
                              <div style={{ width: `${pct}%`, background: "linear-gradient(90deg, #38bdf8, #34d399)", height: "100%", borderRadius: "6px", transition: "width 0.8s ease" }}></div>
                            </div>
                            <div style={{ display: "flex", gap: "8px" }}>
                              <button className="soft small" style={{ flex: 1, background: "#334155", color: "#fff", border: "none" }} onClick={() => setInspectingStudentId(st.studentId)}>معاينة المهام</button>
                              <button className="primary small" style={{ flex: 1, background: "#0284c7", color: "#fff", border: "none" }} onClick={() => sendEncouragementNudge(st.studentId, st.studentName)}>إرسال تشجيع</button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {inspectingStudentId ? (
                      <div style={{ background: "#1e293b", border: "2px solid #38bdf8", padding: "22px", borderRadius: "16px", marginBottom: "20px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "15px" }}>
                          <h3 style={{ color: "#38bdf8", margin: 0 }}>
                            الملف التفصيلي للطالب: {members.find(m => m.student_id === inspectingStudentId)?.student?.full_name}
                          </h3>
                          <button className="soft small" style={{ background: "#334155", color: "#fff" }} onClick={() => setInspectingStudentId(null)}>إغلاق الملف</button>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          {tasks.filter(t => t.student_id === inspectingStudentId).length === 0 ? (
                            <p style={{ color: "#94a3b8", fontSize: "0.9rem" }}>لم يقم الطالب بإضافة مهام شخصية خاصة به بعد.</p>
                          ) : (
                            tasks.filter(t => t.student_id === inspectingStudentId).map(t => (
                              <div key={t.id} style={{ background: "#0f172a", padding: "12px 16px", borderRadius: "10px", border: "1px solid #334155", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <div>
                                  <b style={{ color: "#fff" }}>{t.title}</b>
                                  <small style={{ display: "block", color: "#94a3b8" }}>المادة: {t.subject} · الوقت المسجل: <b>{t.time_spent || 0} دقيقة</b></small>
                                </div>
                                <span style={{ color: "#34d399", fontWeight: "bold" }}>{t.points} نقطة</span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    ) : null}
                  </section>
                )}

                {tab === "student_ai" && !isDoctor && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <h2 style={{ color: "#38bdf8", marginTop: 0 }}>مساعد المذاكرة الذكي (AI)</h2>
                    <p style={{ color: "#94a3b8", fontSize: "0.9rem", marginBottom: "16px" }}>
                      اكتب رسالتك كاملة دفعة واحدة بكل تفاصيلها (سؤالك أو النقطة الواقفة معاك، أو مهامك وتراكماتك ووقتك المتاح لتنظيمها)، وسيصلك شرح وافٍ أو خطة منظمة.
                    </p>

                    <div style={{ display: "flex", gap: "10px", marginBottom: "14px", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className={studentAiMode === "explain" ? "primary small" : "soft small"}
                        onClick={() => setStudentAiMode("explain")}
                      >
                        شرح سؤال أو نقطة واقفة
                      </button>
                      <button
                        type="button"
                        className={studentAiMode === "organize" ? "primary small" : "soft small"}
                        onClick={() => setStudentAiMode("organize")}
                      >
                        تنظيم يوم ومهام وتراكمات
                      </button>
                    </div>

                    <form onSubmit={handleStudentAiSubmit} className="form">
                      <label style={{ color: "#cbd5e1" }}>
                        رسالتك الكاملة
                        <textarea
                          rows={6}
                          value={studentAiPrompt}
                          onChange={e => setStudentAiPrompt(e.target.value)}
                          required
                          placeholder="اكتب هنا كل التفاصيل مرة واحدة: إيه اللي واقف معاك أو إيه المواد والتراكمات والوقت المتاح النهارده..."
                          style={{ marginTop: "6px", background: "#1e293b", color: "#fff", border: "1px solid #334155", borderRadius: "10px", padding: "12px", width: "100%" }}
                        />
                      </label>
                      <button className="primary" disabled={studentAiLoading} style={{ marginTop: "10px" }}>
                        {studentAiLoading ? "جارٍ إعداد الرد الوافي..." : "إرسال وتحليل"}
                      </button>
                    </form>

                    {studentAiReply && (
                      <div style={{ marginTop: "20px", background: "#1e293b", border: "1px solid #334155", borderRadius: "14px", padding: "18px" }}>
                        <h3 style={{ color: "#34d399", marginTop: 0, marginBottom: "10px" }}>الرد والتوجيه:</h3>
                        <div style={{ whiteSpace: "pre-wrap", lineHeight: "1.85", color: "#f1f5f9", fontSize: "0.95rem" }}>
                          {studentAiReply}
                        </div>

                        {studentAiTasks.length > 0 && (
                          <div style={{ marginTop: "18px", paddingTop: "14px", borderTop: "1px solid #334155" }}>
                            <b style={{ color: "#38bdf8", display: "block", marginBottom: "10px" }}>مهام مقترحة يمكنك إضافتها لجدولك:</b>
                            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                              {studentAiTasks.map((stTask, idx) => (
                                <div key={idx} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#0f172a", padding: "10px 14px", borderRadius: "10px", gap: "10px", flexWrap: "wrap" }}>
                                  <span style={{ fontSize: "0.9rem", color: "#e2e8f0" }}>
                                    <b>[{stTask.subject}]</b> {stTask.title}
                                  </span>
                                  <button type="button" className="primary small" onClick={() => addSuggestedTaskToBoard(stTask)}>
                                    إضافة للمهام
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                )}

                {tab === "weekly_req" && !isDoctor && (
                  <section className="card">
                    <h2>طلب جدول أسبوعي من الدكتور</h2>
                    <p className="muted" style={{ marginBottom: "15px" }}>
                      أرسل بياناتك للدكتور ليصمم لك جدولاً أسبوعياً منظماً بناءً على موادك ووقتك وتراكماتك.
                    </p>
                    <form onSubmit={submitWeeklyScheduleRequest} className="form" style={{ background: "#faf9f5", padding: "16px", borderRadius: "12px", marginBottom: "20px" }}>
                      <label>
                        المواد المطلوبة (أساسية وشرعية)
                        <input value={reqSubjects} onChange={e => setReqSubjects(e.target.value)} required placeholder="مثال: فيزياء، كيمياء، استاتيكا، فقه، حديث" />
                      </label>
                      <label>
                        الوقت المتاح يومياً أو أسبوعياً
                        <input value={reqHours} onChange={e => setReqHours(e.target.value)} required placeholder="مثال: 8 ساعات يومياً ما عدا الجمعة 5 ساعات" />
                      </label>
                      <label>
                        الدروس أو المحاضرات المتراكمة
                        <textarea value={reqBacklogs} onChange={e => setReqBacklogs(e.target.value)} placeholder="مثال: محاضرة استاتيكا متراكمة + درسان فيزياء" />
                      </label>
                      <label>
                        مواعيد دروس/محاضرات أو ملاحظات أخرى
                        <textarea value={reqNotes} onChange={e => setReqNotes(e.target.value)} placeholder="مثال: درس فيزياء سنتر الثلاثاء عصراً" />
                      </label>
                      <button className="primary" disabled={reqSending} style={{ marginTop: "8px" }}>
                        {reqSending ? "جارٍ الإرسال..." : "إرسال الطلب للدكتور"}
                      </button>
                    </form>

                    <h3>طلباتي السابقة</h3>
                    {scheduleRequests.length === 0 ? (
                      <Empty>لم ترسل طلب جدول أسبوعي بعد.</Empty>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                        {scheduleRequests.map(r => (
                          <div key={r.id} className="task">
                            <div className="taskTop">
                              <div>
                                <b>المواد: {r.subjects}</b>
                                <small>الوقت المتاح: {r.available_hours}</small>
                              </div>
                              <span className={"status " + (r.status === "completed" ? "approved" : "submitted")}>
                                {r.status === "completed" ? "تم إعداد الجدول" : "قيد المراجعة"}
                              </span>
                            </div>
                            {r.generated_plan && (
                              <div style={{ marginTop: "10px", whiteSpace: "pre-wrap", background: "#f8fafc", padding: "12px", borderRadius: "8px", fontSize: "0.9rem" }}>
                                {r.generated_plan}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {tab === "doctor_ai" && isDoctor && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <h2 style={{ color: "#38bdf8", marginTop: 0 }}>لوحة الذكاء الاصطناعي للدكتور (جداول أسبوعية وتقارير يومية)</h2>
                    <p style={{ color: "#94a3b8", fontSize: "0.9rem", marginBottom: "18px" }}>
                      اختر طالباً أو طلب جدول أسبوعي، ولّد جدولاً أسبوعياً منظماً أو تقريراً يومياً متكاملاً بالبيانات الفعلية، ثم راجعه وأرسله للطالب مباشرة.
                    </p>

                    <div style={{ display: "flex", gap: "10px", marginBottom: "16px", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className={docAiAction === "daily_report" ? "primary small" : "soft small"}
                        onClick={() => setDocAiAction("daily_report")}
                      >
                        تجهيز تقرير يومي
                      </button>
                      <button
                        type="button"
                        className={docAiAction === "weekly_schedule" ? "primary small" : "soft small"}
                        onClick={() => setDocAiAction("weekly_schedule")}
                      >
                        توليد جدول أسبوعي
                      </button>
                    </div>

                    <form onSubmit={handleDoctorAiGenerate} className="form" style={{ background: "#1e293b", padding: "18px", borderRadius: "14px", border: "1px solid #334155" }}>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" }}>
                        <label style={{ color: "#cbd5e1" }}>
                          اختر الطالب
                          <select
                            value={docTargetStudentId}
                            onChange={e => autofillStudentDayData(e.target.value)}
                            required
                            style={{ padding: "10px", borderRadius: "8px", background: "#0f172a", color: "#fff", border: "1px solid #334155", width: "100%", marginTop: "4px" }}
                          >
                            <option value="">-- اختر طالباً --</option>
                            {members.filter(m => m.status === "active").map(m => (
                              <option key={m.student_id} value={m.student_id}>{m.student?.full_name || m.student_id}</option>
                            ))}
                          </select>
                        </label>

                        <label style={{ color: "#cbd5e1" }}>
                          اختيار من طلبات الجداول الأسبوعية (اختياري)
                          <select
                            value={docSelectedRequestId}
                            onChange={e => handleSelectScheduleRequest(e.target.value)}
                            style={{ padding: "10px", borderRadius: "8px", background: "#0f172a", color: "#fff", border: "1px solid #334155", width: "100%", marginTop: "4px" }}
                          >
                            <option value="">-- بدون طلب محدد --</option>
                            {scheduleRequests.map(r => (
                              <option key={r.id} value={r.id}>
                                {r.student?.full_name || "طالب"} — {r.subjects?.slice(0, 30)}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <label style={{ color: "#cbd5e1", marginTop: "10px" }}>
                        المواد / المهام المطلوبة
                        <input
                          value={docSubjects}
                          onChange={e => setDocSubjects(e.target.value)}
                          required
                          placeholder="مثال: محاضرة استاتيكا متراكمة، فيزياء الباب الأول، محاضرة شرعي"
                          style={{ marginTop: "4px" }}
                        />
                      </label>

                      <label style={{ color: "#cbd5e1" }}>
                        الوقت المتاح أو المسجل
                        <input
                          value={docHours}
                          onChange={e => setDocHours(e.target.value)}
                          placeholder="مثال: 8 ساعات متاحة / 180 دقيقة مسجلة اليوم"
                          style={{ marginTop: "4px" }}
                        />
                      </label>

                      <label style={{ color: "#cbd5e1" }}>
                        التراكمات أو النقاط الحرجة
                        <textarea
                          rows={2}
                          value={docBacklogs}
                          onChange={e => setDocBacklogs(e.target.value)}
                          placeholder="اكتب التراكمات أو الملاحظات المهمة..."
                          style={{ marginTop: "4px", background: "#0f172a", color: "#fff", border: "1px solid #334155", borderRadius: "8px", padding: "10px", width: "100%" }}
                        />
                      </label>

                      <label style={{ color: "#cbd5e1" }}>
                        ملاحظات إضافية
                        <textarea
                          rows={2}
                          value={docNotes}
                          onChange={e => setDocNotes(e.target.value)}
                          placeholder="مواعيد دروس أو ملاحظات حول أداء اليوم..."
                          style={{ marginTop: "4px", background: "#0f172a", color: "#fff", border: "1px solid #334155", borderRadius: "8px", padding: "10px", width: "100%" }}
                        />
                      </label>

                      <button className="primary" disabled={docAiLoading} style={{ marginTop: "12px", background: "#0284c7" }}>
                        {docAiLoading ? "جارٍ التوليد بالذكاء الاصطناعي..." : docAiAction === "weekly_schedule" ? "توليد الجدول الأسبوعي" : "توليد التقرير اليومي"}
                      </button>
                    </form>

                    {docGeneratedText && (
                      <div style={{ marginTop: "22px", background: "#1e293b", padding: "18px", borderRadius: "14px", border: "1px solid #38bdf8" }}>
                        <label style={{ color: "#38bdf8", fontWeight: "bold", display: "block", marginBottom: "6px" }}>
                          عنوان التقرير أو الجدول قبل الإرسال:
                        </label>
                        <input
                          value={docReportTitle}
                          onChange={e => setDocReportTitle(e.target.value)}
                          style={{ marginBottom: "12px", width: "100%" }}
                        />

                        <label style={{ color: "#cbd5e1", fontWeight: "bold", display: "block", marginBottom: "6px" }}>
                          مراجعة وتعديل النص النهائي:
                        </label>
                        <textarea
                          rows={14}
                          value={docGeneratedText}
                          onChange={e => setDocGeneratedText(e.target.value)}
                          style={{ width: "100%", background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "10px", padding: "12px", lineHeight: "1.8" }}
                        />

                        <button
                          type="button"
                          className="primary"
                          disabled={docSendingReport || !docTargetStudentId}
                          onClick={sendGeneratedToStudent}
                          style={{ marginTop: "12px", background: "#10b981", color: "#fff" }}
                        >
                          {docSendingReport ? "جارٍ الإرسال..." : "إرسال للطالب على الموقع"}
                        </button>
                      </div>
                    )}
                  </section>
                )}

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
                                <textarea value={replyText} onChange={e => setReplyText(e.target.value)} placeholder="اكتب الرد هنا..." style={{ padding: "8px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
