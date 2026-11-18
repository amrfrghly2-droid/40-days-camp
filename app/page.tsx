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

  const [inspectingStudentId, setInspectingStudentId] = useState<string | null>(null);

  const [myTaskTitle, setMyTaskTitle] = useState("");
  const [myTaskSubject, setMyTaskSubject] = useState("");
  const [myTaskPoints, setMyTaskPoints] = useState("10");

  const [doctorMsgTitle, setDoctorMsgTitle] = useState("");
  const [doctorMsgBody, setDoctorMsgBody] = useState("");

  const [replyText, setReplyText] = useState("");
  const [replyingToStudentId, setReplyingToStudentId] = useState<string | null>(null);

  const [newDiscTitle, setNewDiscTitle] = useState("");
  const [newDiscBody, setNewDiscBody] = useState("");

  const [activeTimerTaskId, setActiveTimerTaskId] = useState<string | null>(null);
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

  const quotes = [
    "يا بطلة، افتكري إن حلم الطب وأوائل الجمهورية يستاهل كل دقيقة تعب!",
    "مفيش حاجة اسمها متراكمات مستحيلة، قسميها حتت صغيرة وابدئي بأول درس.",
    "الوقت اللي بتقضيه على مكتبك دلوقتي هو اللي هيرفع راسك وراس أهلك يوم النتيجة!",
    "القمة استمرار في السعي لحد آخر لحظة."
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
    if (totalPoints >= 1000) return { title: "المستوى 5: أسطورة أوائل الجمهورية", stage: "🍎" };
    if (totalPoints >= 600) return { title: "المستوى 4: دكتورة المستقبل", stage: "🩺" };
    if (totalPoints >= 300) return { title: "المستوى 3: وحش المذاكرة", stage: "🔥" };
    if (totalPoints >= 100) return { title: "المستوى 2: مجتهدة وطموحة", stage: "⭐" };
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
    if (!activeTimerTaskId) return;
    const id = window.setInterval(() => setTaskSeconds(s => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [activeTimerTaskId]);

  useEffect(() => {
    if (!pomoRunning) return;
    const id = window.setInterval(() => {
      setPomoSeconds(prev => {
        if (prev <= 1) {
          setPomoRunning(false);
          if (pomoMode === "focus") {
            setPomoMode("break");
            alert("عاش يا بطلة! خلصتِ ساعة كاملة من التركيز، خدي 10 دقائق استراحة لتقوية طاقتك والأذكار.");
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
      const [t, a, lb, notif, rep, disc] = await Promise.all([
        supabase.from("tasks").select("*").eq("camp_id", c.data.id).order("created_at", { ascending: false }),
        supabase.from("announcements").select("*").eq("is_published", true).order("created_at", { ascending: false }).limit(10),
        supabase.rpc("get_camp_leaderboard", { p_camp_id: c.data.id }),
        supabase.from("notifications").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(15),
        supabase.from("student_reports").select("*").eq("student_id", userId),
        supabase.from("discussions").select("*, student:profiles!discussions_student_id_fkey(full_name)").eq("camp_id", c.data.id).order("created_at", { ascending: false }).limit(30)
      ]);
      setTasks(t.data || []); 
      setAnnouncements(a.data || []); 
      setLeaderboard(lb.data || []);
      setNotifications(notif.data || []);
      setStudentReports(rep.data || []);
      setDiscussions(disc.data || []);
      
      const live = await supabase.from("study_sessions").select("*, student:profiles!study_sessions_student_id_fkey(full_name)").eq("camp_id", c.data.id).limit(100);
      setLiveSessions(live.data || []);

      if (p.data?.role === "doctor") {
        const [m, subs, allRep, notes] = await Promise.all([
          supabase.from("camp_memberships").select("*, student:profiles!camp_memberships_student_id_fkey(id,full_name)").eq("camp_id", c.data.id),
          supabase.from("task_submissions").select("*, task:tasks!task_submissions_task_id_fkey(title,subject,points), student:profiles!task_submissions_student_id_fkey(full_name)").limit(150),
          supabase.from("student_reports").select("*, student:profiles!student_reports_student_id_fkey(full_name)"),
          supabase.from("student_private_notes").select("*, student:profiles!student_private_notes_student_id_fkey(full_name)").order("created_at", { ascending: false })
        ]);
        setMembers(m.data || []); 
        setSubmissions(subs.data || []);
        setStudentReports(allRep.data || []);
        setStudentNotes(notes.data || []);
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

  async function sendDoctorMessage(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !session ||
