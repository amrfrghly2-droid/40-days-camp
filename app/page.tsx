'use client';

import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent, FormEvent, ReactNode } from "react";
import { supabase } from "../lib/supabase";
import { Challenge100TrackerWidget } from "../components/Challenge100TrackerWidget";

type Profile = { id: string; full_name: string; role: "student" | "doctor" };
type Camp = { id: string; name: string; description?: string; status: string; capacity: number };
type Row = Record<string, any>;
type ConfirmState = {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<void> | void;
} | null;

type TodayAchievementRow = {
  id: string;
  subject: string;
  activityType: string;
  sourceBook: string;
  completedCount: string;
};

type TomorrowPlanRow = {
  id: string;
  subject: string;
  sourceBook: string;
  planDetails: string;
};

type ConfessionEntry = {
  id: string;
  author: string;
  text: string;
  dayKey: string;
};

function getCairoDateParts(dateInput: string | Date) {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) {
    const nowD = new Date();
    return {
      year: nowD.getFullYear(),
      month: nowD.getMonth() + 1,
      day: nowD.getDate(),
      hour: nowD.getHours(),
      minute: nowD.getMinutes(),
      dateStr: nowD.toISOString().slice(0, 10)
    };
  }
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Cairo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).formatToParts(d);
    const getPart = (type: string) => Number(parts.find(p => p.type === type)?.value || 0);
    const year = getPart("year");
    const month = getPart("month");
    const day = getPart("day");
    const hour = getPart("hour");
    const minute = getPart("minute");
    const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    return { year, month, day, hour, minute, dateStr };
  } catch (_e) {
    const cairoMs = d.getTime() + 2 * 60 * 60 * 1000;
    const cd = new Date(cairoMs);
    const year = cd.getUTCFullYear();
    const month = cd.getUTCMonth() + 1;
    const day = cd.getUTCDate();
    const hour = cd.getUTCHours();
    const minute = cd.getUTCMinutes();
    const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    return { year, month, day, hour, minute, dateStr };
  }
}

let serverClockOffsetMs = 0;

function getAuthoritativeNow(): Date {
  return new Date(Date.now() + serverClockOffsetMs);
}

function getStudyDayKey(dateInput?: string | Date): string {
  const targetDate = dateInput !== undefined ? dateInput : getAuthoritativeNow();
  const cairoParts = getCairoDateParts(targetDate);
  let year = cairoParts.year;
  let month = cairoParts.month;
  let day = cairoParts.day;
  let hour = cairoParts.hour - 5;

  if (hour < 0) {
    hour += 24;
    const prevDate = new Date(Date.UTC(year, month - 1, day - 1));
    year = prevDate.getUTCFullYear();
    month = prevDate.getUTCMonth() + 1;
    day = prevDate.getUTCDate();
  }

  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const today = () => getStudyDayKey(getAuthoritativeNow());

function formatDurationHoursMins(totalMinutesInput: number): string {
  const mins = Math.max(0, Math.floor(Number(totalMinutesInput) || 0));
  if (mins < 60) {
    return `${mins} دقيقة`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;

  const hourText =
    hours === 1
      ? "ساعة"
      : hours === 2
      ? "ساعتين"
      : `${hours} ساعات`;

  if (remMins === 0) {
    return hourText;
  }
  return `${hourText} و${remMins} دقيقة`;
}

function formatClockFromSeconds(totalSecInput: number): string {
  const sec = Math.max(0, Math.floor(Number(totalSecInput) || 0));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (hrs > 0) {
    return `${hrs}س ${String(mins).padStart(2, "0")}د ${String(remSec).padStart(2, "0")}ث`;
  }
  return `${mins}د ${String(remSec).padStart(2, "0")}ث`;
}

const MAX_SINGLE_SESSION_SECONDS = 120 * 60;
const MAX_SINGLE_SESSION_MINUTES = 120;

const AVAILABLE_SUBJECTS = [
  "القرآن الكريم",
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
  "التوحيد",
  "التاريخ",
  "الجغرافيا",
  "علم النفس",
  "الفلسفة",
  "الفرنساوي"
];

const ACTIVITY_TYPES = ["شرح", "حفظ", "مراجعة", "حل", "حفظ ومراجعة", "شرح وحل"];

const QURAN_SURAHS = [
  "الفاتحة", "البقرة", "آل عمران", "النساء", "المائدة", "الأنعام", "الأعراف", "الأنفال",
  "التوبة", "يونس", "هود", "يوسف", "الرعد", "إبراهيم", "الحجر", "النحل", "الإسراء",
  "الكهف", "مريم", "طه", "الأنبياء", "الحج", "المؤمنون", "النور", "الفرقان", "الشعراء",
  "النمل", "القصص", "العنكبوت", "الروم", "لقمان", "السجدة", "الأحزاب", "سبأ", "فاطر",
  "يس", "الصافات", "ص", "الزمر", "غافر", "فصلت", "الشورى", "الزخرف", "الدخان", "الجاثية",
  "الأحقاف", "محمد", "الفتح", "الحجرات", "ق", "الذاريات", "الطور", "النجم", "القمر",
  "الرحمن", "الواقعة", "الحديد", "المجادلة", "الحشر", "الممتحنة", "الصف", "الجمعة",
  "المنافقون", "التغابن", "الطلاق", "التحريم", "الملك", "القلم", "الحاقة", "المعارج",
  "نوح", "الجن", "المزمل", "المدثر", "القيامة", "الإنسان", "المرسلات", "النبأ",
  "النازعات", "عبس", "التكوير", "الانفطار", "المطففين", "الانشقاق", "البروج", "الطارق",
  "الأعلى", "الغاشية", "الفجر", "البلد", "الشمس", "الليل", "الضحى", "الشرح", "التين",
  "العلق", "القدر", "البينة", "الزلزلة", "العاديات", "القارعة", "التكاثر", "العصر",
  "الهمزة", "الفيل", "قريش", "الماعون", "الكوثر", "الكافرون", "النصر", "المسد",
  "الإخلاص", "الفلق", "الناس"
];

export default function Home() {
  const [session, setSession] = useState<any>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [camp, setCamp] = useState<Camp | null>(null);
  const [membership, setMembership] = useState<Row | null>(null);
  const [tab, setTab] = useState("home");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [confirmState, setConfirmState] = useState<ConfirmState>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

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
  const [myTaskSubject, setMyTaskSubject] = useState("القرآن الكريم");
  const [taskFilterTab, setTaskFilterTab] = useState<"today" | "tomorrow" | "completed">("today");
  const [myTaskSchedule, setMyTaskSchedule] = useState<"today" | "tomorrow">("today");

  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState("");
  const [editTaskSubject, setEditTaskSubject] = useState("القرآن الكريم");

  const [replyText, setReplyText] = useState("");
  const [replyingToStudentId, setReplyingToStudentId] = useState<string | null>(null);

  const [newDiscTitle, setNewDiscTitle] = useState("");
  const [newDiscBody, setNewDiscBody] = useState("");

  const [activeTimerTaskId, setActiveTimerTaskId] = useState<string | null>(null);
  const [activeLiveSessionId, setActiveLiveSessionId] = useState<string | null>(null);
  const [taskSeconds, setTaskSeconds] = useState(0);
  const [taskSecondsById, setTaskSecondsById] = useState<Record<string, number>>({});
  const [timerActionBusy, setTimerActionBusy] = useState(false);

  const [backlogSubject, setBacklogSubject] = useState("");
  const [backlogLessons, setBacklogLessons] = useState("");
  const [backlogDays, setBacklogDays] = useState("");
  const [backlogPlan, setBacklogPlan] = useState<{ subject: string; daily: number; lessons: number; days: number } | null>(null);

  const [ibadah, setIbadah] = useState({
    fajr: false,
    dhuhr: false,
    asr: false,
    maghrib: false,
    isha: false,
    qiyam: false,
    duha: false,
    azkarSabah: false,
    azkarMasaa: false,
    quran: false
  });

  const [proofTask, setProofTask] = useState<Row | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string>("");
  const [proofSubmitting, setProofSubmitting] = useState(false);

  const [pinnedDayHonoreeId, setPinnedDayHonoreeId] = useState<string>("");
  const [honoringStudentId, setHonoringStudentId] = useState<string | null>(null);
  const [azkarModalType, setAzkarModalType] = useState<"sabah" | "masaa" | null>(null);

  const [quranTracker, setQuranTracker] = useState<{
    unitType: "quarter" | "page" | "half_juz";
    stepIndex: number;
    lastCompletedDayKey: string;
    customStartLabel: string;
  }>({
    unitType: "quarter",
    stepIndex: 0,
    lastCompletedDayKey: "",
    customStartLabel: "البقرة — الربع الأول"
  });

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

  const [manualBonusPointsMap, setManualBonusPointsMap] = useState<Record<string, string>>({});
  const [manualBonusReasonMap, setManualBonusReasonMap] = useState<Record<string, string>>({});
  const [manualBonusBusyId, setManualBonusBusyId] = useState<string | null>(null);
  const [bonusPointsByStudent, setBonusPointsByStudent] = useState<Record<string, number>>({});
  const [achStudentId, setAchStudentId] = useState<string>("");
  const [achPointsInput, setAchPointsInput] = useState<string>("");
  const [achDoctorNote, setAchDoctorNote] = useState<string>("");
  const [achSending, setAchSending] = useState<boolean>(false);

  // Today achievement & tomorrow plan builder
  const [todayAchievementRows, setTodayAchievementRows] = useState<TodayAchievementRow[]>([
    { id: "ach-row-1", subject: "القرآن الكريم", activityType: "حفظ ومراجعة", sourceBook: "", completedCount: "" }
  ]);
  const [tomorrowPlanRows, setTomorrowPlanRows] = useState<TomorrowPlanRow[]>([
    { id: "plan-row-1", subject: "الفيزياء", sourceBook: "", planDetails: "" }
  ]);
  const [platformSyncNotes, setPlatformSyncNotes] = useState<string>("");
  const [sendingDailyPayload, setSendingDailyPayload] = useState<boolean>(false);
  const [copiedInboxNoteId, setCopiedInboxNoteId] = useState<string | null>(null);

  // Quick daily check-in widget on Home
  const [dailyCheckinChoice, setDailyCheckinChoice] = useState<"all_done" | "partial" | "not_started" | null>(null);
  const [dailyCheckinNote, setDailyCheckinNote] = useState<string>("");
  const [sendingDailyCheckin, setSendingDailyCheckin] = useState<boolean>(false);

  const [archivedNoteIds, setArchivedNoteIds] = useState<string[]>(() => {
    try {
      const saved = typeof window !== "undefined" ? localStorage.getItem("qemma_doctor_archived_notes") : null;
      return saved ? JSON.parse(saved) : [];
    } catch (_e) {
      return [];
    }
  });
  const [showArchivedNotes, setShowArchivedNotes] = useState<boolean>(false);

  // Challenge 100h / 12d + confessions
  const [challenge100StartKey, setChallenge100StartKey] = useState<string>(() => {
    try {
      return (typeof window !== "undefined" && localStorage.getItem("qemma_100h_start_day")) || "2026-12-08";
    } catch (_e) {
      return "2026-12-08";
    }
  });
  const [firstBreakerStudentId, setFirstBreakerStudentId] = useState<string>(() => {
    try {
      return (typeof window !== "undefined" && localStorage.getItem("qemma_100h_first_breaker")) || "";
    } catch (_e) {
      return "";
    }
  });

  const [confessionInput, setConfessionInput] = useState<string>("");
  const [confessionBlocked, setConfessionBlocked] = useState<string>("");
  const [confessionHelpSubject, setConfessionHelpSubject] = useState<string>("الفيزياء");
  const [confessionTomorrowGoal, setConfessionTomorrowGoal] = useState<string>("");
  const [confessionAnon, setConfessionAnon] = useState<boolean>(true);
  const [confessionsList, setConfessionsList] = useState<ConfessionEntry[]>(() => {
    try {
      const raw = typeof window !== "undefined" ? localStorage.getItem("qemma_study_confessions") : null;
      return raw ? JSON.parse(raw) : [];
    } catch (_e) {
      return [];
    }
  });

  // Cumulative ibadah points preserved across days without automatic reset wipe
  const [cumulativeIbadahPoints, setCumulativeIbadahPoints] = useState<number>(() => {
    try {
      const raw = typeof window !== "undefined" ? localStorage.getItem("qemma_ibadah_cumulative_points") : null;
      return raw ? Number(raw) || 0 : 0;
    } catch (_e) {
      return 0;
    }
  });
  const [lastIbadahCountedDay, setLastIbadahCountedDay] = useState<string>(() => {
    try {
      return (typeof window !== "undefined" && localStorage.getItem("qemma_ibadah_last_counted_day")) || "";
    } catch (_e) {
      return "";
    }
  });

  const [approvedSessionMinsMap, setApprovedSessionMinsMap] = useState<Record<string, number>>(() => {
    try {
      const raw = typeof window !== "undefined" ? localStorage.getItem("qemma_doctor_approved_session_mins") : null;
      return raw ? JSON.parse(raw) : {};
    } catch (_e) {
      return {};
    }
  });
  const [approvingSessionId, setApprovingSessionId] = useState<string | null>(null);
  const [approvedTaskHoursMap, setApprovedTaskHoursMap] = useState<Record<string, { minutes: number; note?: string; approvedAt: string }>>(() => {
    try {
      const raw = typeof window !== "undefined" ? localStorage.getItem("qemma_doctor_approved_task_hours") : null;
      return raw ? JSON.parse(raw) : {};
    } catch (_e) {
      return {};
    }
  });
  const [taskApprovalDraftMins, setTaskApprovalDraftMins] = useState<Record<string, string>>({});
  const [taskApprovalDraftNote, setTaskApprovalDraftNote] = useState<Record<string, string>>({});
  const [approvingTaskId, setApprovingTaskId] = useState<string | null>(null);

  const [currentStudyDayKey, setCurrentStudyDayKey] = useState<string>(() => getStudyDayKey(getAuthoritativeNow()));

  const toggleArchiveDoctorNote = (noteId: string) => {
    setArchivedNoteIds(prev => {
      const next = prev.includes(noteId) ? prev.filter(id => id !== noteId) : [...prev, noteId];
      try {
        localStorage.setItem("qemma_doctor_archived_notes", JSON.stringify(next));
      } catch (_e) {}
      return next;
    });
  };

  async function recordSessionEvent(
    eventType: "start" | "heartbeat" | "pause" | "resume" | "finish" | "auto_cap_120m",
    taskId?: string | null,
    sessionId?: string | null,
    focusMinutes = 0,
    details?: Record<string, any>
  ) {
    if (!supabase || !session?.user?.id) return;
    try {
      await supabase.from("study_session_events").insert([{
        camp_id: camp?.id || null,
        student_id: session.user.id,
        task_id: taskId || null,
        session_id: sessionId || null,
        event_type: eventType,
        focus_minutes: Math.max(0, Math.floor(focusMinutes)),
        study_day: currentStudyDayKey,
        metadata: details || {}
      }]);
    } catch (_e) {}
  }

  async function notifyDoctorAccount(notifType: string, title: string, body: string) {
    if (!supabase) return;
    try {
      const { data: doctors } = await supabase
        .from("profiles")
        .select("id")
        .eq("role", "doctor")
        .limit(5);
      if (doctors && doctors.length > 0) {
        const rows = doctors.map((d: any) => ({
          user_id: d.id,
          notification_type: notifType,
          title,
          body
        }));
        await supabase.from("notifications").insert(rows);
      }
    } catch (_e) {}
  }

  async function handleCopyInboxNoteForAi(noteId: string, noteTitle: string, noteBody: string) {
    const fullText = `${noteTitle}\n\n${noteBody}`;
    try {
      await navigator.clipboard.writeText(fullText);
      setCopiedInboxNoteId(noteId);
      setMessage("تم نسخ تقرير الطالبة بالكامل — جاهز للصق في الـ AI!");
      window.setTimeout(() => setCopiedInboxNoteId(prev => (prev === noteId ? null : prev)), 2500);
    } catch (_e) {
      setMessage("تعذر النسخ التلقائي؛ يرجى تحديد النص ونسخه يدوياً.");
    }
  }

  useEffect(() => {
    const updateDay = () => {
      const nextKey = getStudyDayKey(getAuthoritativeNow());
      setCurrentStudyDayKey(prev => {
        if (prev !== nextKey) {
          try {
            const prevIbadahRaw = localStorage.getItem(`qemma_ibadah_${prev}`);
            if (prevIbadahRaw && lastIbadahCountedDay !== prev) {
              const parsedPrev = JSON.parse(prevIbadahRaw);
              const prevPts = Object.values(parsedPrev).filter(Boolean).length * 10;
              if (prevPts > 0) {
                setCumulativeIbadahPoints(c => {
                  const nextCum = c + prevPts;
                  localStorage.setItem("qemma_ibadah_cumulative_points", String(nextCum));
                  return nextCum;
                });
                setLastIbadahCountedDay(prev);
                localStorage.setItem("qemma_ibadah_last_counted_day", prev);
              }
            }
          } catch (_e) {}
          if (session?.user?.id) {
            void loadAll(session.user.id, false);
          }
          return nextKey;
        }
        return prev;
      });
    };
    updateDay();
    const timer = window.setInterval(updateDay, 15 * 1000);
    const onWake = () => updateDay();
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
    };
  }, [session?.user?.id, lastIbadahCountedDay]);

  // Load confessions from study_confessions table with local fallback
  useEffect(() => {
    let active = true;
    const loadConfessions = async () => {
      if (!supabase) return;
      try {
        const query = supabase
          .from("study_confessions")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(40);
        const { data, error } = camp?.id ? await query.eq("camp_id", camp.id) : await query;
        if (!active || error || !Array.isArray(data)) return;
        if (data.length > 0) {
          const mapped: ConfessionEntry[] = data.map((row: any) => ({
            id: String(row.id),
            author: row.is_anonymous ? "طالبة في كرسي الاعتراف" : (row.author_name || "طالبة"),
            text: String(row.content || ""),
            dayKey: String(row.study_day || currentStudyDayKey)
          }));
          setConfessionsList(mapped);
          try {
            localStorage.setItem("qemma_study_confessions", JSON.stringify(mapped));
          } catch (_e) {}
        }
      } catch (_e) {}
    };
    void loadConfessions();
    return () => {
      active = false;
    };
  }, [camp?.id, currentStudyDayKey]);

  // Auto-save today achievement & tomorrow plan draft per study day
  useEffect(() => {
    const uid = session?.user?.id || "guest";
    const draftKey = `qemma_structured_report_draft_${uid}_${currentStudyDayKey}`;
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.todayAchievementRows) && parsed.todayAchievementRows.length > 0) {
          setTodayAchievementRows(parsed.todayAchievementRows);
        }
        if (Array.isArray(parsed.tomorrowPlanRows) && parsed.tomorrowPlanRows.length > 0) {
          setTomorrowPlanRows(parsed.tomorrowPlanRows);
        }
        if (typeof parsed.platformSyncNotes === "string") {
          setPlatformSyncNotes(parsed.platformSyncNotes);
        }
      }
    } catch (_e) {}
  }, [session?.user?.id, currentStudyDayKey]);

  useEffect(() => {
    const uid = session?.user?.id || "guest";
    const draftKey = `qemma_structured_report_draft_${uid}_${currentStudyDayKey}`;
    try {
      localStorage.setItem(
        draftKey,
        JSON.stringify({
          todayAchievementRows,
          tomorrowPlanRows,
          platformSyncNotes
        })
      );
    } catch (_e) {}
  }, [todayAchievementRows, tomorrowPlanRows, platformSyncNotes, session?.user?.id, currentStudyDayKey]);

  useEffect(() => {
    const savedMapRaw = localStorage.getItem("qemma_task_seconds_map");
    if (savedMapRaw) {
      try {
        const parsedMap = JSON.parse(savedMapRaw);
        if (parsedMap && typeof parsedMap === "object") {
          setTaskSecondsById(parsedMap);
        }
      } catch (_e) {}
    }
  }, []);

  const persistTaskSecondsMap = (nextMap: Record<string, number>) => {
    setTaskSecondsById(nextMap);
    try {
      localStorage.setItem("qemma_task_seconds_map", JSON.stringify(nextMap));
    } catch (_e) {}
  };

  const syncIbadahToSupabase = async (nextIbadah: typeof ibadah, targetDayKey: string) => {
    if (!supabase || !session?.user?.id) return;
    try {
      await supabase.from("ibadah_logs").upsert(
        {
          camp_id: camp?.id || null,
          student_id: session.user.id,
          study_day: targetDayKey,
          fajr: Boolean(nextIbadah.fajr),
          dhuhr: Boolean(nextIbadah.dhuhr),
          asr: Boolean(nextIbadah.asr),
          maghrib: Boolean(nextIbadah.maghrib),
          isha: Boolean(nextIbadah.isha),
          qiyam: Boolean(nextIbadah.qiyam),
          duha: Boolean(nextIbadah.duha),
          azkar_sabah: Boolean(nextIbadah.azkarSabah),
          azkar_masaa: Boolean(nextIbadah.azkarMasaa),
          quran: Boolean(nextIbadah.quran),
          updated_at: new Date().toISOString()
        },
        { onConflict: "student_id,study_day" }
      );
    } catch (_e) {}
  };

  useEffect(() => {
    let cancelled = false;
    const dayKey = `qemma_ibadah_${currentStudyDayKey}`;
    const emptyIbadah = {
      fajr: false,
      dhuhr: false,
      asr: false,
      maghrib: false,
      isha: false,
      qiyam: false,
      duha: false,
      azkarSabah: false,
      azkarMasaa: false,
      quran: false
    };

    try {
      const savedIbadah = localStorage.getItem(dayKey);
      if (savedIbadah) {
        setIbadah({ ...emptyIbadah, ...JSON.parse(savedIbadah) });
      } else {
        setIbadah(emptyIbadah);
      }
    } catch (_e) {
      setIbadah(emptyIbadah);
    }

    const loadDbIbadah = async () => {
      if (!supabase || !session?.user?.id) return;
      try {
        const { data, error } = await supabase
          .from("ibadah_logs")
          .select("*")
          .eq("student_id", session.user.id)
          .eq("study_day", currentStudyDayKey)
          .maybeSingle();

        if (cancelled || error) return;

        if (data) {
          const fromDb = {
            fajr: Boolean(data.fajr),
            dhuhr: Boolean(data.dhuhr),
            asr: Boolean(data.asr),
            maghrib: Boolean(data.maghrib),
            isha: Boolean(data.isha),
            qiyam: Boolean(data.qiyam),
            duha: Boolean(data.duha),
            azkarSabah: Boolean(data.azkar_sabah),
            azkarMasaa: Boolean(data.azkar_masaa),
            quran: Boolean(data.quran)
          };
          setIbadah(fromDb);
          localStorage.setItem(dayKey, JSON.stringify(fromDb));
        } else {
          setIbadah(emptyIbadah);
        }
      } catch (_e) {}
    };

    void loadDbIbadah();
    return () => {
      cancelled = true;
    };
  }, [currentStudyDayKey, session?.user?.id]);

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
    try {
      localStorage.setItem(`qemma_ibadah_${currentStudyDayKey}`, JSON.stringify(updated));
    } catch (_e) {}
    void syncIbadahToSupabase(updated, currentStudyDayKey);
  };

  // Refresh today's ibadah checkboxes without deleting cumulative points or subject progress
  const refreshTodayTasksAndIbadah = async () => {
    const emptyIbadah = {
      fajr: false,
      dhuhr: false,
      asr: false,
      maghrib: false,
      isha: false,
      qiyam: false,
      duha: false,
      azkarSabah: false,
      azkarMasaa: false,
      quran: false
    };
    const dayPts = Object.values(ibadah).filter(Boolean).length * 10;
    if (dayPts > 0 && lastIbadahCountedDay !== currentStudyDayKey) {
      const nextCum = cumulativeIbadahPoints + dayPts;
      setCumulativeIbadahPoints(nextCum);
      setLastIbadahCountedDay(currentStudyDayKey);
      try {
        localStorage.setItem("qemma_ibadah_cumulative_points", String(nextCum));
        localStorage.setItem("qemma_ibadah_last_counted_day", currentStudyDayKey);
      } catch (_e) {}
    }
    setIbadah(emptyIbadah);
    try {
      localStorage.setItem(`qemma_ibadah_${currentStudyDayKey}`, JSON.stringify(emptyIbadah));
    } catch (_e) {}
    await syncIbadahToSupabase(emptyIbadah, currentStudyDayKey);
    await refresh();
    setMessage("تم تحديث خانات عبادات اليوم مع الحفاظ على نقاطك التراكمية وتقدم المواد الدراسية بالكامل.");
  };

  const basePoints = useMemo(() => {
    const uid = session?.user?.id || "";
    if (!uid) return 0;
    const lbRow = leaderboard.find((r: any) => r.student_id === uid);
    const lbPts = Number(lbRow?.total_points) || 0;
    const bonusPts = bonusPointsByStudent[uid] ?? 0;
    return Math.max(lbPts, bonusPts);
  }, [leaderboard, bonusPointsByStudent, session]);

  const todayIbadahPoints = Object.values(ibadah).filter(Boolean).length * 10;
  const ibadahBonus = cumulativeIbadahPoints + todayIbadahPoints;
  const totalPoints = basePoints + ibadahBonus;

  const currentAzkarBanner = useMemo(() => {
    const hour = getCairoDateParts(getAuthoritativeNow()).hour;
    if (hour >= 4 && hour < 12) {
      return {
        type: "sabah" as const,
        done: ibadah.azkarSabah,
        text: "☀️ وقت أذكار الصباح — اضغطي لقراءة الأذكار وتسجيلها (+10 نقاط)"
      };
    }
    if (hour >= 15 && hour < 23) {
      return {
        type: "masaa" as const,
        done: ibadah.azkarMasaa,
        text: "🌙 وقت أذكار المساء — اضغطي لقراءة الأذكار وتسجيلها (+10 نقاط)"
      };
    }
    return null;
  }, [ibadah.azkarSabah, ibadah.azkarMasaa]);

  const completeAzkarFromModal = (type: "sabah" | "masaa") => {
    const key = type === "sabah" ? "azkarSabah" : "azkarMasaa";
    if (!ibadah[key]) {
      const updated = { ...ibadah, [key]: true };
      setIbadah(updated);
      try {
        localStorage.setItem(`qemma_ibadah_${currentStudyDayKey}`, JSON.stringify(updated));
      } catch (_e) {}
      void syncIbadahToSupabase(updated, currentStudyDayKey);
    }
    setAzkarModalType(null);
    setMessage(
      type === "sabah"
        ? "تقبّل الله منكِ! تم تسجيل أذكار الصباح (+10 نقاط)."
        : "تقبّل الله منكِ! تم تسجيل أذكار المساء (+10 نقاط)."
    );
  };

  const levelInfo = useMemo(() => {
    if (totalPoints >= 1000) return { title: "المستوى 5: أسطورة أوائل الجمهورية", stage: "🍎" };
    if (totalPoints >= 600) return { title: "المستوى 4: طبيبة المستقبل", stage: "🩺" };
    if (totalPoints >= 300) return { title: "المستوى 3: بطلة المذاكرة", stage: "🔥" };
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
    const savedTimer = localStorage.getItem("qemma_active_task_timer");
    if (!savedTimer) return;
    try {
      const parsed = JSON.parse(savedTimer) as {
        taskId: string;
        startedAt: number;
        baseSeconds?: number;
        sessionId?: string;
      };
      if (parsed?.taskId && parsed?.startedAt) {
        setActiveTimerTaskId(parsed.taskId);
        if (parsed.sessionId) setActiveLiveSessionId(parsed.sessionId);
        const runSec = Math.max(0, Math.floor((Date.now() - parsed.startedAt) / 1000));
        const totalSec = (Number(parsed.baseSeconds) || 0) + runSec;
        setTaskSeconds(totalSec);
      }
    } catch (_e) {}
  }, []);

  async function finalizeExistingTimer(targetTaskId: string, fallbackSpentMins: number, sessionIdOverride?: string | null) {
    if (!supabase || !session) return;
    const savedTimer = localStorage.getItem("qemma_active_task_timer");
    let baseSec = taskSecondsById[targetTaskId] ?? (Number(fallbackSpentMins) || 0) * 60;
    let runSec = 0;
    let savedSessionId = sessionIdOverride ?? activeLiveSessionId;
    let sessionStartMs = Date.now();

    if (savedTimer) {
      try {
        const parsed = JSON.parse(savedTimer);
        if (parsed?.taskId === targetTaskId && parsed?.startedAt) {
          sessionStartMs = Number(parsed.startedAt) || sessionStartMs;
          if (typeof parsed.baseSeconds === "number") {
            baseSec = Math.max(0, parsed.baseSeconds);
          }
          const rawRunSec = Math.max(0, Math.floor((Date.now() - sessionStartMs) / 1000));
          runSec = Math.min(rawRunSec, MAX_SINGLE_SESSION_SECONDS);
        }
        if (parsed?.sessionId && !savedSessionId) {
          savedSessionId = parsed.sessionId;
        }
      } catch (_e) {}
    }

    const totalAccumulatedSec = baseSec + runSec;
    const updatedSecondsMap = {
      ...taskSecondsById,
      [targetTaskId]: totalAccumulatedSec
    };
    persistTaskSecondsMap(updatedSecondsMap);

    const exactTaskMins = Math.floor(totalAccumulatedSec / 60);
    const thisSessionMins = Math.max(0, Math.floor(runSec / 60));

    await supabase.from("tasks").update({ time_spent: exactTaskMins }).eq("id", targetTaskId);

    const activeTask = tasks.find(t => t.id === targetTaskId);
    const nowIso = new Date().toISOString();
    const sessionPayload = {
      camp_id: camp?.id,
      student_id: session.user.id,
      subject: activeTask?.subject || "مهمة شخصية",
      focus_minutes: thisSessionMins,
      status: "paused",
      ended_at: nowIso,
      study_day: getStudyDayKey(new Date(sessionStartMs)),
      last_ping_at: nowIso,
      session_note: `${activeTask?.title || "إنجاز مهمة"} (${formatDurationHoursMins(thisSessionMins)})`
    };

    if (savedSessionId) {
      await supabase.from("study_sessions").update(sessionPayload).eq("id", savedSessionId);
    } else if (camp?.id && thisSessionMins > 0) {
      await supabase.from("study_sessions").insert({
        ...sessionPayload,
        started_at: new Date(sessionStartMs).toISOString()
      });
    }

    await recordSessionEvent("finish", targetTaskId, savedSessionId, thisSessionMins, {
      task_title: activeTask?.title || "مهمة",
      subject: activeTask?.subject || "عام"
    });

    try {
      localStorage.removeItem("qemma_active_task_timer");
    } catch (_e) {}
    setActiveTimerTaskId(null);
    setActiveLiveSessionId(null);
    setTaskSeconds(0);
  }

  useEffect(() => {
    if (!activeTimerTaskId) return;

    const syncElapsed = () => {
      const savedTimer = localStorage.getItem("qemma_active_task_timer");
      let startedAt = Date.now();
      let baseSec = taskSecondsById[activeTimerTaskId] || 0;
      if (savedTimer) {
        try {
          const parsed = JSON.parse(savedTimer);
          if (parsed?.taskId === activeTimerTaskId && parsed?.startedAt) {
            startedAt = parsed.startedAt;
            if (typeof parsed.baseSeconds === "number") {
              baseSec = parsed.baseSeconds;
            }
          }
        } catch (_e) {}
      }
      const rawRunSec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
      const cappedRunSec = Math.min(rawRunSec, MAX_SINGLE_SESSION_SECONDS);
      setTaskSeconds(baseSec + cappedRunSec);
      if (rawRunSec >= MAX_SINGLE_SESSION_SECONDS && !timerActionBusy) {
        const currentTaskObj = tasks.find(t => t.id === activeTimerTaskId);
        void recordSessionEvent("auto_cap_120m", activeTimerTaskId, activeLiveSessionId, MAX_SINGLE_SESSION_MINUTES);
        void finalizeExistingTimer(activeTimerTaskId, Number(currentTaskObj?.time_spent) || 0, activeLiveSessionId).then(() => {
          setMessage("تم إغلاق الجلسة تلقائياً بعد 120 دقيقة وحفظ وقتك الفعلي بدقة.");
          void refresh();
        });
      }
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
  }, [activeTimerTaskId, taskSecondsById, timerActionBusy, tasks, activeLiveSessionId]);

  async function syncServerClock() {
    try {
      const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const sbKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (!sbUrl || !sbKey) return;
      const t0 = Date.now();
      const res = await fetch(`${sbUrl}/rest/v1/`, {
        method: "HEAD",
        headers: { apikey: sbKey },
        cache: "no-store"
      });
      const t1 = Date.now();
      const dateHeader = res.headers.get("date");
      if (dateHeader) {
        const serverMs = new Date(dateHeader).getTime();
        if (!Number.isNaN(serverMs)) {
          const rttHalf = Math.floor((t1 - t0) / 2);
          serverClockOffsetMs = (serverMs + rttHalf) - t1;
          const syncedDay = getStudyDayKey(getAuthoritativeNow());
          setCurrentStudyDayKey(prev => (prev === syncedDay ? prev : syncedDay));
        }
      }
    } catch (_e) {}
  }

  async function loadAll(userId: string, showFullLoading = true) {
    if (!supabase) return;
    if (showFullLoading) setLoading(true);
    try {
      void syncServerClock();
      const p = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
      setProfile(p.data as Profile | null);
      const campsRes = await supabase
        .from("camps")
        .select("*")
        .order("created_at", { ascending: false });
      const allCamps = (campsRes.data || []) as Camp[];
      const selectedCamp = allCamps.find((item) => item.status === "active") || allCamps[0] || null;
      if (selectedCamp) setCamp(selectedCamp);
      try {
        const { data: chSettings } = await supabase
          .from("challenge_100h_settings")
          .select("start_study_day")
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (chSettings?.start_study_day) {
          const dbStart = String(chSettings.start_study_day).slice(0, 10);
          setChallenge100StartKey(dbStart);
          try {
            localStorage.setItem("qemma_100h_start_day", dbStart);
          } catch (_e) {}
        }
      } catch (_e) {}
      if (selectedCamp && p.data?.role === "student") {
        const m = await supabase
          .from("camp_memberships")
          .select("*")
          .eq("camp_id", selectedCamp.id)
          .eq("student_id", userId)
          .maybeSingle();
        if (m.error) {
          setMessage("تعذر قراءة حالة عضويتك: " + m.error.message);
        }
        setMembership(m.data);
      }
      if (selectedCamp) {
        const [t, a, lb, notif, rep, discRaw, liveRaw, profilesRes] = await Promise.all([
          supabase.from("tasks").select("*").eq("camp_id", selectedCamp.id).order("created_at", { ascending: false }),
          supabase.from("announcements").select("*").eq("is_published", true).order("created_at", { ascending: false }),
          supabase.rpc("get_camp_leaderboard", { p_camp_id: selectedCamp.id }),
          supabase.from("notifications").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
          supabase.from("student_reports").select("*").eq("student_id", userId),
          supabase.from("discussions").select("*").eq("camp_id", selectedCamp.id).order("created_at", { ascending: false }),
          supabase.from("study_sessions").select("*").eq("camp_id", selectedCamp.id).order("started_at", { ascending: false }),
          supabase.from("profiles").select("id, full_name")
        ]);

        let allSessionsRows: any[] = Array.isArray(liveRaw.data) ? [...liveRaw.data] : [];
        try {
          const rpcSess = await supabase.rpc("get_camp_study_sessions", { p_camp_id: selectedCamp.id });
          if (!rpcSess.error && Array.isArray(rpcSess.data) && rpcSess.data.length > allSessionsRows.length) {
            allSessionsRows = rpcSess.data;
          }
        } catch (_e) {}

        let allTasksRows: any[] = Array.isArray(t.data) ? [...t.data] : [];
        try {
          const rpcTasks = await supabase.rpc("get_camp_tasks", { p_camp_id: selectedCamp.id });
          if (!rpcTasks.error && Array.isArray(rpcTasks.data) && rpcTasks.data.length > allTasksRows.length) {
            allTasksRows = rpcTasks.data;
          }
        } catch (_e) {}

        const nameMap: Record<string, string> = {};
        (profilesRes.data || []).forEach((pr: any) => {
          if (pr?.id) nameMap[pr.id] = pr.full_name || "طالبة";
        });

        const bonusTotals: Record<string, number> = {};
        let bonusFetchOk = false;
        try {
          const bonusRes = await supabase
            .from("bonus_points")
            .select("student_id, points")
            .eq("camp_id", selectedCamp.id);
          if (!bonusRes.error && Array.isArray(bonusRes.data)) {
            bonusFetchOk = true;
            bonusRes.data.forEach((b: any) => {
              if (b?.student_id) {
                bonusTotals[b.student_id] = (bonusTotals[b.student_id] || 0) + (Number(b.points) || 0);
              }
            });
          }
        } catch (_e) {}
        if (bonusFetchOk) {
          setBonusPointsByStudent(bonusTotals);
        }

        const enrichedLeaderboard = (lb.data || []).map((row: any) => {
          const sid = row?.student_id;
          const rpcPts = Number(row?.total_points) || 0;
          const extraBonus = sid ? (bonusTotals[sid] || 0) : 0;
          const combinedPts = rpcPts > 0 ? rpcPts : extraBonus;
          return {
            ...row,
            student_name:
              row?.student_name ||
              row?.full_name ||
              row?.name ||
              nameMap[sid] ||
              "طالبة",
            rpc_points: rpcPts,
            total_points: combinedPts
          };
        });

        const enrichedDisc = (discRaw.data || []).map((d: any) => ({
          ...d,
          student: { full_name: nameMap[d.student_id] || "مشارِكة" }
        }));

        const enrichedLive = allSessionsRows.map((s: any) => ({
          ...s,
          student: { full_name: s.student_name || s.full_name || nameMap[s.student_id] || "طالبة" }
        }));

        setTasks(allTasksRows);
        setAnnouncements(a.data || []);
        setLeaderboard(enrichedLeaderboard);
        setNotifications(notif.data || []);
        setStudentReports(rep.data || []);
        setDiscussions(enrichedDisc);
        setLiveSessions(enrichedLive);

        if (p.data?.role === "doctor") {
          const [m, subs, allRep, notesRaw, reqsRaw] = await Promise.all([
            supabase.from("camp_memberships").select("*, student:profiles!camp_memberships_student_id_fkey(id,full_name)").eq("camp_id", selectedCamp.id),
            supabase.from("task_submissions").select("*, task:tasks!task_submissions_task_id_fkey(title,subject,points,proof_image_url), student:profiles!task_submissions_student_id_fkey(full_name)"),
            supabase.from("student_reports").select("*, student:profiles!student_reports_student_id_fkey(full_name)"),
            supabase.from("student_private_notes").select("*").order("created_at", { ascending: false }),
            supabase.from("weekly_schedule_requests").select("*").order("created_at", { ascending: false })
          ]);
          if (m.error) {
            const fallbackMembers = await supabase
              .from("camp_memberships")
              .select("*")
              .eq("camp_id", selectedCamp.id);
            if (fallbackMembers.error) {
              setMessage("تعذر تحميل طلبات الانضمام: " + fallbackMembers.error.message);
              setMembers([]);
            } else {
              setMembers(
                (fallbackMembers.data || []).map((row: any) => ({
                  ...row,
                  student: { id: row.student_id, full_name: nameMap[row.student_id] || "طالبة" }
                }))
              );
            }
          } else {
            setMembers(
              (m.data || []).map((row: any) => ({
                ...row,
                student: row.student || { id: row.student_id, full_name: nameMap[row.student_id] || "طالبة" }
              }))
            );
          }
          setSubmissions(subs.data || []);
          setStudentReports(allRep.data || []);
          setStudentNotes(
            (notesRaw.data || []).map((n: any) => ({
              ...n,
              student: { full_name: nameMap[n.student_id] || "طالبة" }
            }))
          );
          setScheduleRequests(
            (reqsRaw.data || []).map((r: any) => ({
              ...r,
              student: { full_name: nameMap[r.student_id] || "طالبة" }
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
    } catch (err: any) {
      setMessage("تنبيه أثناء تحديث البيانات: " + (err?.message || "يرجى المحاولة مرة أخرى"));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!supabase || !session?.user?.id) return;
    let lastAutoRefresh = 0;

    const triggerQuietRefresh = () => {
      const now = Date.now();
      if (now - lastAutoRefresh < 12000) return;
      if (document.visibilityState === "hidden") return;
      lastAutoRefresh = now;
      void loadAll(session.user.id, false);
    };

    const intervalId = window.setInterval(triggerQuietRefresh, 45 * 1000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        triggerQuietRefresh();
      }
    };
    const onFocus = () => triggerQuietRefresh();

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);

    const rtChannel = supabase
      .channel(`live-platform-${session.user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "study_sessions" }, () => triggerQuietRefresh())
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, () => triggerQuietRefresh())
      .on("postgres_changes", { event: "*", schema: "public", table: "task_submissions" }, () => triggerQuietRefresh())
      .on("postgres_changes", { event: "*", schema: "public", table: "bonus_points" }, () => triggerQuietRefresh())
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, () => triggerQuietRefresh())
      .subscribe();

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      void supabase.removeChannel(rtChannel);
    };
  }, [session?.user?.id]);

  useEffect(() => {
    if (!supabase || !session?.user?.id || !activeTimerTaskId) return;

    const syncHeartbeatToDb = async () => {
      if (!supabase || !session?.user?.id || !activeTimerTaskId) return;
      const savedTimer = localStorage.getItem("qemma_active_task_timer");
      let totalSec = taskSeconds;
      let sessId = activeLiveSessionId;
      if (savedTimer) {
        try {
          const parsed = JSON.parse(savedTimer);
          if (parsed?.taskId === activeTimerTaskId && parsed?.startedAt) {
            const baseSec = typeof parsed.baseSeconds === "number" ? parsed.baseSeconds : 0;
            const runSec = Math.min(MAX_SINGLE_SESSION_SECONDS, Math.max(0, Math.floor((Date.now() - parsed.startedAt) / 1000)));
            totalSec = baseSec + runSec;
          }
          if (parsed?.sessionId && !sessId) {
            sessId = parsed.sessionId;
          }
        } catch (_e) {}
      }
      const totalMins = Math.min(MAX_SINGLE_SESSION_MINUTES, Math.max(0, Math.floor(totalSec / 60)));
      await supabase.from("tasks").update({ time_spent: totalMins }).eq("id", activeTimerTaskId);

      const activeTask = tasks.find(t => t.id === activeTimerTaskId);
      const nowIso = new Date().toISOString();
      if (sessId) {
        await supabase
          .from("study_sessions")
          .update({
            focus_minutes: totalMins,
            ended_at: nowIso,
            status: "active",
            last_ping_at: nowIso,
            session_note: `جاري المذاكرة الآن: ${activeTask?.title || "مهمة"} (${formatDurationHoursMins(totalMins)})`
          })
          .eq("id", sessId);
      } else if (camp?.id) {
        const { data: created } = await supabase
          .from("study_sessions")
          .insert({
            camp_id: camp.id,
            student_id: session.user.id,
            subject: activeTask?.subject || "مهمة شخصية",
            focus_minutes: totalMins,
            status: "active",
            started_at: nowIso,
            ended_at: nowIso,
            study_day: getStudyDayKey(new Date()),
            last_ping_at: nowIso,
            session_note: `جاري المذاكرة الآن: ${activeTask?.title || "مهمة"}`
          })
          .select("id")
          .maybeSingle();
        if (created?.id) setActiveLiveSessionId(created.id);
      }
      await recordSessionEvent("heartbeat", activeTimerTaskId, sessId, totalMins);
    };

    const intervalId = window.setInterval(() => {
      void syncHeartbeatToDb();
    }, 45 * 1000);

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void syncHeartbeatToDb();
      }
    };
    window.addEventListener("focus", onVisibilityOrFocus);
    document.addEventListener("visibilitychange", onVisibilityOrFocus);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onVisibilityOrFocus);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
    };
  }, [activeTimerTaskId, activeLiveSessionId, session?.user?.id, camp?.id, tasks, taskSeconds]);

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
    if (session) await loadAll(session.user.id, false);
  }

  async function markAllNotificationsRead() {
    if (!supabase || !session) return;
    const unread = notifications.filter(n => !n.is_read);
    if (unread.length === 0) {
      setMessage("جميع الإشعارات مقروءة بالفعل.");
      return;
    }
    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", session.user.id)
      .eq("is_read", false);

    if (error) {
      setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
      setMessage("تم تمييز الإشعارات كمقروءة في الجلسة الحالية.");
      return;
    }
    setMessage("تم تحديد جميع الإشعارات كمقروءة.");
    await refresh();
  }

  async function applyToCamp() {
    if (!supabase || !session) {
      setMessage("يرجى تسجيل الدخول أولاً.");
      return;
    }
    const targetCampId = camp?.id;
    if (!targetCampId) {
      setMessage("لا يوجد معسكر متاح حالياً لإرسال الطلب إليه.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc("request_camp_join", {
        p_camp_id: targetCampId,
        p_application_note: null
      });
      if (error) {
        setMessage("تعذر إرسال طلب الانضمام: " + error.message);
        return;
      }
      setMessage("تم إرسال طلب الانضمام للمنصة بنجاح.");
      await loadAll(session.user.id, false);
    } finally {
      setBusy(false);
    }
  }

  async function createMyTask(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !camp || !session || !myTaskTitle.trim()) return;
    const targetDayKey =
      myTaskSchedule === "tomorrow"
        ? getStudyDayKey(new Date(getAuthoritativeNow().getTime() + 24 * 60 * 60 * 1000))
        : currentStudyDayKey;

    const basePayload: Record<string, any> = {
      camp_id: camp.id,
      student_id: session.user.id,
      created_by: session.user.id,
      title: myTaskTitle.trim(),
      subject: myTaskSubject || "القرآن الكريم",
      points: 0,
      is_required: false,
      is_active: true
    };

    const extendedPayload: Record<string, any> = {
      ...basePayload,
      task_bucket: myTaskSchedule,
      due_date: targetDayKey
    };

    const { error: extErr } = await supabase.from("tasks").insert([extendedPayload]);
    if (extErr) {
      const { error: baseErr } = await supabase.from("tasks").insert([basePayload]);
      if (baseErr) {
        setMessage("تعذر إضافة المهمة: " + baseErr.message);
        return;
      }
    }

    setMyTaskTitle("");
    setMessage(
      myTaskSchedule === "tomorrow"
        ? "تمت إضافة المهمة إلى قائمة (غداً) وستنتقل تلقائياً إلى اليوم الساعة 5:00 فجراً."
        : "تمت إضافة المهمة إلى جدولك بنجاح."
    );
    await refresh();
  }

  function startEditingTask(taskRow: Row) {
    setEditingTaskId(taskRow.id);
    setEditTaskTitle(taskRow.title || "");
    setEditTaskSubject(taskRow.subject || "القرآن الكريم");
  }

  function cancelEditingTask() {
    setEditingTaskId(null);
    setEditTaskTitle("");
    setEditTaskSubject("القرآن الكريم");
  }

  async function saveTaskEdit(taskId: string) {
    if (!supabase || !editTaskTitle.trim()) return;
    const { error } = await supabase
      .from("tasks")
      .update({
        title: editTaskTitle.trim(),
        subject: editTaskSubject || "القرآن الكريم"
      })
      .eq("id", taskId);

    if (error) {
      setMessage("تعذر تعديل المهمة: " + error.message);
      return;
    }
    cancelEditingTask();
    setMessage("تم تعديل المهمة بنجاح.");
    await refresh();
  }

  function requestDeleteMyTask(taskId: string, taskTitle: string) {
    setConfirmState({
      title: "تأكيد حذف المهمة",
      description: `هل أنتِ متأكدة من حذف المهمة "${taskTitle}"؟`,
      confirmLabel: "حذف المهمة",
      onConfirm: async () => {
        if (!supabase) return;
        if (activeTimerTaskId === taskId) {
          try {
            localStorage.removeItem("qemma_active_task_timer");
          } catch (_e) {}
          setActiveTimerTaskId(null);
          setActiveLiveSessionId(null);
          setTaskSeconds(0);
        }
        const nextMap = { ...taskSecondsById };
        delete nextMap[taskId];
        persistTaskSecondsMap(nextMap);

        const { error } = await supabase.from("tasks").delete().eq("id", taskId);
        if (error) {
          setMessage("تعذر حذف المهمة: " + error.message);
          return;
        }
        if (editingTaskId === taskId) {
          cancelEditingTask();
        }
        setMessage("تم حذف المهمة بنجاح.");
        await refresh();
      }
    });
  }

  function requestRemoveStudentFromCamp(membershipId: string, studentId: string, studentName: string) {
    setConfirmState({
      title: "تأكيد إزالة الحساب",
      description: `هل أنت متأكد من إزالة الحساب "${studentName}" من المنصة؟`,
      confirmLabel: "إزالة الحساب",
      onConfirm: async () => {
        if (!supabase || !camp) return;
        const { error } = await supabase.from("camp_memberships").delete().eq("id", membershipId);
        if (error) {
          setMessage("تعذر إزالة الحساب: " + error.message);
          return;
        }
        if (inspectingStudentId === studentId) {
          setInspectingStudentId(null);
        }
        setMessage(`تمت إزالة "${studentName}" من المنصة بنجاح.`);
        await refresh();
      }
    });
  }

  // Today achievement & tomorrow plan helpers
  function addAchievementRow() {
    setTodayAchievementRows(prev => [
      ...prev,
      {
        id: `ach-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        subject: "الفيزياء",
        activityType: "حل",
        sourceBook: "",
        completedCount: ""
      }
    ]);
  }

  function updateAchievementRow(id: string, field: keyof TodayAchievementRow, val: string) {
    setTodayAchievementRows(prev => prev.map(row => (row.id === id ? { ...row, [field]: val } : row)));
  }

  function removeAchievementRow(id: string) {
    setTodayAchievementRows(prev => (prev.length > 1 ? prev.filter(row => row.id !== id) : prev));
  }

  function addTomorrowPlanRow() {
    setTomorrowPlanRows(prev => [
      ...prev,
      {
        id: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        subject: "الكيمياء",
        sourceBook: "",
        planDetails: ""
      }
    ]);
  }

  function updateTomorrowPlanRow(id: string, field: keyof TomorrowPlanRow, val: string) {
    setTomorrowPlanRows(prev => prev.map(row => (row.id === id ? { ...row, [field]: val } : row)));
  }

  function removeTomorrowPlanRow(id: string) {
    setTomorrowPlanRows(prev => (prev.length > 1 ? prev.filter(row => row.id !== id) : prev));
  }

  function isTaskCompletedRow(t: Row): boolean {
    const sub = submissions.find(s => s.task_id === t.id);
    return Boolean(t.completed) || sub?.status === "approved" || sub?.status === "submitted";
  }

  function getTaskScheduleBucket(t: Row): "today" | "tomorrow" | "completed" | "expired" {
    if (isTaskCompletedRow(t)) return "completed";
    const rawBucket = (t.task_bucket || t.schedule_bucket || t.bucket || t.due_bucket || "").toString().toLowerCase();
    const scheduledDay = (t.due_date || t.scheduled_day || "").toString().slice(0, 10);
    const createdDay = t.created_at ? getStudyDayKey(t.created_at) : "";

    if (rawBucket === "tomorrow" || rawBucket === "غدا" || rawBucket === "غداً") {
      if (scheduledDay && scheduledDay === currentStudyDayKey) {
        return "today";
      }
      if (scheduledDay && scheduledDay < currentStudyDayKey) {
        return "expired";
      }
      return "tomorrow";
    }

    if (scheduledDay) {
      if (scheduledDay > currentStudyDayKey) return "tomorrow";
      if (scheduledDay < currentStudyDayKey) return "expired";
      return "today";
    }

    if (createdDay && createdDay < currentStudyDayKey) {
      return "expired";
    }

    return "today";
  }

  function importCompletedTasksIntoAchievement() {
    const mine = tasks.filter(t => t.student_id === session?.user?.id || !t.student_id);
    const done = mine.filter(t => isTaskCompletedRow(t) && getTaskScheduleBucket(t) !== "expired");
    if (done.length === 0) {
      setMessage("لا توجد مهام مكتملة اليوم لاستيرادها تلقائياً.");
      return;
    }
    const imported: TodayAchievementRow[] = done.map((t, idx) => ({
      id: `imp-${t.id || idx}-${Date.now()}`,
      subject: t.subject || "القرآن الكريم",
      activityType: "مذاكرة / إنجاز",
      sourceBook: t.title || "",
      completedCount: t.time_spent ? formatDurationHoursMins(t.time_spent) : "مهمة مكتملة"
    }));
    setTodayAchievementRows(imported);
    setMessage(`تم استيراد ${imported.length} مهام مكتملة إلى قسم [إنجاز اليوم] — يمكنك إضافة الكتب وعدد الأسئلة بدقة.`);
  }

  function getSessionApprovedMinutes(sessionRow: Row): number {
    const sid = sessionRow?.id;
    const rawMins = Math.min(MAX_SINGLE_SESSION_MINUTES, Math.max(0, Math.floor(Number(sessionRow?.focus_minutes) || 0)));
    if (sid && approvedSessionMinsMap[sid] !== undefined) {
      return Math.min(MAX_SINGLE_SESSION_MINUTES, Math.max(0, Number(approvedSessionMinsMap[sid]) || rawMins));
    }
    return rawMins;
  }

  function getTaskRecordedMinutes(taskRow: Row): number {
    const tid = taskRow?.id;
    const localSec = tid ? taskSecondsById[tid] : undefined;
    const rawMins = localSec !== undefined ? Math.floor(Number(localSec) / 60) : Math.floor(Number(taskRow?.time_spent) || 0);
    return Math.min(MAX_SINGLE_SESSION_MINUTES, Math.max(0, rawMins));
  }

  function getTaskApprovedMinutes(taskRow: Row): number {
    const tid = taskRow?.id;
    if (!tid) return 0;
    if (approvedTaskHoursMap[tid] !== undefined) {
      return Math.min(MAX_SINGLE_SESSION_MINUTES, Math.max(0, Math.floor(Number(approvedTaskHoursMap[tid].minutes) || getTaskRecordedMinutes(taskRow))));
    }
    return getTaskRecordedMinutes(taskRow);
  }

  async function handleDoctorApproveTaskHours(taskRow: Row, customMins?: number, customNote?: string) {
    if (!taskRow?.id) return;
    const recordedMins = getTaskRecordedMinutes(taskRow);
    const chosenMins =
      typeof customMins === "number" && Number.isFinite(customMins)
        ? Math.min(MAX_SINGLE_SESSION_MINUTES, Math.max(0, Math.floor(customMins)))
        : recordedMins;
    const noteTrimmed = (customNote ?? taskApprovalDraftNote[taskRow.id] ?? "").trim();

    setApprovingTaskId(taskRow.id);
    try {
      const nextMap = {
        ...approvedTaskHoursMap,
        [taskRow.id]: {
          minutes: chosenMins,
          note: noteTrimmed || undefined,
          approvedAt: new Date().toISOString()
        }
      };
      setApprovedTaskHoursMap(nextMap);
      try {
        localStorage.setItem("qemma_doctor_approved_task_hours", JSON.stringify(nextMap));
      } catch (_e) {}

      if (supabase && isDoctor) {
        try {
          await supabase
            .from("tasks")
            .update({
              approved_minutes: chosenMins,
              hours_approved: true,
              doctor_hours_note: noteTrimmed || null
            })
            .eq("id", taskRow.id);
        } catch (_e) {}

        if (taskRow.student_id) {
          try {
            await supabase.from("notifications").insert([{
              user_id: taskRow.student_id,
              notification_type: "task_hours_approved",
              title: `⏱️ تم اعتماد ${formatDurationHoursMins(chosenMins)} لمهمة "${taskRow.title}"`,
              body: noteTrimmed
                ? `اعتمد الدكتور ${formatDurationHoursMins(chosenMins)} للمهمة (${taskRow.subject || "عام"}) — ملاحظة: ${noteTrimmed}`
                : `اعتمد الدكتور ${formatDurationHoursMins(chosenMins)} للمهمة (${taskRow.subject || "عام"}) وتم ربطها بساعاتك.`
            }]);
          } catch (_e) {}
        }
      }

      const stName =
        members.find(m => m.student_id === taskRow.student_id)?.student?.full_name || "الطالبة";
      setMessage(
        `تم اعتماد ${formatDurationHoursMins(chosenMins)} لمهمة "${taskRow.title}" الخاصة بـ ${stName} وربطها بساعاتها.`
      );
      await refresh();
    } finally {
      setApprovingTaskId(null);
    }
  }

  async function handleDoctorApproveSession(sessionRow: Row, overrideMins?: number) {
    if (!sessionRow?.id) return;
    const rawMins = Math.min(MAX_SINGLE_SESSION_MINUTES, Math.max(0, Math.floor(Number(sessionRow.focus_minutes) || 0)));
    const finalApprovedMins = typeof overrideMins === "number" && Number.isFinite(overrideMins)
      ? Math.min(MAX_SINGLE_SESSION_MINUTES, Math.max(0, Math.floor(overrideMins)))
      : rawMins;

    setApprovingSessionId(sessionRow.id);
    try {
      const nextMap = { ...approvedSessionMinsMap, [sessionRow.id]: finalApprovedMins };
      setApprovedSessionMinsMap(nextMap);
      try {
        localStorage.setItem("qemma_doctor_approved_session_mins", JSON.stringify(nextMap));
      } catch (_e) {}

      if (supabase && isDoctor) {
        await supabase
          .from("study_sessions")
          .update({
            approved_minutes: finalApprovedMins,
            approval_status: "approved",
            reviewed_at: new Date().toISOString()
          })
          .eq("id", sessionRow.id);
      }
      setMessage(`تم اعتماد ${formatDurationHoursMins(finalApprovedMins)} للطالبة ${sessionRow.student?.full_name || "الطالبة"} واحتسابها في الترتيب.`);
      await refresh();
    } finally {
      setApprovingSessionId(null);
    }
  }

  const resolveStudentDisplayName = (uid: string, fallbackName?: string) => {
    if (fallbackName && fallbackName.trim() && fallbackName.trim() !== "طالب" && fallbackName.trim() !== "طالبة") {
      return fallbackName.trim();
    }
    const fromMembers = members.find(m => m.student_id === uid)?.student?.full_name;
    if (fromMembers && fromMembers.trim()) return fromMembers.trim();
    const fromLb = leaderboard.find((l: any) => l.student_id === uid)?.student_name;
    if (fromLb && fromLb.trim() && fromLb.trim() !== "طالب" && fromLb.trim() !== "طالبة") return fromLb.trim();
    if (uid === session?.user?.id && profile?.full_name) return profile.full_name;
    return "طالبة";
  };

  const todayStats = useMemo(() => {
    const map: Record<string, { name: string; totalMins: number }> = {};
    const seenSessionKeys = new Set<string>();

    liveSessions.forEach(s => {
      const refTime = s.started_at || s.ended_at || s.created_at;
      const sessDay = s.study_day || (refTime ? getStudyDayKey(refTime) : "");
      if (!sessDay || sessDay !== currentStudyDayKey) return;
      const uid = s.student_id;
      if (!uid) return;

      const startedMs = s.started_at ? new Date(s.started_at).getTime() : NaN;
      const isOpen = s.status === "active" && !s.ended_at;
      if (isOpen && !Number.isNaN(startedMs) && (Date.now() - startedMs) > 3 * 60 * 60 * 1000) {
        return;
      }

      const dedupKey = `${uid}|${sessDay}|${Math.floor(Number(s.focus_minutes) || 0)}|${(s.session_note || "").trim()}`;
      if (s.id && seenSessionKeys.has(`id:${s.id}`)) return;
      if (s.id) seenSessionKeys.add(`id:${s.id}`);
      if (seenSessionKeys.has(dedupKey) && (!s.ended_at || Number(s.focus_minutes) === 0)) {
        return;
      }
      seenSessionKeys.add(dedupKey);

      const resolvedName = resolveStudentDisplayName(uid, s.student?.full_name);

      if (!map[uid]) {
        map[uid] = { name: resolvedName, totalMins: 0 };
      } else if ((map[uid].name === "طالبة" || map[uid].name === "طالب") && resolvedName !== "طالبة") {
        map[uid].name = resolvedName;
      }

      const approvedSavedMins = getSessionApprovedMinutes(s);
      const liveElapsedMins =
        isOpen && uid === session?.user?.id && activeTimerTaskId
          ? Math.min(MAX_SINGLE_SESSION_MINUTES, Math.floor(taskSeconds / 60))
          : 0;

      const effectiveMins = Math.max(approvedSavedMins, liveElapsedMins);
      map[uid].totalMins += effectiveMins;
    });

    return Object.entries(map).sort((a, b) => b[1].totalMins - a[1].totalMins);
  }, [liveSessions, currentStudyDayKey, session, profile, activeTimerTaskId, taskSeconds, members, leaderboard, approvedSessionMinsMap, submissions]);

  const weeklyStudyChart = useMemo(() => {
    const base = new Date(`${currentStudyDayKey}T12:00:00Z`);
    const uid = session?.user?.id;
    return Array.from({ length: 7 }, (_, index) => {
      const day = new Date(base);
      day.setUTCDate(base.getUTCDate() - (6 - index));
      const key = day.toISOString().slice(0, 10);
      const minutes = liveSessions.reduce((sum, row) => {
        if (row.student_id !== uid) return sum;
        const refTime = row.started_at || row.ended_at || row.created_at;
        const rowDay = row.study_day || (refTime ? getStudyDayKey(refTime) : "");
        if (rowDay !== key) return sum;
        return sum + Math.max(0, Math.min(MAX_SINGLE_SESSION_MINUTES, Number(row.focus_minutes) || 0));
      }, 0);
      return { key, label: new Intl.DateTimeFormat("ar-EG", { weekday: "short", timeZone: "UTC" }).format(day), hours: minutes / 60 };
    });
  }, [liveSessions, session?.user?.id, currentStudyDayKey]);

  const approvedTaskMinsByStudentToday = useMemo(() => {
    const map: Record<string, { totalMins: number; approvedTasksCount: number; recordedOnlyMins: number }> = {};
    tasks.forEach(t => {
      if (!t?.student_id) return;
      if (getTaskScheduleBucket(t) === "expired") return;
      const uid = t.student_id;
      if (!map[uid]) {
        map[uid] = { totalMins: 0, approvedTasksCount: 0, recordedOnlyMins: 0 };
      }
      const appMins = getTaskApprovedMinutes(t);
      const recMins = getTaskRecordedMinutes(t);
      if (appMins > 0) {
        map[uid].totalMins += appMins;
        map[uid].approvedTasksCount += 1;
      } else if (recMins > 0) {
        map[uid].recordedOnlyMins += recMins;
      }
    });
    return map;
  }, [tasks, approvedTaskHoursMap, taskSecondsById, currentStudyDayKey, submissions]);

  const currentStudentFocusMinsToday = useMemo(() => {
    const uid = session?.user?.id;
    if (!uid) return 0;
    const fromApprovedTasks = approvedTaskMinsByStudentToday[uid]?.totalMins || 0;
    const found = todayStats.find(([id]) => id === uid)?.[1]?.totalMins || 0;
    return Math.max(fromApprovedTasks, found);
  }, [todayStats, approvedTaskMinsByStudentToday, session?.user?.id]);

  const currentStudentCompletedTasksCount = useMemo(() => {
    const uid = session?.user?.id;
    if (!uid) return 0;
    return tasks.filter(t => (t.student_id === uid || !t.student_id) && isTaskCompletedRow(t)).length;
  }, [tasks, session?.user?.id, submissions]);

  const aiCopyPayloadText = useMemo(() => {
    const studentDisplayName = profile?.full_name || "طالبة";
    const effectiveFocusMins = currentStudentFocusMinsToday;
    const effectiveCompletedCount = currentStudentCompletedTasksCount;
    const platformSummaryLines = [
      `- اسم الطالبة: ${studentDisplayName}`,
      `- يوم المذاكرة: ${currentStudyDayKey}`,
      `- ساعات التركيز المسجلة اليوم على المنصة: ${formatDurationHoursMins(effectiveFocusMins)} (${effectiveFocusMins} دقيقة)`,
      `- المهام المعتمدة/المكتملة على المنصة: ${effectiveCompletedCount}`,
      `- مجموع النقاط الحالي: ${totalPoints} نقطة`
    ];
    if (platformSyncNotes.trim()) {
      platformSummaryLines.push(`- ملاحظات المنصة/التنبيهات: ${platformSyncNotes.trim()}`);
    }

    const validAchievements = todayAchievementRows.filter(
      r => r.sourceBook.trim() || r.completedCount.trim()
    );
    const achievementLines =
      validAchievements.length > 0
        ? validAchievements.map(r => {
            const bookPart = r.sourceBook.trim() ? `المصدر/الكتاب: ${r.sourceBook.trim()}` : "المصدر/الكتاب: غير محدد";
            const countPart = r.completedCount.trim() ? `الكمية/الأسئلة/الأجزاء: ${r.completedCount.trim()}` : "الكمية/الأسئلة: غير محددة";
            return `- ${r.subject} | النوع: ${r.activityType} | ${bookPart} | ${countPart}`;
          })
        : ["- لم يتم تدوين تفاصيل إضافية بعد."];

    const validTomorrow = tomorrowPlanRows.filter(
      r => r.planDetails.trim() || r.sourceBook.trim()
    );
    const tomorrowLines =
      validTomorrow.length > 0
        ? validTomorrow.map(r => {
            const bookPart = r.sourceBook.trim() ? `الكتاب/المصدر: ${r.sourceBook.trim()}` : "الكتاب/المصدر: غير محدد";
            const detailPart = r.planDetails.trim() ? `المطلوب: ${r.planDetails.trim()}` : "المطلوب: غير محدد";
            return `- ${r.subject} | ${bookPart} | ${detailPart}`;
          })
        : ["- لم يتم تدوين خطة الغد بعد."];

    return [
      `1. بيانات المنصة والمتابعة:`,
      ...platformSummaryLines,
      ``,
      `[إنجاز اليوم]`,
      ...achievementLines,
      ``,
      `[خطة الغد]`,
      ...tomorrowLines
    ].join("\n");
  }, [
    profile?.full_name,
    currentStudyDayKey,
    currentStudentFocusMinsToday,
    currentStudentCompletedTasksCount,
    totalPoints,
    platformSyncNotes,
    todayAchievementRows,
    tomorrowPlanRows
  ]);

  async function sendStructuredDailyReportToDoctor() {
    if (!supabase || !session?.user?.id) return;
    setSendingDailyPayload(true);
    try {
      const studentDisplayName = profile?.full_name || "طالبة";
      const reportTitle = `تقرير اليوم وخطة الغد — ${studentDisplayName} (${currentStudyDayKey})`;
      const { error } = await supabase.from("student_private_notes").insert([{
        camp_id: camp?.id || null,
        student_id: session.user.id,
        note_title: reportTitle,
        note_body: aiCopyPayloadText
      }]);
      if (error) {
        setMessage("تعذر إرسال تقرير اليوم للدكتور: " + error.message);
        return;
      }
      await notifyDoctorAccount(
        "daily_report_submitted",
        `📋 تقرير يوم جديد من ${studentDisplayName}`,
        `أرسلت ${studentDisplayName} تقرير اليوم وخطة الغد (${currentStudyDayKey}).`
      );
      setMessage("تم إرسال تقرير اليوم وخطة الغد للدكتور بنجاح.");
      await refresh();
    } finally {
      setSendingDailyPayload(false);
    }
  }

  async function submitDailyCheckinToDoctor() {
    if (!supabase || !session?.user?.id || !dailyCheckinChoice) return;
    setSendingDailyCheckin(true);
    try {
      const studentDisplayName = profile?.full_name || "طالبة";
      const labelMap = {
        all_done: "خلصتها كلها",
        partial: "خلصت جزء منها",
        not_started: "ما اشتغلتش في المهام النهاردة"
      };
      const summaryLine = `حالة إنجاز المهام اليوم (${currentStudyDayKey}): ${labelMap[dailyCheckinChoice]}${
        dailyCheckinNote.trim() ? `\nملاحظة الطالبة: ${dailyCheckinNote.trim()}` : ""
      }`;

      const { error } = await supabase.from("student_private_notes").insert([{
        camp_id: camp?.id || null,
        student_id: session.user.id,
        note_title: `متابعة إنجاز المهام اليوم — ${studentDisplayName}`,
        note_body: summaryLine
      }]);
      if (error) {
        setMessage("تعذر إرسال الحالة للدكتور: " + error.message);
        return;
      }
      await notifyDoctorAccount(
        "daily_checkin",
        `✅ متابعة إنجاز من ${studentDisplayName}`,
        `${studentDisplayName}: ${labelMap[dailyCheckinChoice]}`
      );
      setDailyCheckinNote("");
      setMessage("تم إرسال حالة إنجاز مهامك للدكتور بنجاح.");
      await refresh();
    } finally {
      setSendingDailyCheckin(false);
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
    const todaySessions = liveSessions.filter(
      s => s.student_id === studentId && s.started_at && getStudyDayKey(s.started_at) === currentStudyDayKey
    );
    const minsToday = todaySessions.reduce((acc, s) => acc + (Number(s.focus_minutes) || 0), 0);
    const taskTitles = studentTasks.slice(0, 8).map(t => `${t.title} (${t.subject || "عام"})`).join(" - ");

    setDocSubjects(taskTitles || "مهام اليوم الدراسية");
    setDocHours(`${formatDurationHoursMins(minsToday)} مسجلة اليوم`);
    setDocNotes(studentTasks.length > 0 ? `عدد المهام المسجلة: ${studentTasks.length}` : "متابعة يومية");
    setDocReportTitle(`تقرير يومي | ${currentStudyDayKey}`);
  }

  async function handleDoctorAiGenerate(e: FormEvent) {
    e.preventDefault();
    setDocAiLoading(true);
    setDocGeneratedText("");
    const targetMember = members.find(m => m.student_id === docTargetStudentId);
    const targetName = targetMember?.student?.full_name || "طالبة";
    const minsToday = liveSessions
      .filter(s => s.student_id === docTargetStudentId && s.started_at && getStudyDayKey(s.started_at) === currentStudyDayKey)
      .reduce((acc, s) => acc + (Number(s.focus_minutes) || 0), 0);

    try {
      const res = await fetch("/api/doctor-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: docAiAction,
          studentName: targetName,
          dateStr: currentStudyDayKey,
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
            : `تقرير يومي | ${currentStudyDayKey}`
        );
      }
    } catch (err: any) {
      setDocGeneratedText("تنبيه: " + (err.message || "حدث خطأ أثناء التوليد."));
    } finally {
      setDocAiLoading(false);
    }
  }

  async function sendGeneratedToStudent() {
    if (!supabase || !docTargetStudentId || !docGeneratedText.trim()) return;
    setDocSendingReport(true);
    try {
      const titleToSave = docReportTitle.trim() || (docAiAction === "weekly_schedule" ? "جدولك الأسبوعي المعتمد" : `تقرير يومي · ${currentStudyDayKey}`);
      const targetCampId = camp?.id || members.find(m => m.student_id === docTargetStudentId)?.camp_id;
      const { error: repError } = await supabase.from("student_reports").insert([{
        camp_id: targetCampId,
        student_id: docTargetStudentId,
        report_type: docAiAction === "weekly_schedule" ? "weekly_schedule" : "daily_report",
        title: titleToSave,
        summary: docGeneratedText.trim(),
        metrics: {
          source: "doctor_ai",
          date: currentStudyDayKey,
          action: docAiAction
        },
        created_by: session?.user?.id || null
      }]);
      if (repError) {
        setMessage("تعذر إرسال التقرير: " + repError.message);
        return;
      }

      await supabase.from("notifications").insert([{
        user_id: docTargetStudentId,
        notification_type: docAiAction === "weekly_schedule" ? "weekly_schedule" : "daily_report",
        title: docAiAction === "weekly_schedule" ? "تم اعتماد جدولك الأسبوعي الجديد!" : "وصلتكِ تقرير يومي جديد من الدكتور!",
        body: "راجعي قسم تقارير الأداء للاطلاع على: " + titleToSave
      }]);

      if (docAiAction === "weekly_schedule" && docSelectedRequestId) {
        await supabase.from("weekly_schedule_requests").update({
          status: "completed",
          generated_plan: docGeneratedText.trim()
        }).eq("id", docSelectedRequestId);
      }

      setMessage("تم إرسال التقرير/الجدول للطالبة بنجاح وإشعارها فوراً.");
      await refresh();
    } finally {
      setDocSendingReport(false);
    }
  }

  async function sendStudentAchievementReport(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !achStudentId) {
      setMessage("من فضلك اختاري الطالبة أولاً.");
      return;
    }
    setAchSending(true);
    try {
      const parsedPts = achPointsInput.trim() !== "" ? Number(achPointsInput) : undefined;
      const report = buildAutomaticStudentAchievementReport(achStudentId, parsedPts, achDoctorNote);

      if (typeof parsedPts === "number" && Number.isFinite(parsedPts) && parsedPts !== 0 && camp?.id && session?.user?.id) {
        await supabase.from("bonus_points").insert([{
          camp_id: camp.id,
          student_id: achStudentId,
          points: parsedPts,
          reason: `تقرير إنجاز ${report.studentName} (${currentStudyDayKey})`,
          created_by: session.user.id
        }]);
      }

      const targetAchCampId = camp?.id || members.find(m => m.student_id === achStudentId)?.camp_id;
      const { error: repErr } = await supabase.from("student_reports").insert([{
        camp_id: targetAchCampId,
        student_id: achStudentId,
        report_type: "achievement_report",
        title: report.title,
        summary: report.body,
        metrics: {
          points: report.pointsVal,
          date: currentStudyDayKey
        },
        created_by: session?.user?.id || null
      }]);

      if (repErr) {
        setMessage("تعذر إرسال تقرير الإنجاز: " + repErr.message);
        return;
      }

      await supabase.from("notifications").insert([{
        user_id: achStudentId,
        notification_type: "achievement_report",
        title: `📋 وصلكِ ${report.title}`,
        body: `راجعي قسم (تقارير الأداء) للاطلاع على تقرير إنجازك اليوم (${report.pointsVal} نقطة).`
      }]);

      setAchDoctorNote("");
      setAchPointsInput("");
      setMessage(`تم إرسال "${report.title}" بنجاح.`);
      await refresh();
    } finally {
      setAchSending(false);
    }
  }

  async function sendReplyToStudent(studentId: string, studentName: string) {
    if (!supabase || !replyText.trim()) return;
    const { error } = await supabase.from("notifications").insert([{
      user_id: studentId,
      notification_type: "doctor_reply",
      title: "رد جديد من الدكتور على تقريرك",
      body: "رد الدكتور: " + replyText.trim()
    }]);
    if (error) {
      setMessage("تعذر إرسال الرد: " + error.message);
      return;
    }
    setMessage("تم إرسال الرد بنجاح إلى " + studentName + ".");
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
      setMessage("تعذر نشر المناقشة: " + error.message);
      return;
    }
    setNewDiscTitle("");
    setNewDiscBody("");
    setMessage("تم نشر موضوعك في منتدى المناقشات.");
    await refresh();
  }

  async function addManualPointsToStudent(studentId: string, studentName: string) {
    if (!supabase || !camp || !session) return;
    const rawPts = manualBonusPointsMap[studentId] ?? "10";
    const ptsVal = Number(rawPts);
    const reasonVal = (manualBonusReasonMap[studentId] || "").trim();

    if (!Number.isFinite(ptsVal) || ptsVal === 0) {
      setMessage("من فضلك اكتب عدداً صحيحاً للنقاط (أكبر أو أقل من صفر).");
      return;
    }

    setManualBonusBusyId(studentId);
    try {
      const { error } = await supabase.from("bonus_points").insert([{
        camp_id: camp.id,
        student_id: studentId,
        points: ptsVal,
        reason: reasonVal || "تحديد نقاط المهام من الدكتور",
        created_by: session.user.id
      }]);

      if (error) {
        setMessage("تعذر حفظ النقاط: " + error.message);
        return;
      }

      setBonusPointsByStudent(prev => ({
        ...prev,
        [studentId]: (prev[studentId] || 0) + ptsVal
      }));
      setLeaderboard(prev => {
        const exists = prev.some((row: any) => row.student_id === studentId);
        if (exists) {
          return prev.map((row: any) =>
            row.student_id === studentId
              ? { ...row, total_points: (Number(row.total_points) || 0) + ptsVal }
              : row
          );
        }
        return [...prev, { student_id: studentId, student_name: studentName, total_points: ptsVal }];
      });

      try {
        await supabase.from("notifications").insert([{
          user_id: studentId,
          notification_type: "bonus_points",
          title: ptsVal > 0 ? `🎉 تمت إضافة ${ptsVal} نقطة إلى رصيدك المتراكم!` : `تعديل نقاط (${ptsVal})`,
          body: reasonVal
            ? `تمت إضافة ${ptsVal} نقطة من الدكتور بسبب: ${reasonVal}`
            : `تمت إضافة ${ptsVal} نقطة من الدكتور وحفظها في رصيدك المتراكم.`
        }]);
      } catch (_notifErr) {}

      setManualBonusReasonMap(prev => ({ ...prev, [studentId]: "" }));
      setMessage(`تم اعتماد وحفظ ${ptsVal} نقطة لـ ${studentName} في رصيدها المتراكم.`);
      void refresh();
    } finally {
      setManualBonusBusyId(null);
    }
  }

  async function sendEncouragementNudge(studentId: string, studentName: string) {
    if (!supabase) return;
    const { error } = await supabase.from("notifications").insert([{
      user_id: studentId,
      title: "دفعة طاقة وتشجيع من الدكتور!",
      body: "يا " + studentName + "، إحنا فخورين بمجهودك ومتابعينك خطوة بخطوة.. كملي تركيزك وربنا يفتح عليكِ."
    }]);
    if (error) {
      setMessage("تعذر إرسال التشجيع: " + error.message);
      return;
    }
    setMessage("تم إرسال إشعار التشجيع الفوري إلى " + studentName + " بنجاح.");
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

  async function closePreviousActiveSessions(campId: string, studentId: string, cutoffIso: string) {
    if (!supabase || !campId || !studentId) return;
    try {
      const { data: openRows } = await supabase
        .from("study_sessions")
        .select("id, started_at, focus_minutes, session_note")
        .eq("camp_id", campId)
        .eq("student_id", studentId)
        .eq("status", "active");

      const rows = Array.isArray(openRows) ? openRows : [];
      const cutoffMs = new Date(cutoffIso).getTime();

      for (const row of rows) {
        const startMs = row.started_at ? new Date(row.started_at).getTime() : NaN;
        const elapsedMins =
          !Number.isNaN(startMs) && !Number.isNaN(cutoffMs) && cutoffMs > startMs
            ? Math.min(MAX_SINGLE_SESSION_MINUTES, Math.floor((cutoffMs - startMs) / 60000))
            : 0;
        const prevFocus = Number(row.focus_minutes) || 0;
        const finalMins = Math.min(MAX_SINGLE_SESSION_MINUTES, prevFocus > 0 ? prevFocus : elapsedMins);
        const cleanNote = (row.session_note || "جلسة تركيز")
          .replace(/^جاري المذاكرة الآن:\s*/i, "")
          .trim();

        await supabase
          .from("study_sessions")
          .update({
            status: "completed",
            ended_at: cutoffIso,
            last_ping_at: cutoffIso,
            focus_minutes: finalMins,
            session_note: `${cleanNote} (${formatDurationHoursMins(finalMins)})`
          })
          .eq("id", row.id);
      }
    } catch (_err) {}
  }

  async function toggleTaskTimer(taskId: string, currentSpent: number) {
    if (!supabase || !session || timerActionBusy) return;
    setTimerActionBusy(true);
    try {
      if (activeTimerTaskId === taskId) {
        await finalizeExistingTimer(taskId, currentSpent);
        setMessage("تم إيقاف المؤقت وحفظ مدة الجلسة الفعلية بدقة.");
        await refresh();
        return;
      }

      if (activeTimerTaskId && activeTimerTaskId !== taskId) {
        const prevTask = tasks.find(t => t.id === activeTimerTaskId);
        await finalizeExistingTimer(activeTimerTaskId, Number(prevTask?.time_spent) || 0, activeLiveSessionId);
      }

      const startedAt = Date.now();
      const baseSeconds = taskSecondsById[taskId] ?? (Number(currentSpent) || 0) * 60;
      const activeTask = tasks.find(t => t.id === taskId);
      let createdSessionId: string | null = null;

      if (camp?.id) {
        const startIso = new Date(startedAt).toISOString();
        await closePreviousActiveSessions(camp.id, session.user.id, startIso);
        const { data: insertedSession } = await supabase
          .from("study_sessions")
          .insert({
            camp_id: camp.id,
            student_id: session.user.id,
            subject: activeTask?.subject || "مهمة شخصية",
            focus_minutes: 0,
            status: "active",
            started_at: startIso,
            study_day: getStudyDayKey(new Date(startedAt)),
            last_ping_at: startIso,
            session_note: `جاري المذاكرة الآن: ${activeTask?.title || "مهمة"}`
          })
          .select("id")
          .maybeSingle();
        createdSessionId = insertedSession?.id || null;
      }

      await recordSessionEvent("start", taskId, createdSessionId, 0, {
        task_title: activeTask?.title || "مهمة",
        subject: activeTask?.subject || "عام"
      });

      try {
        localStorage.setItem(
          "qemma_active_task_timer",
          JSON.stringify({ taskId, startedAt, baseSeconds, sessionId: createdSessionId })
        );
      } catch (_e) {}
      setActiveTimerTaskId(taskId);
      setActiveLiveSessionId(createdSessionId);
      setTaskSeconds(baseSeconds);
      setMessage("تم تشغيل مؤقت المذاكرة.");
      await refresh();
    } finally {
      setTimerActionBusy(false);
    }
  }

  function openProofModal(taskRow: Row) {
    if (proofPreview) {
      URL.revokeObjectURL(proofPreview);
    }
    setProofTask(taskRow);
    setProofFile(null);
    setProofPreview("");
    setProofSubmitting(false);
  }

  function closeProofModal() {
    if (proofPreview) {
      URL.revokeObjectURL(proofPreview);
    }
    setProofTask(null);
    setProofFile(null);
    setProofPreview("");
    setProofSubmitting(false);
  }

  function handleProofFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const chosen = e.target.files?.[0] || null;
    if (proofPreview) {
      URL.revokeObjectURL(proofPreview);
    }
    if (!chosen) {
      setProofFile(null);
      setProofPreview("");
      return;
    }
    if (!chosen.type.startsWith("image/")) {
      setMessage("من فضلك اختاري ملف صورة صحيح (JPG أو PNG أو WEBP).");
      setProofFile(null);
      setProofPreview("");
      return;
    }
    setProofFile(chosen);
    setProofPreview(URL.createObjectURL(chosen));
  }

  async function confirmProofAndSubmitTask() {
    if (!supabase || !session || !proofTask) return;
    if (!proofFile) {
      setMessage("إثبات الإنجاز إجباري: لازم ترفعي صورة للي ذاكرتيه قبل الإرسال للدكتور.");
      return;
    }

    setProofSubmitting(true);
    try {
      const ext = (proofFile.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
      const filePath = `${session.user.id}/${proofTask.id}-${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("task-proofs")
        .upload(filePath, proofFile, { upsert: false });

      if (uploadError) {
        setMessage("تعذر رفع صورة الإثبات: " + uploadError.message);
        return;
      }

      const { data: pubUrlData } = supabase.storage
        .from("task-proofs")
        .getPublicUrl(filePath);

      const proofUrl = pubUrlData?.publicUrl;
      if (!proofUrl) {
        setMessage("تعذر استخراج رابط صورة الإثبات.");
        return;
      }

      const nowIso = new Date().toISOString();

      await supabase
        .from("tasks")
        .update({
          completed: true,
          proof_image_url: proofUrl,
          proof_submitted_at: nowIso,
          proof_status: "submitted"
        })
        .eq("id", proofTask.id);

      const { error: subError } = await supabase
        .from("task_submissions")
        .upsert({
          task_id: proofTask.id,
          student_id: session.user.id,
          status: "submitted",
          student_note: "تم إرفاق صورة إثبات الإنجاز",
          proof_image_url: proofUrl,
          proof_submitted_at: nowIso
        });

      if (subError) {
        setMessage("تعذر حفظ إثبات الإنجاز: " + subError.message);
        return;
      }

      setMessage("تم رفع صورة إثبات الإنجاز وإرسال المهمة للدكتور بنجاح.");
      closeProofModal();
      await refresh();
    } finally {
      setProofSubmitting(false);
    }
  }

  async function reviewSubmission(id: string, status: "approved" | "rejected") {
    if (!supabase || !session || profile?.role !== "doctor") {
      setMessage("هذه العملية متاحة لمشرف المنصة فقط.");
      return;
    }
    const targetSub = submissions.find((item: any) => item.id === id);
    const { error } = await supabase
      .from("task_submissions")
      .update({ status, reviewed_by: session.user.id })
      .eq("id", id);
    if (!error && status === "approved" && targetSub?.student_id && camp?.id) {
      const matchingSessions = liveSessions.filter(
        (s: any) =>
          s.student_id === targetSub.student_id &&
          (s.study_day || (s.started_at ? getStudyDayKey(s.started_at) : "")) === currentStudyDayKey
      );
      const nextApprovedMap = { ...approvedSessionMinsMap };
      matchingSessions.forEach((ms: any) => {
        if (ms?.id) {
          nextApprovedMap[ms.id] = Math.min(
            MAX_SINGLE_SESSION_MINUTES,
            Math.max(0, Math.floor(Number(ms.focus_minutes) || 0))
          );
        }
      });
      setApprovedSessionMinsMap(nextApprovedMap);
      try {
        localStorage.setItem("qemma_doctor_approved_session_mins", JSON.stringify(nextApprovedMap));
      } catch (_e) {}
    }
    if (error) {
      setMessage("تعذر تحديث حالة الإنجاز: " + error.message);
      return;
    }
    setMessage(status === "approved" ? "تم اعتماد الإنجاز بنجاح." : "تم رفض الإنجاز.");
    await refresh();
  }

  async function reviewMember(id: string, status: "active" | "rejected") {
    if (!supabase || profile?.role !== "doctor") {
      setMessage("هذه العملية متاحة لمشرف المنصة فقط.");
      return;
    }
    const { error } = await supabase
      .from("camp_memberships")
      .update({
        status,
        reviewed_at: new Date().toISOString(),
        reviewed_by: session?.user?.id || null
      })
      .eq("id", id);
    if (error) {
      setMessage("تعذر تحديث عضوية الطالبة: " + error.message);
      return;
    }
    setMessage(status === "active" ? "تم قبول العضوية وتفعيل الحساب." : "تم رفض طلب الانضمام.");
    await refresh();
  }

  const isDoctor = profile?.role === "doctor";
  const activeMember = isDoctor || membership?.status === "active";
  const pending = membership?.status === "pending";
  const mySub = (id: string) => submissions.find(s => s.task_id === id);

  function buildAutomaticStudentAchievementReport(studentId: string, customPoints?: number, customNote?: string) {
    const memberRow = members.find(m => m.student_id === studentId);
    const lbRow = leaderboard.find((l: any) => l.student_id === studentId);
    const studentName = memberRow?.student?.full_name || lbRow?.student_name || "الطالبة";

    const stTasks = tasks.filter(t => t.student_id === studentId);
    const stSubs = submissions.filter(s => s.student_id === studentId);

    const isTaskDone = (t: Row) => {
      const sub = stSubs.find(s => s.task_id === t.id);
      return Boolean(t.completed) || sub?.status === "approved" || sub?.status === "submitted";
    };

    const doneTasks = stTasks.filter(t => isTaskDone(t));
    const pendingTasks = stTasks.filter(t => !isTaskDone(t));

    const todayRow = todayStats.find(([uid]) => uid === studentId)?.[1];
    const focusMinsToday = todayRow ? todayRow.totalMins : 0;
    const focusText = formatDurationHoursMins(focusMinsToday);

    const pointsVal =
      typeof customPoints === "number" && Number.isFinite(customPoints)
        ? customPoints
        : (bonusPointsByStudent[studentId] ?? Number(lbRow?.total_points) ?? 0);

    const totalCount = stTasks.length;
    const doneCount = doneTasks.length;

    let completionSummary = "";
    if (totalCount === 0) {
      completionSummary = `لم يتم تسجيل مهام بعد اليوم، لكن سُجل وقت تركيز قدره ${focusText}.`;
    } else if (doneCount === totalCount) {
      completionSummary = `ما شاء الله! تم إنجاز المهام بالكامل (${doneCount} من أصل ${totalCount}).`;
    } else {
      completionSummary = `تم إنجاز ${doneCount} ${doneCount === 1 ? "مهمة" : "مهام"} من أصل ${totalCount} ${totalCount === 1 ? "مهمة" : "مهام"}.`;
    }

    const autoEncouragement =
      totalCount > 0 && doneCount === totalCount
        ? `فخور جداً بالتزامك وإنهاء مهامك بالكامل اليوم يا ${studentName}، استمري بنفس الروح العالية نحو القمة.`
        : doneCount > 0
        ? `خطوة ممتازة يا ${studentName} على اللي أنجزتيه اليوم، واللي فاضل نكمله بهدوء وثبات من غير ضغط.`
        : `بداية جديدة يا ${studentName}، كل دقيقة تركيز بتفرق؛ ابدئي بأول مهمة وربنا يفتح عليكِ.`;

    const finalMessage = (customNote || "").trim() || autoEncouragement;

    const doneListText =
      doneTasks.length > 0
        ? doneTasks.map(t => `• ${t.title}${t.subject ? ` (${t.subject})` : ""}`).join("\n")
        : "• لا توجد مهام منجزة مسجلة بعد.";

    const pendingListText =
      pendingTasks.length > 0
        ? pendingTasks.map(t => `• ${t.title}${t.subject ? ` (${t.subject})` : ""}`).join("\n")
        : "• لا توجد مهام متبقية — كل المهام منجزة.";

    const title = `تقرير إنجاز ${studentName} (${currentStudyDayKey})`;
    const body = [
      `تقرير إنجاز ${studentName} — ${currentStudyDayKey}`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `📌 ملخص الإنجاز: ${completionSummary}`,
      `⏱️ ساعات التركيز اليوم: ${focusText}`,
      `⭐ النقاط: ${pointsVal} نقطة`,
      ``,
      `✅ المهام المنجزة (${doneTasks.length}):`,
      doneListText,
      ``,
      `⏳ المهام المتبقية (${pendingTasks.length}):`,
      pendingListText,
      ``,
      `💬 رسالة لكِ:`,
      finalMessage
    ].join("\n");

    return { studentName, title, body, pointsVal };
  }

  const currentlyStudying = useMemo(() => {
    const activeMap = new Map<string, { id: string; name: string; totalDayMins: number; currentSessionMins: number }>();
    const MAX_LIVE_AGE_MS = 2 * 60 * 60 * 1000;

    const getDayTotalForUid = (uid: string, fallbackMins: number) => {
      const fromTodayStats = todayStats.find(([id]) => id === uid)?.[1]?.totalMins;
      return Math.max(Number(fromTodayStats) || 0, Number(fallbackMins) || 0);
    };

    if (activeTimerTaskId && session?.user?.id) {
      const uid = session.user.id;
      const curMins = Math.floor(taskSeconds / 60);
      activeMap.set(uid, {
        id: uid,
        name: profile?.full_name || "أنتِ",
        currentSessionMins: curMins,
        totalDayMins: getDayTotalForUid(uid, curMins)
      });
    }

    liveSessions.forEach(s => {
      const uid = s.student_id;
      if (!uid || activeMap.has(uid)) return;

      const hasExplicitEnded = Boolean(s.ended_at) || s.status === "completed" || s.status === "paused";
      if (hasExplicitEnded || s.status !== "active") return;

      const startedAtMs = s.started_at ? new Date(s.started_at).getTime() : 0;
      if (!startedAtMs || Number.isNaN(startedAtMs)) return;

      const ageMs = Date.now() - startedAtMs;
      if (ageMs < 0 || ageMs > MAX_LIVE_AGE_MS) return;

      const baseMins = Number(s.focus_minutes) || 0;
      const runMins = Math.floor(ageMs / 60000);
      const curMins = Math.max(baseMins, runMins);

      activeMap.set(uid, {
        id: uid,
        name: s.student?.full_name || "طالبة",
        currentSessionMins: curMins,
        totalDayMins: getDayTotalForUid(uid, curMins)
      });
    });

    return Array.from(activeMap.values());
  }, [liveSessions, activeTimerTaskId, session, profile, taskSeconds, todayStats]);

  const smartAnalytics = useMemo(() => {
    return members.map(m => {
      const membershipId = m.id;
      const membershipStatus = m.status;
      const studentId = m.student_id;
      const studentName = m.student?.full_name || "طالبة";
      const approvedCount = submissions.filter(s => s.student_id === studentId && s.status === "approved").length;
      const lbRow = leaderboard.find((r: any) => r.student_id === studentId);
      const lbPts = Number(lbRow?.total_points) || 0;
      const bonusPts = bonusPointsByStudent[studentId] || 0;
      const studentPoints = lbPts > 0 ? lbPts : bonusPts;
      const activeSession = liveSessions.find(s => s.student_id === studentId);

      return { membershipId, membershipStatus, studentId, studentName, approvedCount, studentPoints, activeSession };
    }).sort((a, b) => b.studentPoints - a.studentPoints);
  }, [members, submissions, leaderboard, liveSessions, bonusPointsByStudent]);

  // Cumulative subject progress across all tasks without resetting on day change
  const subjectProgress = useMemo(() => {
    const myTasks = tasks.filter(t => t.student_id === session?.user?.id || !t.student_id);
    const map: Record<string, { total: number; completed: number; totalMins: number }> = {};

    AVAILABLE_SUBJECTS.forEach(sub => {
      map[sub] = { total: 0, completed: 0, totalMins: 0 };
    });

    myTasks.forEach(t => {
      const sub = t.subject || "القرآن الكريم";
      if (!map[sub]) map[sub] = { total: 0, completed: 0, totalMins: 0 };
      map[sub].total += 1;
      map[sub].totalMins += (Number(t.time_spent) || 0);
      const subObj = submissions.find(s => s.task_id === t.id);
      const isDone = Boolean(t.completed) || subObj?.status === "approved" || subObj?.status === "submitted";
      if (isDone) {
        map[sub].completed += 1;
      }
    });

    return AVAILABLE_SUBJECTS.map(sub => {
      const data = map[sub];
      const percent = data.total > 0 ? Math.round((data.completed / data.total) * 100) : 0;
      return { subject: sub, ...data, percent };
    });
  }, [tasks, submissions, session]);

  useEffect(() => {
    const saved = localStorage.getItem("qemma_pinned_day_honoree");
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved) as { dayKey?: string; studentId?: string };
      if (parsed?.dayKey === currentStudyDayKey && parsed?.studentId) {
        setPinnedDayHonoreeId(parsed.studentId);
      } else {
        localStorage.removeItem("qemma_pinned_day_honoree");
      }
    } catch (_e) {}
  }, [currentStudyDayKey]);

  const dailyHonorStats = useMemo(() => {
    const map: Record<string, { name: string; totalMins: number }> = {};
    todayStats.forEach(([uid, info]) => {
      map[uid] = { name: info.name, totalMins: info.totalMins };
    });
    return Object.entries(map).sort((a, b) => b[1].totalMins - a[1].totalMins);
  }, [todayStats]);

  const weeklyHonorStats = useMemo(() => {
    const minWeekStudyDay = getStudyDayKey(new Date(getAuthoritativeNow().getTime() - 6 * 24 * 60 * 60 * 1000));
    const map: Record<string, { name: string; totalMins: number }> = {};
    const seenIds = new Set<string>();
    liveSessions.forEach(s => {
      if (s.id && seenIds.has(s.id)) return;
      if (s.id) seenIds.add(s.id);
      const refTime = s.started_at || s.ended_at || s.created_at;
      const sessDay = s.study_day || (refTime ? getStudyDayKey(refTime) : "");
      if (!sessDay || sessDay < minWeekStudyDay) return;
      const uid = s.student_id;
      if (!uid) return;
      const displayName = resolveStudentDisplayName(uid, s.student?.full_name);
      const mins = getSessionApprovedMinutes(s);
      if (!map[uid]) {
        map[uid] = { name: displayName, totalMins: 0 };
      } else if ((map[uid].name === "طالبة" || map[uid].name === "طالب") && displayName !== "طالبة") {
        map[uid].name = displayName;
      }
      map[uid].totalMins += Math.min(MAX_SINGLE_SESSION_MINUTES, mins);
    });
    todayStats.forEach(([uid, info]) => {
      const displayName = resolveStudentDisplayName(uid, info.name);
      if (!map[uid]) {
        map[uid] = { name: displayName, totalMins: info.totalMins };
      } else {
        if ((map[uid].name === "طالبة" || map[uid].name === "طالب") && displayName !== "طالبة") map[uid].name = displayName;
        map[uid].totalMins = Math.max(map[uid].totalMins, info.totalMins);
      }
    });
    return Object.entries(map).sort((a, b) => b[1].totalMins - a[1].totalMins);
  }, [liveSessions, todayStats, members, leaderboard, session?.user?.id, profile?.full_name, approvedSessionMinsMap, tasks, submissions, currentStudyDayKey]);

  const monthlyHonorStats = useMemo(() => {
    const currentStudyMonth = currentStudyDayKey.slice(0, 7);
    const map: Record<string, { name: string; totalMins: number }> = {};
    const seenIds = new Set<string>();
    liveSessions.forEach(s => {
      if (s.id && seenIds.has(s.id)) return;
      if (s.id) seenIds.add(s.id);
      const refTime = s.started_at || s.ended_at || s.created_at;
      const sessDay = s.study_day || (refTime ? getStudyDayKey(refTime) : "");
      if (!sessDay || sessDay.slice(0, 7) !== currentStudyMonth) return;
      const uid = s.student_id;
      if (!uid) return;
      const displayName = resolveStudentDisplayName(uid, s.student?.full_name);
      const mins = getSessionApprovedMinutes(s);
      if (!map[uid]) {
        map[uid] = { name: displayName, totalMins: 0 };
      } else if ((map[uid].name === "طالبة" || map[uid].name === "طالب") && displayName !== "طالبة") {
        map[uid].name = displayName;
      }
      map[uid].totalMins += Math.min(MAX_SINGLE_SESSION_MINUTES, mins);
    });
    todayStats.forEach(([uid, info]) => {
      const displayName = resolveStudentDisplayName(uid, info.name);
      if (!map[uid]) {
        map[uid] = { name: displayName, totalMins: info.totalMins };
      } else {
        if ((map[uid].name === "طالبة" || map[uid].name === "طالب") && displayName !== "طالبة") map[uid].name = displayName;
        map[uid].totalMins = Math.max(map[uid].totalMins, info.totalMins);
      }
    });
    return Object.entries(map).sort((a, b) => b[1].totalMins - a[1].totalMins);
  }, [liveSessions, todayStats, members, leaderboard, session?.user?.id, profile?.full_name, approvedSessionMinsMap, tasks, submissions, currentStudyDayKey]);

  const challenge100Stats = useMemo(() => {
    const TARGET_MINUTES = 100 * 60;
    const TOTAL_DAYS = 12;

    const startParts = challenge100StartKey.split("-").map(Number);
    const curParts = currentStudyDayKey.split("-").map(Number);
    let elapsedDays = 1;
    if (startParts.length === 3 && curParts.length === 3) {
      const dStart = Date.UTC(startParts[0], (startParts[1] || 1) - 1, startParts[2] || 1);
      const dCur = Date.UTC(curParts[0], (curParts[1] || 1) - 1, curParts[2] || 1);
      elapsedDays = Math.min(TOTAL_DAYS, Math.max(1, Math.floor((dCur - dStart) / 86400000) + 1));
    }

    const minutesByStudent: Record<string, { name: string; totalMins: number }> = {};
    const ensureEntry = (uid: string, fallbackName?: string) => {
      if (!uid) return null;
      const resolvedName = resolveStudentDisplayName(uid, fallbackName);
      if (!minutesByStudent[uid]) {
        minutesByStudent[uid] = { name: resolvedName, totalMins: 0 };
      } else if (resolvedName !== "طالبة" && (minutesByStudent[uid].name === "طالبة" || minutesByStudent[uid].name === "طالب")) {
        minutesByStudent[uid].name = resolvedName;
      }
      return minutesByStudent[uid];
    };

    const seenChallengeSessionIds = new Set<string>();
    const approvedSessionMinsByStudent: Record<string, number> = {};
    liveSessions.forEach(s => {
      const refTime = s.started_at || s.ended_at || s.created_at;
      const sessDay = s.study_day || (refTime ? getStudyDayKey(refTime) : "");
      if (!sessDay || sessDay < challenge100StartKey) return;

      const uid = s.student_id;
      if (!uid) return;
      if (s.id && seenChallengeSessionIds.has(s.id)) return;
      if (s.id) seenChallengeSessionIds.add(s.id);

      const approvedMins = getSessionApprovedMinutes(s);
      if (approvedMins <= 0) return;

      const safeMins = Math.min(MAX_SINGLE_SESSION_MINUTES, Math.floor(approvedMins));
      ensureEntry(uid, s.student?.full_name);
      approvedSessionMinsByStudent[uid] = (approvedSessionMinsByStudent[uid] || 0) + safeMins;
    });

    const approvedTaskMinsByStudentChallenge: Record<string, number> = {};
    tasks.forEach(t => {
      if (!t?.student_id) return;
      const tDay = (t.due_date || t.scheduled_day || (t.created_at ? getStudyDayKey(t.created_at) : "")).toString().slice(0, 10);
      if (tDay && tDay < challenge100StartKey) return;
      const appMins = getTaskApprovedMinutes(t);
      if (appMins > 0) {
        ensureEntry(t.student_id);
        approvedTaskMinsByStudentChallenge[t.student_id] =
          (approvedTaskMinsByStudentChallenge[t.student_id] || 0) + Math.min(MAX_SINGLE_SESSION_MINUTES, appMins);
      }
    });

    const allTrackedUids = new Set([
      ...Object.keys(approvedSessionMinsByStudent),
      ...Object.keys(approvedTaskMinsByStudentChallenge)
    ]);
    allTrackedUids.forEach(uid => {
      const entry = ensureEntry(uid);
      if (entry) {
        entry.totalMins = Math.max(
          approvedSessionMinsByStudent[uid] || 0,
          approvedTaskMinsByStudentChallenge[uid] || 0
        );
      }
    });

    const ranked = Object.entries(minutesByStudent)
      .map(([uid, info]) => {
        const pct = Math.min(100, Math.round((info.totalMins / TARGET_MINUTES) * 100));
        const reached100 = info.totalMins >= TARGET_MINUTES;
        return {
          studentId: uid,
          name: info.name,
          totalMins: info.totalMins,
          hoursDecimal: (info.totalMins / 60).toFixed(1),
          pct,
          reached100
        };
      })
      .sort((a, b) => b.totalMins - a.totalMins);

    const autoBreaker = ranked.find(r => r.reached100)?.studentId || "";
    const effectiveBreakerId = firstBreakerStudentId || autoBreaker;
    const breakerEntry = ranked.find(r => r.studentId === effectiveBreakerId);

    const myMins = session?.user?.id ? (minutesByStudent[session.user.id]?.totalMins || 0) : 0;
    const myPct = Math.min(100, Math.round((myMins / TARGET_MINUTES) * 100));
    const expectedMinsByToday = Math.round((TARGET_MINUTES / TOTAL_DAYS) * elapsedDays);
    const onTrack = myMins >= expectedMinsByToday;

    return {
      targetHours: 100,
      targetMinutes: TARGET_MINUTES,
      totalDays: TOTAL_DAYS,
      elapsedDays,
      remainingDays: Math.max(0, TOTAL_DAYS - elapsedDays),
      ranked,
      breakerStudentId: effectiveBreakerId,
      breakerName: breakerEntry?.name || "",
      myMins,
      myRemainingMins: Math.max(0, TARGET_MINUTES - myMins),
      myRemainingHours: (Math.max(0, TARGET_MINUTES - myMins) / 60).toFixed(1),
      myHours: (myMins / 60).toFixed(1),
      myPct,
      onTrack,
      expectedHoursByToday: (expectedMinsByToday / 60).toFixed(1)
    };
  }, [challenge100StartKey, currentStudyDayKey, members, leaderboard, session?.user?.id, profile?.full_name, liveSessions, tasks, firstBreakerStudentId, approvedSessionMinsMap, approvedTaskHoursMap, submissions]);

  const handleSetFirstBreaker = (studentId: string) => {
    setFirstBreakerStudentId(studentId);
    try {
      localStorage.setItem("qemma_100h_first_breaker", studentId);
    } catch (_e) {}
    const stName = members.find(m => m.student_id === studentId)?.student?.full_name || "الطالبة";
    setMessage(`تم اعتماد "${stName}" كأول كاسرة لحاجز الـ 100 ساعة.`);
  };

  const handleReset100ChallengeWindow = async () => {
    const startNow = getStudyDayKey(getAuthoritativeNow());
    setChallenge100StartKey(startNow);
    setFirstBreakerStudentId("");
    try {
      localStorage.setItem("qemma_100h_start_day", startNow);
      localStorage.removeItem("qemma_100h_first_breaker");
    } catch (_e) {}
    if (supabase) {
      try {
        await supabase.from("challenge_100h_settings").upsert(
          {
            id: 1,
            start_study_day: startNow,
            updated_at: new Date().toISOString()
          },
          { onConflict: "id" }
        );
      } catch (_e) {}
    }
    setMessage("تم بدء دورة جديدة لتحدي الـ 100 ساعة خلال 12 يوماً اعتباراً من اليوم.");
  };

  const handleAddConfession = async (e: FormEvent) => {
    e.preventDefault();
    if (!confessionInput.trim() && !confessionBlocked.trim()) return;
    const composedParts = [
      confessionInput.trim() ? `✅ ما تم إنجازه: ${confessionInput.trim()}` : "",
      confessionBlocked.trim() ? `⚠️ ما عطّلني أو شتّتني: ${confessionBlocked.trim()}` : "",
      confessionHelpSubject ? `📚 مادة محتاجة مساعدة: ${confessionHelpSubject}` : "",
      confessionTomorrowGoal.trim() ? `🎯 هدف الغد: ${confessionTomorrowGoal.trim()}` : ""
    ].filter(Boolean);

    const composedText = composedParts.join("\n");
    const authorDisplay = confessionAnon ? "طالبة في كرسي الاعتراف" : (profile?.full_name || "طالبة");
    let createdId = `conf-${Date.now()}`;

    if (supabase && session?.user?.id) {
      try {
        const { data: inserted } = await supabase
          .from("study_confessions")
          .insert([{
            camp_id: camp?.id || null,
            student_id: session.user.id,
            author_name: profile?.full_name || "طالبة",
            is_anonymous: confessionAnon,
            content: composedText,
            study_day: currentStudyDayKey
          }])
          .select("id")
          .maybeSingle();
        if (inserted?.id) createdId = String(inserted.id);
      } catch (_e) {}
    }

    const item: ConfessionEntry = {
      id: createdId,
      author: authorDisplay,
      text: composedText,
      dayKey: currentStudyDayKey
    };
    const next = [item, ...confessionsList].slice(0, 40);
    setConfessionsList(next);
    try {
      localStorage.setItem("qemma_study_confessions", JSON.stringify(next));
    } catch (_e) {}
    setConfessionInput("");
    setConfessionBlocked("");
    setConfessionTomorrowGoal("");
    setMessage("تم تسجيل اعترافك الدراسي بنجاح.");
  };

  const pinnedHonoreeName = useMemo(() => {
    if (!pinnedDayHonoreeId) return "";
    const fromMember = members.find(m => m.student_id === pinnedDayHonoreeId)?.student?.full_name;
    if (fromMember) return fromMember;
    const fromDaily = dailyHonorStats.find(([uid]) => uid === pinnedDayHonoreeId)?.[1]?.name;
    return fromDaily || "بطلة اليوم";
  }, [pinnedDayHonoreeId, members, dailyHonorStats]);

  async function pinDailyMedal(studentId: string) {
    if (!studentId) return;
    setHonoringStudentId(studentId);
    try {
      setPinnedDayHonoreeId(studentId);
      try {
        localStorage.setItem(
          "qemma_pinned_day_honoree",
          JSON.stringify({ dayKey: currentStudyDayKey, studentId })
        );
      } catch (_e) {}
      const studentName =
        members.find(m => m.student_id === studentId)?.student?.full_name ||
        dailyHonorStats.find(([uid]) => uid === studentId)?.[1]?.name ||
        "بطلة اليوم";

      if (supabase) {
        await supabase.from("notifications").insert([{
          user_id: studentId,
          notification_type: "daily_medal",
          title: "🏅 وسام تكريم بطلة اليوم من الدكتور!",
          body: `مبروك يا ${studentName}، تم تثبيت وسام تكريم اليوم باسمك تقديراً لالتزامك وإنجازك (${currentStudyDayKey}).`
        }]);
      }
      setMessage(`تم تثبيت وسام تكريم اليوم باسم ${studentName}.`);
    } finally {
      setHonoringStudentId(null);
    }
  }

  const getQuranWirdLabel = (unitType: "quarter" | "page" | "half_juz", stepIndex: number, startLabel: string) => {
    const safeIdx = Math.max(0, Number(stepIndex) || 0);
    if (safeIdx === 0 && startLabel?.trim()) {
      return startLabel.trim();
    }
    if (unitType === "quarter") {
      const quarterNum = safeIdx + 1;
      const hizbNum = Math.ceil(quarterNum / 4);
      const quarterInHizb = ((quarterNum - 1) % 4) + 1;
      const approxSurahIdx = Math.min(
        QURAN_SURAHS.length - 1,
        Math.floor((quarterNum - 1) / 4)
      );
      return `الربع ${quarterInHizb} من الحزب ${hizbNum} (قرب ${QURAN_SURAHS[approxSurahIdx]})`;
    }
    if (unitType === "half_juz") {
      const halfNum = safeIdx + 1;
      const juzNum = Math.ceil(halfNum / 2);
      const halfInJuz = halfNum % 2 === 1 ? "النصف الأول" : "النصف الثاني";
      return `${halfInJuz} من الجزء ${juzNum}`;
    }
    const pageNum = Math.min(604, safeIdx + 1);
    return `صفحة ${pageNum} من المصحف الشريف`;
  };

  useEffect(() => {
    const uid = session?.user?.id || "guest";
    const saved = localStorage.getItem(`qemma_quran_wird_${uid}`);
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === "object") {
        setQuranTracker(prev => ({ ...prev, ...parsed }));
      }
    } catch (_e) {}
  }, [session?.user?.id]);

  const saveQuranTracker = (nextState: typeof quranTracker) => {
    setQuranTracker(nextState);
    const uid = session?.user?.id || "guest";
    try {
      localStorage.setItem(`qemma_quran_wird_${uid}`, JSON.stringify(nextState));
    } catch (_e) {}
  };

  const todayWirdLabel = useMemo(() => {
    return getQuranWirdLabel(
      quranTracker.unitType,
      quranTracker.stepIndex,
      quranTracker.customStartLabel
    );
  }, [quranTracker]);

  const nextDayWirdLabel = useMemo(() => {
    return getQuranWirdLabel(
      quranTracker.unitType,
      quranTracker.stepIndex + 1,
      quranTracker.customStartLabel
    );
  }, [quranTracker]);

  const isTodayWirdCompleted = quranTracker.lastCompletedDayKey === currentStudyDayKey;

  const completeTodayQuranWird = () => {
    if (isTodayWirdCompleted) return;
    const nextStep = quranTracker.stepIndex + 1;
    const nextLabel = getQuranWirdLabel(
      quranTracker.unitType,
      nextStep,
      quranTracker.customStartLabel
    );
    const updated = {
      ...quranTracker,
      stepIndex: nextStep,
      lastCompletedDayKey: currentStudyDayKey
    };
    saveQuranTracker(updated);

    if (!ibadah.quran) {
      const updatedIbadah = { ...ibadah, quran: true };
      setIbadah(updatedIbadah);
      try {
        localStorage.setItem(`qemma_ibadah_${currentStudyDayKey}`, JSON.stringify(updatedIbadah));
      } catch (_e) {}
      void syncIbadahToSupabase(updatedIbadah, currentStudyDayKey);
    }
    setMessage(`ما شاء الله! تم تسجيل ورد اليوم، والورد القادم تلقائياً هو: ${nextLabel}`);
  };

  async function executeConfirmedAction() {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.onConfirm();
    } finally {
      setConfirmBusy(false);
      setConfirmState(null);
    }
  }

  const myTodayTasks = useMemo(() => {
    if (!session?.user?.id) return [];
    return tasks.filter(t => (t.student_id === session.user.id || !t.student_id) && getTaskScheduleBucket(t) === "today");
  }, [tasks, session?.user?.id, submissions, currentStudyDayKey]);

  const myCompletedTasksCount = useMemo(() => {
    if (!session?.user?.id) return 0;
    return tasks.filter(t => (t.student_id === session.user.id || !t.student_id) && isTaskCompletedRow(t)).length;
  }, [tasks, session?.user?.id, submissions]);

  return (
    <main className="appShell">
      {!supabase ? (
        <section className="auth card"><h1>ربط المنصة مطلوب</h1></section>
      ) : !session ? (
        <section className="auth card">
          <div className="eyebrow">منصة تيم متابعة دكتور عمر جمال</div>
          <h1>كل يوم فرصة<br /><em>لإنجاز جديد.</em></h1>
          <div className="switch">
            <button type="button" className={mode === "login" ? "chosen" : ""} onClick={() => setMode("login")}>دخول</button>
            <button type="button" className={mode === "signup" ? "chosen" : ""} onClick={() => setMode("signup")}>حساب جديد</button>
          </div>
          <form onSubmit={authSubmit} className="form">
            {mode === "signup" && <label>الاسم<input value={name} onChange={e => setName(e.target.value)} required /></label>}
            <label>البريد الإلكتروني<input type="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
            <label>كلمة المرور<input type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={6} /></label>
            <button className="primary" disabled={busy}>{busy ? "جارٍ..." : "تنفيذ"}</button>
          </form>
          {message && <Notice onDismiss={() => setMessage("")}>{message}</Notice>}
        </section>
      ) : loading ? (
        <section className="card"><p>جارٍ التحميل...</p></section>
      ) : !profile ? (
        <section className="card"><h2>الحساب غير مكتمل</h2><button type="button" onClick={logout}>خروج</button></section>
      ) : (
        <>
          <aside className="sidebar">
            <Brand />
            <div className="userbox">
              <div className="avatar">{profile.full_name?.slice(0, 1) || "م"}</div>
              <div><b>{profile.full_name}</b><small>{isDoctor ? "إدارة المنصة" : "طالبة مجتهدة"}</small></div>
            </div>
            {!isDoctor && (
              <div style={{ background: "rgba(16, 185, 129, 0.1)", border: "1px solid #10b981", borderRadius: "12px", padding: "12px", margin: "10px 0", textAlign: "center" }}>
                <div style={{ fontSize: "2rem" }}>{levelInfo.stage}</div>
                <div style={{ fontSize: "0.8rem", fontWeight: "bold", color: "#10b981" }}>{levelInfo.title}</div>
                <div style={{ fontSize: "0.75rem", color: "#94a3b8" }}>إجمالي النقاط التراكمية: {totalPoints}</div>
              </div>
            )}
            <nav>
              {(isDoctor ? [
                ["home", "الرئيسية"],
                ["doctor_ai", "لوحة الـ AI (جداول وتقارير)"],
                ["daily_report", "إرسال تقرير اليوم للطالبة 📋"],
                ["smart_analytics", "ملفات الطلاب والساعات والنقاط 📊"],
                ["challenge_100", "تحدي 100 ساعة (12 يوم) ⚡"],
                ["confessions_tab", "كرسي الاعتراف الدراسي 🪑"],
                ["doctor_inbox", "صندوق رسائل وتقارير الطلاب"],
                ["requests", "طلبات الانضمام"],
                ["reviews", "مراجعة إنجازات الطلاب"],
                ["live_room", "غرفة المذاكرة الحية"],
                ["discussions", "منتدى المناقشات"],
                ["competitions", "الأسبوع والشهر ولوحة الشرف"],
                ["announcements", "الإعلانات"]
              ] : [
                ["home", "الرئيسية"],
                ["tasks", "جدول المهام"],
                ["subject_progress", "تقدم المواد الدراسية 📚"],
                ["submission", "إثبات الإنجاز"],
                ["today_tomorrow_plan", "إنجاز اليوم وخطة الغد 📝"],
                ["analytics_dashboard", "تقرير الأداء والرسوم البيانية 📊"],
                ["backlog_plan", "خطة إنقاذ التراكمات"],
                ["ibadah", "جدول العبادات"],
                ["live_room", "غرفة المذاكرة وساعة التركيز"],
                ["discussions", "منتدى المناقشات"],
                ["reports", "تقارير الأداء"],
                ["challenge_100", "تحدي 100 ساعة (12 يوم) ⚡"],
                ["confessions_tab", "كرسي الاعتراف الدراسي 🪑"],
                ["competitions", "الأسبوع والشهر ولوحة الشرف"],
                ["notifications", "الإشعارات"],
                ["profile", "ملفي الشخصي"]
              ]).map(([id, label]) => (
                <button key={id} type="button" className={tab === id ? "navActive" : ""} onClick={() => setTab(id)}>
                  {label}
                </button>
              ))}
            </nav>
            <div style={{ display: "flex", flexDirection: "column", gap: "5px", marginTop: "auto" }}>
              <button type="button" className="logout" onClick={logout}>تسجيل الخروج</button>
            </div>
          </aside>

          <section className="content">
            <header className="pageHead" style={{ borderBottom: "2px solid #334155", paddingBottom: "15px", marginBottom: "20px" }}>
              <div>
                <div className="eyebrow" style={{ color: "#38bdf8", fontWeight: "bold" }}>منصة تيم متابعة دكتور عمر جمال</div>
                <h1>{isDoctor ? "لوحة متابعة وإدارة المنصة الاحترافية" : "لوحة الطالبة — متابعة الإنجاز والتركيز"}</h1>
                <p className="muted">{camp?.name || "المنصة"} · {today()}</p>
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                <button type="button" className="soft" onClick={refresh}>تحديث البيانات</button>
              </div>
            </header>

            {message && <Notice onDismiss={() => setMessage("")}>{message}</Notice>}

            {!camp ? (
              <section className="card"><h2>لم يتم إنشاء المنصة بعد</h2></section>
            ) : !isDoctor && !activeMember ? (
              <section className="card pendingCard">
                <div className="bigIcon">⌛</div>
                <h2>{pending ? "طلبكِ قيد المراجعة من الإدارة" : "أهلاً بكِ في منصة تيم متابعة دكتور عمر جمال"}</h2>
                {!pending && <button type="button" className="primary" onClick={applyToCamp}>إرسال طلب الانضمام للمنصة</button>}
              </section>
            ) : (
              <>
                {tab === "home" && (
                  <>
                    {!isDoctor && (
                      <div
                        className="card"
                        style={{
                          background: "linear-gradient(135deg, #0f172a, #1e293b)",
                          border: "1px solid #38bdf8",
                          borderRadius: "18px",
                          padding: "20px",
                          color: "#f8fafc",
                          marginBottom: "18px"
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "12px" }}>
                          <div>
                            <span style={{ background: "rgba(56, 189, 248, 0.16)", color: "#38bdf8", padding: "3px 10px", borderRadius: "20px", fontSize: "0.78rem", fontWeight: "bold" }}>
                              متابعة سريعة لليوم
                            </span>
                            <h2 style={{ margin: "6px 0 0", color: "#ffffff", fontSize: "1.2rem" }}>
                              خلصتِ مهامك النهاردة؟
                            </h2>
                          </div>
                          <span style={{ fontSize: "0.84rem", color: "#94a3b8" }}>
                            المهام المكتملة: <b style={{ color: "#34d399" }}>{myCompletedTasksCount}</b>
                          </span>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: "10px", marginBottom: "12px" }}>
                          {[
                            { id: "all_done", label: "✅ خلصتها كلها" },
                            { id: "partial", label: "⚡ خلصت جزء منها" },
                            { id: "not_started", label: "🕒 ما اشتغلتش في المهام النهاردة" }
                          ].map(opt => {
                            const selected = dailyCheckinChoice === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setDailyCheckinChoice(opt.id as any)}
                                style={{
                                  padding: "12px 14px",
                                  borderRadius: "12px",
                                  border: selected ? "2px solid #38bdf8" : "1px solid #334155",
                                  background: selected ? "rgba(56, 189, 248, 0.18)" : "#0f172a",
                                  color: "#ffffff",
                                  fontWeight: "bold",
                                  cursor: "pointer",
                                  textAlign: "center",
                                  fontSize: "0.9rem"
                                }}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>

                        {dailyCheckinChoice && (
                          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center", paddingTop: "10px", borderTop: "1px solid #334155" }}>
                            <input
                              value={dailyCheckinNote}
                              onChange={e => setDailyCheckinNote(e.target.value)}
                              placeholder="ملاحظة مختصرة للدكتور (اختياري)..."
                              style={{ flex: 1, minWidth: "200px", background: "#0f172a", color: "#fff", border: "1px solid #475569", borderRadius: "10px", padding: "9px 12px" }}
                            />
                            <button
                              type="button"
                              className="primary small"
                              style={{ background: "#10b981", color: "#fff", padding: "10px 18px" }}
                              disabled={sendingDailyCheckin}
                              onClick={submitDailyCheckinToDoctor}
                            >
                              {sendingDailyCheckin ? "جارٍ الإرسال..." : "إرسال للدكتور"}
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="stats">
                      <Stat label="مهام اليوم النشطة" value={myTodayTasks.length} />
                      <Stat label="المهام المكتملة" value={myCompletedTasksCount} />
                      <Stat label="إجمالي النقاط التراكمية" value={totalPoints} />
                      <Stat label="وقت التركيز اليوم" value={formatDurationHoursMins(currentStudentFocusMinsToday)} />
                    </div>

                    {!isDoctor && (
                      <section
                        className="card"
                        style={{
                          background: "#0f172a",
                          color: "#f8fafc",
                          border: "1px solid #334155",
                          borderRadius: "18px",
                          padding: "20px",
                          marginTop: "18px"
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "14px" }}>
                          <div>
                            <h3 style={{ margin: 0, color: "#38bdf8", fontSize: "1.12rem" }}>مهام اليوم التفاعلية</h3>
                            <p style={{ margin: "4px 0 0", fontSize: "0.84rem", color: "#94a3b8" }}>
                              تحديث فوري لحالة إنجاز المهام في قاعدة البيانات ولوحة الدكتور والرسوم البيانية.
                            </p>
                          </div>
                          <button type="button" className="soft small" onClick={() => setTab("tasks")}>
                            إدارة جميع المهام
                          </button>
                        </div>

                        {myTodayTasks.length === 0 ? (
                          <Empty>لا توجد مهام مجدولة لليوم حالياً — أضيفي مهامك من جدول المهام.</Empty>
                        ) : (
                          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                            {myTodayTasks.map(t => {
                              const done = isTaskCompletedRow(t);
                              const isRunning = activeTimerTaskId === t.id;
                              return (
                                <div
                                  key={t.id}
                                  style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    flexWrap: "wrap",
                                    gap: "12px",
                                    background: "#1e293b",
                                    border: done ? "1px solid #10b981" : "1px solid #334155",
                                    borderRadius: "12px",
                                    padding: "12px 16px"
                                  }}
                                >
                                  <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                                    <button
                                      type="button"
                                      onClick={() => openProofModal(t)}
                                      aria-label={done ? "مكتملة" : "إتمام المهمة مع إرفاق إثبات"}
                                      style={{
                                        width: "26px",
                                        height: "26px",
                                        borderRadius: "999px",
                                        border: done ? "2px solid #10b981" : "2px solid #38bdf8",
                                        background: done ? "#10b981" : "transparent",
                                        color: "#ffffff",
                                        fontWeight: "bold",
                                        display: "inline-flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        cursor: "pointer",
                                        flexShrink: 0
                                      }}
                                    >
                                      {done ? "✓" : ""}
                                    </button>
                                    <div>
                                      <b style={{ color: done ? "#a7f3d0" : "#ffffff", textDecoration: done ? "line-through" : "none" }}>
                                        {t.title}
                                      </b>
                                      <div style={{ fontSize: "0.8rem", color: "#94a3b8" }}>
                                        {t.subject || "عام"} · المسجل: <b>{formatDurationHoursMins(getTaskRecordedMinutes(t))}</b>
                                      </div>
                                    </div>
                                  </div>

                                  <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                                    <button
                                      type="button"
                                      className={isRunning ? "danger small" : "soft small"}
                                      onClick={() => toggleTaskTimer(t.id, t.time_spent)}
                                    >
                                      {isRunning ? `إيقاف (${formatClockFromSeconds(taskSeconds)})` : "تشغيل المؤقت"}
                                    </button>
                                    {!done && (
                                      <button type="button" className="primary small" onClick={() => openProofModal(t)}>
                                        إثبات وإرسال
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    )}

                    {isDoctor && (
                      <div className="grid2" style={{ marginTop: "16px" }}>
                        <section className="card">
                          <h3>طلبات الانضمام المعلقة</h3>
                          <b className="number">{members.filter(m => m.status === "pending").length}</b>
                          <button type="button" className="textBtn" onClick={() => setTab("requests")}>مراجعة الطلبات</button>
                        </section>
                        <section className="card">
                          <h3>صندوق رسائل وتقارير الطلاب</h3>
                          <b className="number">{studentNotes.filter(n => !archivedNoteIds.includes(n.id)).length}</b>
                          <button type="button" className="textBtn" onClick={() => setTab("doctor_inbox")}>فتح الصندوق</button>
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
                        <h2 style={{ color: "#38bdf8", margin: 0, fontSize: "1.4rem" }}>تقدم المواد الدراسية (تراكمي وثابت)</h2>
                        <p style={{ margin: "4px 0 0", fontSize: "0.88rem", color: "#94a3b8" }}>
                          نسب الإنجاز والساعات تراكمية وثابتة لجميع المواد العلمية والأدبية والشرعية واللغات دون تصفير تلقائي.
                        </p>
                      </div>
                    </div>

                    <form className="form" onSubmit={createMyTask} style={{ background: "#1e293b", border: "1px solid #334155", padding: "16px", borderRadius: "14px", marginBottom: "24px" }}>
                      <h3 style={{ color: "#38bdf8", marginTop: 0, marginBottom: "12px", fontSize: "1.05rem" }}>إضافة مهمة لمادة دراسية</h3>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px" }}>
                        <label style={{ color: "#cbd5e1" }}>المادة
                          <select value={myTaskSubject} onChange={e => setMyTaskSubject(e.target.value)} style={{ padding: "10px", borderRadius: "8px", background: "#0f172a", color: "#fff", border: "1px solid #334155", width: "100%", marginTop: "4px" }}>
                            {AVAILABLE_SUBJECTS.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                          </select>
                        </label>
                        <label style={{ color: "#cbd5e1" }}>عنوان المهمة
                          <input value={myTaskTitle} onChange={e => setMyTaskTitle(e.target.value)} required placeholder="مثال: فصل التاريخ / درس الجغرافيا / باب الفقه" style={{ marginTop: "4px" }} />
                        </label>
                      </div>
                      <button type="submit" className="primary" style={{ marginTop: "12px", background: "#0284c7" }}>إضافة المهمة</button>
                    </form>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))", gap: "16px" }}>
                      {subjectProgress.map(item => (
                        <div key={item.subject} style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "16px", padding: "18px" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                            <b style={{ color: "#fff", fontSize: "1.05rem" }}>{item.subject}</b>
                            <span style={{ background: "rgba(56, 189, 248, 0.15)", color: "#38bdf8", padding: "3px 10px", borderRadius: "20px", fontSize: "0.82rem", fontWeight: "bold" }}>{item.percent}%</span>
                          </div>
                          <div style={{ fontSize: "0.82rem", color: "#94a3b8", marginBottom: "6px" }}>
                            <span>المهام المنجزة: <b>{item.completed} من {item.total}</b></span>
                            <span style={{ float: "left" }}>الوقت التراكمي: <b>{formatDurationHoursMins(item.totalMins)}</b></span>
                          </div>
                          <div style={{ width: "100%", background: "#0f172a", height: "10px", borderRadius: "5px", overflow: "hidden", marginBottom: "12px" }}>
                            <div style={{ width: `${item.percent}%`, background: "linear-gradient(90deg, #38bdf8, #34d399)", height: "100%", borderRadius: "5px", transition: "width 0.5s ease" }} />
                          </div>
                          <button type="button" className="soft small" style={{ width: "100%", background: "#334155", color: "#fff", border: "none" }} onClick={() => setTab("tasks")}>
                            إدارة مهام {item.subject}
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {tab === "smart_analytics" && isDoctor && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "22px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                        <span style={{ fontSize: "2rem" }}>📊</span>
                        <div>
                          <h2 style={{ color: "#38bdf8", margin: 0, fontSize: "1.4rem" }}>ملفات الطلاب والساعات المعتمدة والنقاط التراكمية</h2>
                          <p style={{ margin: "4px 0 0", fontSize: "0.88rem", color: "#94a3b8" }}>
                            فتح ملف أي طالبة، متابعة ساعاتها ومهامها وحالتها، وتحديد نقاط المهام المحفوظة والمتراكمة.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="primary small"
                        style={{ background: "#0284c7", color: "#fff" }}
                        onClick={() => { void refresh(); setMessage("تم تحديث بيانات الطلاب والإحصائيات لحظياً."); }}
                      >
                        🔄 تحديث لحظي
                      </button>
                    </div>

                    <div className="analytics-chart-card doctor-chart-card">
                      <div className="analytics-chart-heading">
                        <div><span className="analytics-kicker">نظرة سريعة</span><h3>مقارنة إنجاز الطلاب</h3><p>عدد المهام المعتمدة لكل طالبة حسب البيانات المحمّلة.</p></div>
                        <span className="analytics-chart-total">{smartAnalytics.length} <small>طالبة</small></span>
                      </div>
                      <div className="doctor-bars">
                        {smartAnalytics.slice(0, 8).map(st => {
                          const max = Math.max(1, ...smartAnalytics.map(item => item.approvedCount));
                          const width = Math.max(2, (st.approvedCount / max) * 100);
                          return (
                            <div className="doctor-bar-row" key={st.studentId}>
                              <span title={st.studentName}>{st.studentName}</span>
                              <div><i style={{ width: `${width}%` }} /></div>
                              <b>{st.approvedCount}</b>
                            </div>
                          );
                        })}
                        {smartAnalytics.length === 0 && <p className="analytics-empty">لا توجد بيانات طلاب لعرضها حتى الآن.</p>}
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "18px", marginBottom: "28px" }}>
                      {smartAnalytics.map(st => {
                        const maxPts = Math.max(...smartAnalytics.map(x => x.studentPoints), 100);
                        const pct = Math.min(Math.round((st.studentPoints / maxPts) * 100), 100);
                        const isLiveNow = currentlyStudying.some(c => c.id === st.studentId);
                        return (
                          <div key={st.membershipId || st.studentId} style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "16px", padding: "20px" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px", gap: "8px", flexWrap: "wrap" }}>
                              <b style={{ color: "#ffffff", fontSize: "1.08rem" }}>{st.studentName}</b>
                              <span style={{ background: "rgba(56, 189, 248, 0.15)", color: "#38bdf8", padding: "4px 12px", borderRadius: "20px", fontSize: "0.82rem", fontWeight: "bold" }}>{st.studentPoints} نقطة</span>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.84rem", color: "#94a3b8", marginBottom: "8px" }}>
                              <span>المهام المعتمدة: <b>{st.approvedCount}</b></span>
                              <span>الحالة: <b style={{ color: isLiveNow ? "#34d399" : "#cbd5e1" }}>{isLiveNow ? "تذاكر الآن" : membershipStatusArabic(st.membershipStatus)}</b></span>
                            </div>
                            <div style={{ width: "100%", background: "#0f172a", height: "10px", borderRadius: "5px", overflow: "hidden", marginBottom: "14px" }}>
                              <div style={{ width: `${pct}%`, background: "linear-gradient(90deg, #38bdf8, #34d399)", height: "100%", borderRadius: "5px" }} />
                            </div>
                            <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "10px", marginBottom: "12px" }}>
                              <div style={{ fontSize: "0.78rem", color: "#fbbf24", fontWeight: "bold", marginBottom: "6px" }}>
                                نقاط المهام (تحفظ وتُراكم في رصيد الطالبة):
                              </div>
                              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                                <input
                                  type="number"
                                  value={manualBonusPointsMap[st.studentId] ?? ""}
                                  onChange={e => setManualBonusPointsMap(prev => ({ ...prev, [st.studentId]: e.target.value }))}
                                  placeholder="نقاط (مثال: 50)"
                                  style={{ flex: "0 0 115px", padding: "6px 8px", borderRadius: "6px", background: "#1e293b", color: "#fff", border: "1px solid #475569", fontSize: "0.82rem" }}
                                />
                                <input
                                  type="text"
                                  value={manualBonusReasonMap[st.studentId] ?? ""}
                                  onChange={e => setManualBonusReasonMap(prev => ({ ...prev, [st.studentId]: e.target.value }))}
                                  placeholder="سبب أو ملاحظة (اختياري)"
                                  style={{ flex: 1, minWidth: "120px", padding: "6px 8px", borderRadius: "6px", background: "#1e293b", color: "#fff", border: "1px solid #475569", fontSize: "0.82rem" }}
                                />
                                <button
                                  type="button"
                                  className="primary small"
                                  style={{ background: "#10b981", color: "#fff", border: "none" }}
                                  disabled={manualBonusBusyId === st.studentId}
                                  onClick={() => addManualPointsToStudent(st.studentId, st.studentName)}
                                >
                                  {manualBonusBusyId === st.studentId ? "جارٍ..." : "اعتماد النقاط"}
                                </button>
                              </div>
                            </div>
                            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                              <button type="button" className="soft small" style={{ flex: 1, background: "#334155", color: "#fff", border: "none" }} onClick={() => setInspectingStudentId(st.studentId)}>فتح ملف الطالبة</button>
                              <button type="button" className="primary small" style={{ flex: 1, background: "#0284c7", color: "#fff", border: "none" }} onClick={() => sendEncouragementNudge(st.studentId, st.studentName)}>إرسال تشجيع</button>
                              <button type="button" className="danger small" style={{ border: "none" }} onClick={() => requestRemoveStudentFromCamp(st.membershipId, st.studentId, st.studentName)}>إزالة</button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div style={{ background: "#1e293b", border: "2px solid #10b981", padding: "22px", borderRadius: "16px", marginBottom: "24px" }}>
                      <h3 style={{ color: "#34d399", margin: 0, fontSize: "1.12rem" }}>
                        ⏱️ اعتماد ساعات المهام (حد أقصى 120 دقيقة للجلسة/المهمة الواحدة)
                      </h3>
                      <p style={{ margin: "4px 0 12px", fontSize: "0.84rem", color: "#cbd5e1" }}>
                        الساعات المعتمدة من الدكتور تُحسب بدقة في إجمالي الساعات وتحدي الـ 100 ساعة.
                      </p>

                      {(() => {
                        const relevantTasks = tasks.filter(
                          t =>
                            t.student_id &&
                            getTaskScheduleBucket(t) !== "expired" &&
                            (getTaskRecordedMinutes(t) > 0 || getTaskApprovedMinutes(t) > 0 || isTaskCompletedRow(t))
                        );
                        if (relevantTasks.length === 0) {
                          return (
                            <p style={{ color: "#94a3b8", fontSize: "0.88rem", margin: 0 }}>
                              لا توجد مهام مسجلة بوقت أو إنجاز حالياً بانتظار اعتماد الساعات.
                            </p>
                          );
                        }
                        return (
                          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                            {relevantTasks.map(t => {
                              const stName =
                                members.find(m => m.student_id === t.student_id)?.student?.full_name ||
                                leaderboard.find((l: any) => l.student_id === t.student_id)?.student_name ||
                                "طالبة";
                              const recMins = getTaskRecordedMinutes(t);
                              const appMins = getTaskApprovedMinutes(t);
                              const isApproved = appMins > 0 || approvedTaskHoursMap[t.id] !== undefined;
                              const draftMinsVal =
                                taskApprovalDraftMins[t.id] !== undefined
                                  ? taskApprovalDraftMins[t.id]
                                  : String(appMins > 0 ? appMins : recMins);
                              const draftNoteVal =
                                taskApprovalDraftNote[t.id] !== undefined
                                  ? taskApprovalDraftNote[t.id]
                                  : (approvedTaskHoursMap[t.id]?.note || "");
                              const taskSub = submissions.find((s: any) => s.task_id === t.id);
                              const proofLink = taskSub?.proof_image_url || t.proof_image_url;

                              return (
                                <div
                                  key={t.id}
                                  style={{
                                    background: "#0f172a",
                                    border: isApproved ? "1px solid #10b981" : "1px solid #334155",
                                    borderRadius: "12px",
                                    padding: "14px",
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: "10px"
                                  }}
                                >
                                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "8px" }}>
                                    <div>
                                      <b style={{ color: "#ffffff", fontSize: "0.98rem" }}>{stName}</b>
                                      <span style={{ color: "#38bdf8", fontWeight: "bold", marginRight: "8px", fontSize: "0.88rem" }}>
                                        [{t.subject || "عام"}]
                                      </span>
                                      <div style={{ color: "#e2e8f0", fontSize: "0.9rem", marginTop: "3px" }}>
                                        المهمة: <b>{t.title}</b>
                                      </div>
                                      <div style={{ color: "#94a3b8", fontSize: "0.82rem", marginTop: "3px" }}>
                                        المسجل: <b>{formatDurationHoursMins(recMins)}</b> · المعتمد:{" "}
                                        <b style={{ color: isApproved ? "#34d399" : "#fbbf24" }}>
                                          {isApproved ? formatDurationHoursMins(appMins) : "بانتظار الاعتماد"}
                                        </b>
                                        {proofLink && (
                                          <>
                                            {" · "}
                                            <a href={proofLink} target="_blank" rel="noreferrer" style={{ color: "#38bdf8", textDecoration: "underline" }}>
                                              عرض الإثبات
                                            </a>
                                          </>
                                        )}
                                      </div>
                                    </div>
                                    <span
                                      style={{
                                        background: isApproved ? "rgba(16, 185, 129, 0.18)" : "rgba(251, 191, 36, 0.16)",
                                        color: isApproved ? "#34d399" : "#fbbf24",
                                        padding: "4px 10px",
                                        borderRadius: "20px",
                                        fontSize: "0.78rem",
                                        fontWeight: "bold"
                                      }}
                                    >
                                      {isApproved ? `✅ معتمد (${formatDurationHoursMins(appMins)})` : "⏳ بانتظار الاعتماد"}
                                    </span>
                                  </div>

                                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                                    <label style={{ fontSize: "0.78rem", color: "#cbd5e1", display: "flex", alignItems: "center", gap: "6px" }}>
                                      الدقائق المعتمدة (حد أقصى 120):
                                      <input
                                        type="number"
                                        min={0}
                                        max={MAX_SINGLE_SESSION_MINUTES}
                                        value={draftMinsVal}
                                        onChange={e => setTaskApprovalDraftMins(prev => ({ ...prev, [t.id]: e.target.value }))}
                                        style={{ width: "86px", padding: "6px 8px", borderRadius: "8px", background: "#1e293b", color: "#fff", border: "1px solid #475569", fontSize: "0.84rem" }}
                                      />
                                    </label>
                                    <input
                                      type="text"
                                      value={draftNoteVal}
                                      onChange={e => setTaskApprovalDraftNote(prev => ({ ...prev, [t.id]: e.target.value }))}
                                      placeholder="ملاحظة للدكتور (اختياري)"
                                      style={{ flex: 1, minWidth: "180px", padding: "6px 10px", borderRadius: "8px", background: "#1e293b", color: "#fff", border: "1px solid #475569", fontSize: "0.84rem" }}
                                    />
                                    <button
                                      type="button"
                                      className="primary small"
                                      style={{ background: "#10b981", color: "#fff", border: "none" }}
                                      disabled={approvingTaskId === t.id}
                                      onClick={() =>
                                        void handleDoctorApproveTaskHours(
                                          t,
                                          Number(draftMinsVal),
                                          draftNoteVal
                                        )
                                      }
                                    >
                                      {approvingTaskId === t.id ? "جارٍ الاعتماد..." : isApproved ? "تحديث الساعات المعتمدة" : "اعتماد ساعات المهمة"}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>

                    {inspectingStudentId ? (
                      <div style={{ background: "#1e293b", border: "2px solid #38bdf8", padding: "22px", borderRadius: "16px", marginBottom: "20px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "15px" }}>
                          <h3 style={{ color: "#38bdf8", margin: 0 }}>
                            ملف الطالبة: {members.find(m => m.student_id === inspectingStudentId)?.student?.full_name}
                          </h3>
                          <button type="button" className="soft small" style={{ background: "#334155", color: "#fff" }} onClick={() => setInspectingStudentId(null)}>إغلاق الملف</button>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          {tasks.filter(t => t.student_id === inspectingStudentId && getTaskScheduleBucket(t) !== "expired").length === 0 ? (
                            <p style={{ color: "#94a3b8", fontSize: "0.9rem" }}>لا توجد مهام مسجلة حالياً.</p>
                          ) : (
                            tasks.filter(t => t.student_id === inspectingStudentId && getTaskScheduleBucket(t) !== "expired").map(t => (
                              <div key={t.id} style={{ background: "#0f172a", padding: "12px 16px", borderRadius: "10px", border: "1px solid #334155", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                                <div>
                                  <b style={{ color: "#fff" }}>{t.title}</b>
                                  <small style={{ display: "block", color: "#94a3b8" }}>
                                    المادة: {t.subject} · الوقت المسجل: <b>{formatDurationHoursMins(t.time_spent || 0)}</b> · الحالة: <b>{isTaskCompletedRow(t) ? "مكتملة" : "قيد التنفيذ"}</b>
                                  </small>
                                </div>
                                <span style={{ color: getTaskApprovedMinutes(t) > 0 ? "#34d399" : "#fbbf24", fontWeight: "bold", fontSize: "0.84rem" }}>
                                  {getTaskApprovedMinutes(t) > 0
                                    ? `✅ معتمد: ${formatDurationHoursMins(getTaskApprovedMinutes(t))}`
                                    : "⏳ بانتظار الاعتماد"}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    ) : null}
                  </section>
                )}

                {tab === "doctor_ai" && isDoctor && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <h2 style={{ color: "#38bdf8", marginTop: 0 }}>لوحة الـ AI للدكتور (جداول وتقارير)</h2>
                    <p style={{ color: "#94a3b8", fontSize: "0.9rem", marginBottom: "18px" }}>
                      توليد جدول أسبوعي منظم أو تقرير يومي متكامل بناءً على بيانات الطالبة الفعلية وإرساله مباشرة.
                    </p>

                    <div style={{ display: "flex", gap: "10px", marginBottom: "16px", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className={docAiAction === "daily_report" ? "primary small" : "soft small"}
                        onClick={() => setDocAiAction("daily_report")}
                      >
                        تقرير يومي
                      </button>
                      <button
                        type="button"
                        className={docAiAction === "weekly_schedule" ? "primary small" : "soft small"}
                        onClick={() => setDocAiAction("weekly_schedule")}
                      >
                        جدول أسبوعي
                      </button>
                    </div>

                    <form onSubmit={handleDoctorAiGenerate} className="form" style={{ background: "#1e293b", padding: "18px", borderRadius: "14px", border: "1px solid #334155" }}>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" }}>
                        <label style={{ color: "#cbd5e1" }}>
                          اختر الطالبة
                          <select
                            value={docTargetStudentId}
                            onChange={e => autofillStudentDayData(e.target.value)}
                            required
                            style={{ padding: "10px", borderRadius: "8px", background: "#0f172a", color: "#fff", border: "1px solid #334155", width: "100%", marginTop: "4px" }}
                          >
                            <option value="">-- اختر طالبة --</option>
                            {members.filter(m => m.status === "active").map(m => (
                              <option key={m.student_id} value={m.student_id}>{m.student?.full_name || m.student_id}</option>
                            ))}
                          </select>
                        </label>

                        <label style={{ color: "#cbd5e1" }}>
                          طلب جدول أسبوعي سابق (اختياري)
                          <select
                            value={docSelectedRequestId}
                            onChange={e => handleSelectScheduleRequest(e.target.value)}
                            style={{ padding: "10px", borderRadius: "8px", background: "#0f172a", color: "#fff", border: "1px solid #334155", width: "100%", marginTop: "4px" }}
                          >
                            <option value="">-- بدون طلب محدد --</option>
                            {scheduleRequests.map(r => (
                              <option key={r.id} value={r.id}>
                                {r.student?.full_name || "طالبة"} — {r.subjects?.slice(0, 30)}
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
                          placeholder="مثال: فيزياء، كيمياء، تاريخ، جغرافيا، فقه"
                          style={{ marginTop: "4px" }}
                        />
                      </label>

                      <label style={{ color: "#cbd5e1" }}>
                        الوقت المتاح أو المسجل
                        <input
                          value={docHours}
                          onChange={e => setDocHours(e.target.value)}
                          placeholder="مثال: 4 ساعات مسجلة اليوم"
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
                          placeholder="ملاحظات حول أداء اليوم..."
                          style={{ marginTop: "4px", background: "#0f172a", color: "#fff", border: "1px solid #334155", borderRadius: "8px", padding: "10px", width: "100%" }}
                        />
                      </label>

                      <button type="submit" className="primary" disabled={docAiLoading} style={{ marginTop: "12px", background: "#0284c7" }}>
                        {docAiLoading ? "جارٍ التوليد..." : docAiAction === "weekly_schedule" ? "توليد الجدول الأسبوعي" : "توليد التقرير اليومي"}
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
                          rows={12}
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
                          {docSendingReport ? "جارٍ الإرسال..." : "إرسال للطالبة على المنصة"}
                        </button>
                      </div>
                    )}
                  </section>
                )}

                {tab === "today_tomorrow_plan" && !isDoctor && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "16px" }}>
                      <div>
                        <h2 style={{ color: "#38bdf8", margin: 0 }}>إنجاز اليوم وخطة الغد</h2>
                        <p style={{ margin: "4px 0 0", fontSize: "0.86rem", color: "#94a3b8" }}>
                          سجّلي ما ذاكرتيه وحللتيه اليوم مع الكتب وعدد الأسئلة/الأجزاء، واكتبي خطة بكرة وأرسليها للدكتور.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="soft small"
                        style={{ background: "#1e293b", color: "#38bdf8", border: "1px solid #38bdf8" }}
                        onClick={importCompletedTasksIntoAchievement}
                      >
                        استيراد المهام المكتملة اليوم
                      </button>
                    </div>

                    <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "14px", padding: "16px", marginBottom: "16px" }}>
                      <div style={{ fontSize: "0.86rem", fontWeight: "bold", color: "#fbbf24", marginBottom: "8px" }}>
                        1. ملخص المنصة التلقائي
                      </div>
                      <div style={{ display: "flex", gap: "14px", flexWrap: "wrap", fontSize: "0.84rem", color: "#cbd5e1", marginBottom: "10px" }}>
                        <span>⏱️ ساعات التركيز اليوم: <b>{formatDurationHoursMins(currentStudentFocusMinsToday)}</b></span>
                        <span>✅ المهام المكتملة: <b>{myCompletedTasksCount}</b></span>
                        <span>⭐ إجمالي النقاط: <b>{totalPoints}</b></span>
                      </div>
                      <label style={{ fontSize: "0.82rem", color: "#94a3b8", display: "block" }}>
                        ملاحظات إضافية (اختياري)
                        <input
                          value={platformSyncNotes}
                          onChange={e => setPlatformSyncNotes(e.target.value)}
                          placeholder="مثال: استكمال حل تدريبات الباب الأول غداً..."
                          style={{ marginTop: "4px", width: "100%", background: "#0f172a", color: "#fff", border: "1px solid #475569", borderRadius: "8px", padding: "8px 10px" }}
                        />
                      </label>
                    </div>

                    <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "14px", padding: "16px", marginBottom: "16px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                        <span style={{ fontSize: "0.9rem", fontWeight: "bold", color: "#34d399" }}>
                          2. إنجاز اليوم
                        </span>
                        <button type="button" className="primary small" style={{ background: "#10b981", color: "#fff" }} onClick={addAchievementRow}>
                          + إضافة مادة منجزة
                        </button>
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                        {todayAchievementRows.map(row => (
                          <div
                            key={row.id}
                            style={{
                              display: "grid",
                              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                              gap: "8px",
                              background: "#0f172a",
                              padding: "10px",
                              borderRadius: "10px",
                              border: "1px solid #334155",
                              alignItems: "center"
                            }}
                          >
                            <select
                              value={row.subject}
                              onChange={e => updateAchievementRow(row.id, "subject", e.target.value)}
                              style={{ padding: "8px", borderRadius: "8px", background: "#1e293b", color: "#fff", border: "1px solid #475569", fontSize: "0.84rem" }}
                            >
                              {AVAILABLE_SUBJECTS.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                            </select>

                            <select
                              value={row.activityType}
                              onChange={e => updateAchievementRow(row.id, "activityType", e.target.value)}
                              style={{ padding: "8px", borderRadius: "8px", background: "#1e293b", color: "#fff", border: "1px solid #475569", fontSize: "0.84rem" }}
                            >
                              {ACTIVITY_TYPES.map(act => <option key={act} value={act}>{act}</option>)}
                            </select>

                            <input
                              value={row.sourceBook}
                              onChange={e => updateAchievementRow(row.id, "sourceBook", e.target.value)}
                              placeholder="الكتاب أو المصدر"
                              style={{ padding: "8px", borderRadius: "8px", background: "#1e293b", color: "#fff", border: "1px solid #475569", fontSize: "0.84rem" }}
                            />

                            <input
                              value={row.completedCount}
                              onChange={e => updateAchievementRow(row.id, "completedCount", e.target.value)}
                              placeholder="عدد الأسئلة أو الأجزاء"
                              style={{ padding: "8px", borderRadius: "8px", background: "#1e293b", color: "#fff", border: "1px solid #475569", fontSize: "0.84rem" }}
                            />

                            {todayAchievementRows.length > 1 && (
                              <button type="button" className="danger small" onClick={() => removeAchievementRow(row.id)}>
                                حذف
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "14px", padding: "16px", marginBottom: "16px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                        <span style={{ fontSize: "0.9rem", fontWeight: "bold", color: "#38bdf8" }}>
                          3. خطة الغد
                        </span>
                        <button type="button" className="primary small" style={{ background: "#0284c7", color: "#fff" }} onClick={addTomorrowPlanRow}>
                          + إضافة مهمة لخطة الغد
                        </button>
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                        {tomorrowPlanRows.map(row => (
                          <div
                            key={row.id}
                            style={{
                              display: "grid",
                              gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                              gap: "8px",
                              background: "#0f172a",
                              padding: "10px",
                              borderRadius: "10px",
                              border: "1px solid #334155",
                              alignItems: "center"
                            }}
                          >
                            <select
                              value={row.subject}
                              onChange={e => updateTomorrowPlanRow(row.id, "subject", e.target.value)}
                              style={{ padding: "8px", borderRadius: "8px", background: "#1e293b", color: "#fff", border: "1px solid #475569", fontSize: "0.84rem" }}
                            >
                              {AVAILABLE_SUBJECTS.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                            </select>

                            <input
                              value={row.sourceBook}
                              onChange={e => updateTomorrowPlanRow(row.id, "sourceBook", e.target.value)}
                              placeholder="الكتاب أو المصدر (اختياري)"
                              style={{ padding: "8px", borderRadius: "8px", background: "#1e293b", color: "#fff", border: "1px solid #475569", fontSize: "0.84rem" }}
                            />

                            <input
                              value={row.planDetails}
                              onChange={e => updateTomorrowPlanRow(row.id, "planDetails", e.target.value)}
                              placeholder="المطلوب تنفيذه غداً"
                              style={{ padding: "8px", borderRadius: "8px", background: "#1e293b", color: "#fff", border: "1px solid #475569", fontSize: "0.84rem" }}
                            />

                            {tomorrowPlanRows.length > 1 && (
                              <button type="button" className="danger small" onClick={() => removeTomorrowPlanRow(row.id)}>
                                حذف
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div style={{ background: "#1e293b", border: "1px solid #38bdf8", borderRadius: "14px", padding: "16px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "10px" }}>
                        <b style={{ color: "#f8fafc", fontSize: "0.92rem" }}>معاينة التقرير قبل الإرسال:</b>
                        <button
                          type="button"
                          className="primary small"
                          disabled={sendingDailyPayload}
                          style={{ background: "#10b981", color: "#ffffff", fontWeight: "bold", padding: "9px 16px" }}
                          onClick={sendStructuredDailyReportToDoctor}
                        >
                          {sendingDailyPayload ? "جارٍ الإرسال..." : "📤 إرسال التقرير للدكتور"}
                        </button>
                      </div>
                      <pre
                        style={{
                          margin: 0,
                          whiteSpace: "pre-wrap",
                          lineHeight: "1.75",
                          fontSize: "0.84rem",
                          color: "#e2e8f0",
                          background: "#0f172a",
                          padding: "12px",
                          borderRadius: "8px",
                          fontFamily: "inherit"
                        }}
                      >
                        {aiCopyPayloadText}
                      </pre>
                    </div>
                  </section>
                )}

                {tab === "doctor_inbox" && isDoctor && (
                  <section className="card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "8px" }}>
                      <h2 style={{ margin: 0 }}>صندوق رسائل وتقارير الطلاب</h2>
                      {archivedNoteIds.length > 0 && (
                        <button
                          type="button"
                          className="soft small"
                          onClick={() => setShowArchivedNotes(prev => !prev)}
                        >
                          {showArchivedNotes ? "إخفاء المؤرشفة" : `عرض المؤرشفة (${archivedNoteIds.length})`}
                        </button>
                      )}
                    </div>
                    {(() => {
                      const visibleNotes = studentNotes.filter(n =>
                        showArchivedNotes ? true : !archivedNoteIds.includes(n.id)
                      );
                      if (visibleNotes.length === 0) {
                        return <Empty>لا توجد رسائل أو تقارير جديدة بانتظار المراجعة حالياً.</Empty>;
                      }
                      return (
                        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                          {visibleNotes.map(note => {
                            const isArchived = archivedNoteIds.includes(note.id);
                            return (
                              <div key={note.id} style={{ background: isArchived ? "#f1f5f9" : "#f8fafc", border: "1px solid #e2e8f0", padding: "16px", borderRadius: "12px", opacity: isArchived ? 0.78 : 1 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                                  <b style={{ color: "#101b36", fontSize: "1.02rem" }}>{note.note_title}</b>
                                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                                    <span style={{ color: "#059669", fontWeight: "bold", fontSize: "0.9rem" }}>{note.student?.full_name || "طالبة"}</span>
                                    <button
                                      type="button"
                                      className="primary small"
                                      style={{
                                        background: copiedInboxNoteId === note.id ? "#10b981" : "#0284c7",
                                        color: "#ffffff",
                                        fontWeight: "bold"
                                      }}
                                      onClick={() => handleCopyInboxNoteForAi(note.id, note.note_title || "", note.note_body || "")}
                                    >
                                      {copiedInboxNoteId === note.id ? "✅ تم النسخ للـ AI!" : "📋 نسخ للـ AI"}
                                    </button>
                                    <button
                                      type="button"
                                      className="soft small"
                                      style={{ background: isArchived ? "#e2e8f0" : "#dcfce7", color: isArchived ? "#334155" : "#166534", fontWeight: "bold" }}
                                      onClick={() => toggleArchiveDoctorNote(note.id)}
                                    >
                                      {isArchived ? "↩️ استعادة للقائمة" : "✅ تمت المراجعة / إخفاء"}
                                    </button>
                                  </div>
                                </div>
                                <pre style={{ margin: "5px 0 12px", fontSize: "0.92rem", color: "#1e293b", whiteSpace: "pre-wrap", lineHeight: "1.75", background: "#ffffff", padding: "12px", borderRadius: "8px", border: "1px solid #e2e8f0", fontFamily: "inherit" }}>
                                  {note.note_body}
                                </pre>

                                {replyingToStudentId === note.id ? (
                                  <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "10px", background: "#fff", padding: "12px", borderRadius: "8px", border: "1px solid #cbd5e1" }}>
                                    <label style={{ fontSize: "0.85rem", fontWeight: "bold" }}>اكتب ردك للطالبة (سيصلها في الإشعارات):</label>
                                    <textarea value={replyText} onChange={e => setReplyText(e.target.value)} placeholder="اكتب الرد هنا..." style={{ padding: "8px", borderRadius: "6px", border: "1px solid #cbd5e1" }} />
                                    <div style={{ display: "flex", gap: "8px" }}>
                                      <button
                                        type="button"
                                        className="primary small"
                                        onClick={async () => {
                                          await sendReplyToStudent(note.student_id, note.student?.full_name || "الطالبة");
                                          if (!archivedNoteIds.includes(note.id)) {
                                            toggleArchiveDoctorNote(note.id);
                                          }
                                        }}
                                      >
                                        إرسال الرد وإنهاء
                                      </button>
                                      <button type="button" className="soft small" onClick={() => setReplyingToStudentId(null)}>إلغاء</button>
                                    </div>
                                  </div>
                                ) : (
                                  <button type="button" className="soft small" onClick={() => { setReplyingToStudentId(note.id); setReplyText(""); }}>
                                    الرد على هذه الرسالة
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </section>
                )}

                {tab === "backlog_plan" && !isDoctor && (
                  <section className="card">
                    <h2>خطة إنقاذ التراكمات</h2>
                    <p className="muted" style={{ marginBottom: "15px" }}>قسّمي دروسك أو محاضراتك المتراكمة على عدد الأيام المتاحة بشكل واقعي ومنظم.</p>
                    <form className="form" onSubmit={calculateBacklog} style={{ background: "#faf9f5", padding: "16px", borderRadius: "12px", marginBottom: "18px" }}>
                      <label>المادة<input value={backlogSubject} onChange={e => setBacklogSubject(e.target.value)} required placeholder="مثال: الفيزياء / التاريخ / الجغرافيا" /></label>
                      <label>عدد الدروس أو المحاضرات المتراكمة<input type="number" min="1" value={backlogLessons} onChange={e => setBacklogLessons(e.target.value)} required placeholder="مثال: 10" /></label>
                      <label>عدد الأيام المتاحة<input type="number" min="1" value={backlogDays} onChange={e => setBacklogDays(e.target.value)} required placeholder="مثال: 5" /></label>
                      <button type="submit" className="primary" style={{ marginTop: "8px" }}>حساب خطة الإنقاذ</button>
                    </form>

                    {backlogPlan && (
                      <div style={{ background: "#ecfdf5", border: "1px solid #10b981", padding: "18px", borderRadius: "14px" }}>
                        <h3 style={{ color: "#065f46", margin: "0 0 8px 0" }}>خطة إنقاذ {backlogPlan.subject}:</h3>
                        <p style={{ margin: 0, fontSize: "0.95rem", color: "#047857", lineHeight: "1.8" }}>
                          لإنهاء <b>{backlogPlan.lessons} دروس</b> خلال <b>{backlogPlan.days} أيام</b>، يلزمك إنجاز <b>{backlogPlan.daily} {backlogPlan.daily === 1 ? "درس واحد" : "دروس"} يومياً</b>.
                        </p>
                      </div>
                    )}
                  </section>
                )}

                {tab === "tasks" && !isDoctor && (
                  <section className="card">
                    <h2>جدول المهام ومؤقت المذاكرة</h2>
                    <form className="form inlineForm" onSubmit={createMyTask} style={{ marginBottom: "18px", background: "#faf9f5", padding: "15px", borderRadius: "12px" }}>
                      <h3>إضافة مهمة جديدة</h3>
                      <label>عنوان المهمة<input value={myTaskTitle} onChange={e => setMyTaskTitle(e.target.value)} required placeholder="مثال: حفظ ورد القرآن / مذاكرة فصل فيزياء" /></label>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px" }}>
                        <label>المادة
                          <select value={myTaskSubject} onChange={e => setMyTaskSubject(e.target.value)} style={{ padding: "8px", borderRadius: "6px", border: "1px solid #cbd5e1", width: "100%", marginTop: "4px" }}>
                            {AVAILABLE_SUBJECTS.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                          </select>
                        </label>
                        <label>موعد المهمة
                          <select value={myTaskSchedule} onChange={e => setMyTaskSchedule(e.target.value as "today" | "tomorrow")} style={{ padding: "8px", borderRadius: "6px", border: "1px solid #cbd5e1", width: "100%", marginTop: "4px" }}>
                            <option value="today">مهام اليوم</option>
                            <option value="tomorrow">مهام غداً</option>
                          </select>
                        </label>
                      </div>
                      <button type="submit" className="primary" style={{ marginTop: "10px" }}>إضافة المهمة</button>
                    </form>

                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
                      {[
                        ["today", "مهام اليوم"],
                        ["tomorrow", "مهام غداً"],
                        ["completed", "المكتمل"]
                      ].map(([key, lbl]) => {
                        const mineAll = tasks.filter(t => t.student_id === session.user.id || !t.student_id);
                        const cnt = mineAll.filter(t => getTaskScheduleBucket(t) === key).length;
                        return (
                          <button
                            key={key}
                            type="button"
                            className={taskFilterTab === key ? "primary small" : "soft small"}
                            onClick={() => setTaskFilterTab(key as "today" | "tomorrow" | "completed")}
                          >
                            {lbl} ({cnt})
                          </button>
                        );
                      })}
                    </div>

                    {tasks.filter(t => (t.student_id === session.user.id || !t.student_id) && getTaskScheduleBucket(t) === taskFilterTab).length === 0 ? (
                      <Empty>لا توجد مهام في هذا القسم حالياً.</Empty>
                    ) : (
                      tasks.filter(t => (t.student_id === session.user.id || !t.student_id) && getTaskScheduleBucket(t) === taskFilterTab).map(t => {
                        const sub = mySub(t.id);
                        const isRunning = activeTimerTaskId === t.id;
                        const isEditing = editingTaskId === t.id;
                        const savedSecForTask = taskSecondsById[t.id] ?? ((Number(t.time_spent) || 0) * 60);
                        const displaySecForTask = isRunning ? taskSeconds : savedSecForTask;
                        const displayMinsForTask = isRunning
                          ? Math.floor(taskSeconds / 60)
                          : (taskSecondsById[t.id] !== undefined ? Math.floor(taskSecondsById[t.id] / 60) : (Number(t.time_spent) || 0));
                        const canModify = !isRunning && !sub && displaySecForTask === 0;

                        return (
                          <div className="task" key={t.id} style={{ background: isRunning ? "#f0fdf4" : "transparent", padding: "12px", borderRadius: "8px" }}>
                            {isEditing ? (
                              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                                <label style={{ fontSize: "0.85rem", fontWeight: "bold" }}>
                                  عنوان المهمة
                                  <input
                                    value={editTaskTitle}
                                    onChange={e => setEditTaskTitle(e.target.value)}
                                    style={{ marginTop: "4px", width: "100%" }}
                                  />
                                </label>
                                <label style={{ fontSize: "0.85rem", fontWeight: "bold" }}>
                                  المادة
                                  <select
                                    value={editTaskSubject}
                                    onChange={e => setEditTaskSubject(e.target.value)}
                                    style={{ padding: "8px", borderRadius: "6px", border: "1px solid #cbd5e1", width: "100%", marginTop: "4px" }}
                                  >
                                    {AVAILABLE_SUBJECTS.map(subOpt => <option key={subOpt} value={subOpt}>{subOpt}</option>)}
                                  </select>
                                </label>
                                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                                  <button type="button" className="primary small" onClick={() => saveTaskEdit(t.id)}>حفظ التعديل</button>
                                  <button type="button" className="soft small" onClick={cancelEditingTask}>إلغاء</button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="taskTop">
                                  <div>
                                    <b>{t.title}</b>
                                    <small>
                                      {t.subject || "عام"} · المسجل: <b>{formatDurationHoursMins(displayMinsForTask)}</b> ({formatClockFromSeconds(displaySecForTask)})
                                      {" · "}
                                      {getTaskApprovedMinutes(t) > 0 ? (
                                        <span style={{ color: "#059669", fontWeight: "bold" }}>
                                          معتمد: {formatDurationHoursMins(getTaskApprovedMinutes(t))}
                                        </span>
                                      ) : (
                                        <span style={{ color: "#d97706", fontWeight: "bold" }}>
                                          بانتظار اعتماد الدكتور
                                        </span>
                                      )}
                                    </small>
                                  </div>
                                  <span className="points">نقاط يحددها الدكتور</span>
                                </div>
                                <div style={{ display: "flex", gap: "10px", alignItems: "center", marginTop: "10px", flexWrap: "wrap" }}>
                                  {isRunning ? (
                                    <button type="button" className="danger small" onClick={() => toggleTaskTimer(t.id, t.time_spent)}>
                                      إيقاف وحفظ الوقت ({formatClockFromSeconds(taskSeconds)})
                                    </button>
                                  ) : (
                                    <button type="button" className="soft small" onClick={() => toggleTaskTimer(t.id, t.time_spent)}>
                                      تشغيل المؤقت للمهمة
                                    </button>
                                  )}
                                  {canModify && (
                                    <>
                                      <button type="button" className="soft small" onClick={() => startEditingTask(t)}>
                                        تعديل
                                      </button>
                                      <button type="button" className="danger small" onClick={() => requestDeleteMyTask(t.id, t.title)}>
                                        حذف
                                      </button>
                                    </>
                                  )}
                                  {sub && <span className={"status " + sub.status}>{sub.status === "approved" ? "معتمدة" : "قيد المراجعة"}</span>}
                                </div>
                              </>
                            )}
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
                      بعد إتمام المهمة، ارفعي صورة للي ذاكرتيه أو حليته كإثبات إنجاز لإرسالها للدكتور.
                    </p>
                    {tasks.filter(t => (t.student_id === session.user.id || !t.student_id) && getTaskScheduleBucket(t) !== "expired").map(t => {
                      const sub = mySub(t.id);
                      const proofUrl = sub?.proof_image_url || t.proof_image_url;
                      return (
                        <div className="task" key={t.id}>
                          <div className="taskTop">
                            <div><b>{t.title}</b><small>{t.subject}</small></div>
                            <span className="points">نقاط يحددها الدكتور</span>
                          </div>
                          {proofUrl && (
                            <div style={{ marginTop: "10px" }}>
                              <a href={proofUrl} target="_blank" rel="noreferrer" style={{ fontSize: "0.85rem", color: "#0284c7", fontWeight: "bold" }}>
                                عرض صورة الإثبات المرفوعة
                              </a>
                            </div>
                          )}
                          <div style={{ marginTop: "10px" }}>
                            {sub ? (
                              <span className={"status " + sub.status}>{sub.status === "approved" ? "معتمدة" : "قيد المراجعة"}</span>
                            ) : (
                              <button type="button" className="primary small" onClick={() => openProofModal(t)}>إرفاق إثبات وإرسال للدكتور</button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </section>
                )}

                {tab === "analytics_dashboard" && !isDoctor && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "26px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "22px" }}>
                      <span style={{ fontSize: "2rem" }}>📈</span>
                      <div>
                        <h2 style={{ color: "#38bdf8", margin: 0, fontSize: "1.4rem" }}>تقرير الأداء والرسوم البيانية</h2>
                        <p style={{ margin: "4px 0 0", fontSize: "0.9rem", color: "#94a3b8" }}>متابعة النقاط التراكمية وسجل ساعات المذاكرة خلال آخر 7 أيام</p>
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "16px", marginBottom: "24px" }}>
                      <div style={{ background: "#1e293b", border: "1px solid #334155", padding: "20px", borderRadius: "16px", textAlign: "center" }}>
                        <div style={{ fontSize: "0.85rem", color: "#94a3b8" }}>إجمالي النقاط التراكمية</div>
                        <div style={{ fontSize: "2.4rem", fontWeight: "900", color: "#38bdf8", margin: "8px 0" }}>{totalPoints}</div>
                        <div style={{ fontSize: "0.82rem", color: "#34d399", fontWeight: "bold" }}>{levelInfo.title}</div>
                      </div>
                      <div style={{ background: "#1e293b", border: "1px solid #334155", padding: "20px", borderRadius: "16px", textAlign: "center" }}>
                        <div style={{ fontSize: "0.85rem", color: "#94a3b8" }}>المهام المعتمدة</div>
                        <div style={{ fontSize: "2.4rem", fontWeight: "900", color: "#34d399", margin: "8px 0" }}>{submissions.filter(s => s.status === "approved").length}</div>
                        <div style={{ fontSize: "0.82rem", color: "#94a3b8" }}>إنجاز متواصل</div>
                      </div>
                      <div style={{ background: "#1e293b", border: "1px solid #334155", padding: "20px", borderRadius: "16px", textAlign: "center" }}>
                        <div style={{ fontSize: "0.85rem", color: "#94a3b8" }}>نقاط العبادات التراكمية</div>
                        <div style={{ fontSize: "2.4rem", fontWeight: "900", color: "#fbbf24", margin: "8px 0" }}>+{ibadahBonus}</div>
                        <div style={{ fontSize: "0.82rem", color: "#94a3b8" }}>صلوات وأذكار وورد</div>
                      </div>
                    </div>

                    <div className="analytics-chart-card">
                      <div className="analytics-chart-heading">
                        <div><span className="analytics-kicker">آخر 7 أيام</span><h3>سجل وقت المذاكرة اليومي</h3><p>الوقت المسجل من جلسات المذاكرة على المنصة.</p></div>
                        <span className="analytics-chart-total">{weeklyStudyChart.reduce((sum, day) => sum + day.hours, 0).toFixed(1)} <small>ساعة</small></span>
                      </div>
                      <div className="weekly-bars" role="img" aria-label="رسم بياني لساعات المذاكرة خلال آخر سبعة أيام">
                        {weeklyStudyChart.map(day => {
                          const max = Math.max(1, ...weeklyStudyChart.map(item => item.hours));
                          const height = day.hours > 0 ? Math.max(8, (day.hours / max) * 100) : 3;
                          return <div className="weekly-bar-column" key={day.key}><b>{day.hours.toFixed(1)}</b><div className="weekly-bar-track"><i style={{ height: `${height}%` }} /></div><small>{day.label}</small></div>;
                        })}
                      </div>
                    </div>
                  </section>
                )}

                {tab === "live_room" && (
                  <>
                    <section className="card" style={{ border: "2px solid #10b981", marginBottom: "16px" }}>
                      <h2>من يذاكرون الآن في هذه اللحظة</h2>
                      {currentlyStudying.length === 0 ? (
                        <Empty>لا توجد جلسات مذاكرة نشطة حالياً.</Empty>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          {currentlyStudying.map((st, i) => (
                            <div key={st.id || i} style={{ background: "#f0fdf4", border: "1px solid #10b981", padding: "12px 16px", borderRadius: "10px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                              <div>
                                <b style={{ color: "#065f46" }}>{st.name} (تذاكر الآن)</b>
                                <div style={{ fontSize: "0.85rem", color: "#334155", marginTop: "3px" }}>
                                  إجمالي اليوم: <b>{formatDurationHoursMins(st.totalDayMins)}</b> · الجلسة الحالية: {formatDurationHoursMins(st.currentSessionMins)}
                                </div>
                              </div>
                              <span style={{ background: "#10b981", color: "#fff", padding: "4px 12px", borderRadius: "20px", fontSize: "0.8rem", fontWeight: "bold" }}>
                                {formatDurationHoursMins(st.totalDayMins)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <section className="card" style={{ marginBottom: "16px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                        <h2 style={{ margin: 0 }}>سجل ساعات اليوم والترتيب</h2>
                        <span style={{ background: "#eff6ff", color: "#1d4ed8", padding: "4px 12px", borderRadius: "20px", fontSize: "0.82rem", fontWeight: "bold" }}>
                          التاريخ: {currentStudyDayKey}
                        </span>
                      </div>
                      {todayStats.length === 0 ? (
                        <Empty>لا توجد جلسات مذاكرة مسجلة اليوم بعد.</Empty>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          {todayStats.map(([uid, info], idx) => {
                            const isMe = uid === session?.user?.id;
                            return (
                              <div
                                className="listrow"
                                key={uid}
                                style={{
                                  alignItems: "center",
                                  background: isMe ? "#f0f9ff" : "transparent",
                                  borderRadius: "10px",
                                  padding: "10px 14px",
                                  border: isMe ? "1px solid #38bdf8" : "1px solid #e2e8f0"
                                }}
                              >
                                <div>
                                  <b>
                                    {idx === 0 ? "🥇 الأولى: " : `${idx + 1}. `}
                                    {info.name}
                                    {isMe ? " (أنتِ)" : ""}
                                  </b>
                                </div>
                                <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                                  <span className="points">معتمد: {formatDurationHoursMins(info.totalMins)}</span>
                                  {isDoctor && (() => {
                                    const unapprovedSess = liveSessions.find(
                                      (ls: any) =>
                                        ls.student_id === uid &&
                                        (ls.study_day || (ls.started_at ? getStudyDayKey(ls.started_at) : "")) === currentStudyDayKey &&
                                        (Number(ls.focus_minutes) || 0) > 0 &&
                                        getSessionApprovedMinutes(ls) === 0
                                    );
                                    if (!unapprovedSess) return null;
                                    const cappedRaw = Math.min(MAX_SINGLE_SESSION_MINUTES, Number(unapprovedSess.focus_minutes) || 0);
                                    return (
                                      <button
                                        type="button"
                                        className="primary small"
                                        style={{ background: "#10b981", color: "#fff" }}
                                        disabled={approvingSessionId === unapprovedSess.id}
                                        onClick={() => void handleDoctorApproveSession(unapprovedSess, cappedRaw)}
                                      >
                                        {approvingSessionId === unapprovedSess.id ? "جارٍ الاعتماد..." : `اعتماد (${formatDurationHoursMins(cappedRaw)})`}
                                      </button>
                                    );
                                  })()}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  </>
                )}

                {tab === "discussions" && (
                  <section className="card">
                    <h2>منتدى المناقشات</h2>
                    <form className="form" onSubmit={addDiscussion} style={{ marginBottom: "20px", background: "#faf9f5", padding: "15px", borderRadius: "12px" }}>
                      <h3>طرح موضوع أو سؤال جديد</h3>
                      <label>العنوان<input value={newDiscTitle} onChange={e => setNewDiscTitle(e.target.value)} required placeholder="مثال: سؤال في مسألة فيزياء أو قاعدة تاريخ" /></label>
                      <label>التفاصيل<textarea value={newDiscBody} onChange={e => setNewDiscBody(e.target.value)} placeholder="اكتبي تفاصيل سؤالك أو موضوعك..." /></label>
                      <button type="submit" className="primary small" style={{ marginTop: "5px" }}>نشر في المنتدى</button>
                    </form>

                    {discussions.length === 0 ? (
                      <Empty>لا توجد مناقشات منشورة حالياً.</Empty>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                        {discussions.map(d => (
                          <div key={d.id} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", padding: "14px", borderRadius: "12px" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "5px" }}>
                              <b style={{ color: "#101b36" }}>{d.title}</b>
                              <small style={{ color: "#64748b" }}>{d.student?.full_name || "مشارِكة"}</small>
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
                    <h2>تقارير الأداء</h2>
                    {studentReports.length === 0 ? (
                      <Empty>لا توجد تقارير مسجلة بعد.</Empty>
                    ) : (
                      studentReports.map((r, i) => (
                        <div key={i} className="task">
                          <b>{r.title || r.report_title || "تقرير أداء"}</b>
                          <p style={{ whiteSpace: "pre-wrap", lineHeight: "1.8" }}>{r.summary || r.report_body || ""}</p>
                        </div>
                      ))
                    )}
                  </section>
                )}

                {tab === "competitions" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
                    <section className="card" style={{ border: "2px solid #f59e0b", background: "#fffbeb" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                        <h2 style={{ margin: 0, color: "#92400e" }}>🏅 تكريم اليوم</h2>
                        <span style={{ background: "#fef3c7", color: "#92400e", padding: "4px 12px", borderRadius: "20px", fontSize: "0.82rem", fontWeight: "bold" }}>
                          {currentStudyDayKey}
                        </span>
                      </div>

                      {pinnedDayHonoreeId && (
                        <div style={{ background: "#fef3c7", border: "1px solid #d97706", borderRadius: "12px", padding: "12px 16px", marginBottom: "14px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                          <div>
                            <b style={{ color: "#78350f" }}>🎖️ وسام تكريم اليوم المثبت من الدكتور: {pinnedHonoreeName}</b>
                          </div>
                          {isDoctor && (
                            <button
                              type="button"
                              className="soft small"
                              onClick={() => {
                                setPinnedDayHonoreeId("");
                                try { localStorage.removeItem("qemma_pinned_day_honoree"); } catch (_e) {}
                              }}
                            >
                              إلغاء التثبيت
                            </button>
                          )}
                        </div>
                      )}

                      {isDoctor && (
                        <div style={{ background: "#ffffff", border: "1px solid #fde68a", borderRadius: "12px", padding: "14px", marginBottom: "14px" }}>
                          <b style={{ display: "block", color: "#92400e", marginBottom: "8px", fontSize: "0.92rem" }}>
                            تثبيت وسام تكريم اليوم لطالبة:
                          </b>
                          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
                            <select
                              value={pinnedDayHonoreeId}
                              onChange={e => setPinnedDayHonoreeId(e.target.value)}
                              style={{ padding: "8px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", minWidth: "220px", background: "#fff" }}
                            >
                              <option value="">-- اختر الطالبة المكرّمة اليوم --</option>
                              {members.filter(m => m.status === "active").map(m => (
                                <option key={m.student_id} value={m.student_id}>
                                  {m.student?.full_name || m.student_id}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="primary small"
                              disabled={!pinnedDayHonoreeId || honoringStudentId === pinnedDayHonoreeId}
                              onClick={() => pinDailyMedal(pinnedDayHonoreeId)}
                            >
                              {honoringStudentId ? "جارٍ التثبيت..." : "تثبيت وسام اليوم"}
                            </button>
                          </div>
                        </div>
                      )}

                      {dailyHonorStats.length === 0 ? (
                        <Empty>لم تُسجّل ساعات مذاكرة اليوم بعد.</Empty>
                      ) : (
                        dailyHonorStats.map(([uid, info], idx) => {
                          const isPinned = pinnedDayHonoreeId === uid;
                          return (
                            <div
                              className="listrow"
                              key={uid}
                              style={{
                                background: isPinned ? "#fde68a" : idx === 0 ? "#fef3c7" : "#ffffff",
                                borderRadius: "10px",
                                padding: "10px 14px",
                                marginBottom: "8px",
                                alignItems: "center",
                                gap: "10px",
                                flexWrap: "wrap"
                              }}
                            >
                              <div>
                                <b>
                                  {isPinned ? "🎖️ وسام الدكتور المثبت: " : idx === 0 ? "🥇 الأولى اليوم: " : `${idx + 1}. `}
                                  {info.name}
                                </b>
                              </div>
                              <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                                <span className="points">{formatDurationHoursMins(info.totalMins)}</span>
                                {isDoctor && (
                                  <button
                                    type="button"
                                    className="primary small"
                                    disabled={honoringStudentId === uid}
                                    onClick={() => pinDailyMedal(uid)}
                                  >
                                    {honoringStudentId === uid ? "جارٍ..." : "تثبيت وسام اليوم"}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </section>

                    <div className="grid2">
                      <section className="card" style={{ borderRight: "4px solid #3b82f6" }}>
                        <h2>🏆 إنجاز الأسبوع</h2>
                        <p className="muted" style={{ marginBottom: "12px", fontSize: "0.85rem" }}>إجمالي الساعات المعتمدة خلال آخر 7 أيام.</p>
                        {weeklyHonorStats.length === 0 ? (
                          <Empty>لا توجد إنجازات أسبوعية مسجلة بعد.</Empty>
                        ) : (
                          weeklyHonorStats.map(([uid, info], idx) => (
                            <div className="listrow" key={uid}>
                              <div><b>{idx === 0 ? "🏆 الأولى أسبوعياً: " : `${idx + 1}. `} {info.name}</b></div>
                              <span className="points">{formatDurationHoursMins(info.totalMins)}</span>
                            </div>
                          ))
                        )}
                      </section>

                      <section className="card" style={{ borderRight: "4px solid #10b981" }}>
                        <h2>🗓️ إنجاز الشهر</h2>
                        <p className="muted" style={{ marginBottom: "12px", fontSize: "0.85rem" }}>إجمالي الساعات المعتمدة خلال الشهر الحالي.</p>
                        {monthlyHonorStats.length === 0 ? (
                          <Empty>لا توجد إنجازات شهرية مسجلة بعد.</Empty>
                        ) : (
                          monthlyHonorStats.map(([uid, info], idx) => (
                            <div className="listrow" key={uid}>
                              <div><b>{idx === 0 ? "👑 الأولى شهرياً: " : `${idx + 1}. `} {info.name}</b></div>
                              <span className="points">{formatDurationHoursMins(info.totalMins)}</span>
                            </div>
                          ))
                        )}
                      </section>
                    </div>

                    <section className="card">
                      <h2>🌟 لوحة الشرف العامة (النقاط التراكمية)</h2>
                      {leaderboard.length === 0 ? (
                        <Empty>لا توجد نقاط مسجلة بعد.</Empty>
                      ) : (
                        leaderboard.map((l, idx) => {
                          const displayName =
                            l.student_name ||
                            l.full_name ||
                            l.name ||
                            members.find(m => m.student_id === l.student_id)?.student?.full_name ||
                            "طالبة";
                          const rankLabel =
                            idx === 0
                              ? "🥇 الأولى: "
                              : idx === 1
                              ? "🥈 الثانية: "
                              : idx === 2
                              ? "🥉 الثالثة: "
                              : `${idx + 1}. `;
                          return (
                            <div className="listrow" key={l.student_id || idx}>
                              <div><b>{rankLabel}{displayName}</b></div>
                              <span className="points">{(Number(l.total_points) || 0) > 0 ? Number(l.total_points) : (bonusPointsByStudent[l.student_id] ?? 0)} نقطة</span>
                            </div>
                          );
                        })
                      )}
                    </section>
                  </div>
                )}

                {tab === "notifications" && !isDoctor && (
                  <section className="card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "14px" }}>
                      <h2 style={{ margin: 0 }}>الإشعارات</h2>
                      {notifications.length > 0 && (
                        <button type="button" className="soft small" onClick={markAllNotificationsRead}>
                          تحديد الكل كمقروء
                        </button>
                      )}
                    </div>
                    {notifications.length === 0 ? <Empty>لا توجد إشعارات جديدة.</Empty> : notifications.map(n => (
                      <div
                        key={n.id}
                        className="task"
                        style={{ opacity: n.is_read ? 0.72 : 1, borderRight: n.is_read ? "3px solid #cbd5e1" : "3px solid #0284c7" }}
                      >
                        <b>{n.title || "تنبيه"} {n.is_read ? <small style={{ color: "#64748b" }}>(مقروء)</small> : null}</b>
                        <p>{n.body}</p>
                      </div>
                    ))}
                  </section>
                )}

                {tab === "profile" && !isDoctor && (
                  <section className="card">
                    <h2>ملفي الشخصي</h2>
                    <p><b>الاسم:</b> {profile.full_name}</p>
                    <p><b>المستوى الحالي:</b> {levelInfo.title}</p>
                    <p><b>إجمالي النقاط التراكمية:</b> {totalPoints} نقطة</p>
                  </section>
                )}

                {tab === "ibadah" && !isDoctor && (
                  <section className="card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "12px" }}>
                      <h2 style={{ margin: 0 }}>جدول العبادات والنقاط التراكمية (+10 نقاط لكل عبادة)</h2>
                      <button type="button" className="soft small" onClick={refreshTodayTasksAndIbadah}>
                        🔄 تحديث عبادات اليوم
                      </button>
                    </div>

                    <div style={{ background: "#0f172a", border: "1px solid #f59e0b", borderRadius: "12px", padding: "12px 16px", marginBottom: "16px", color: "#f8fafc", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                      <span>إجمالي نقاط العبادات المحفوظة والتراكمية: <b style={{ color: "#fbbf24" }}>+{ibadahBonus} نقطة</b></span>
                      <span style={{ fontSize: "0.82rem", color: "#94a3b8" }}>تُحفظ تلقائياً دون تصفير رصيدك التراكمي</span>
                    </div>

                    <div style={{ background: "#0f172a", border: "1px solid #10b981", borderRadius: "14px", padding: "16px", marginBottom: "18px", color: "#f8fafc" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                        <h3 style={{ margin: 0, color: "#34d399" }}>📖 ورد القرآن اليومي</h3>
                        <span style={{ background: "rgba(16, 185, 129, 0.15)", color: "#34d399", padding: "4px 12px", borderRadius: "20px", fontSize: "0.8rem", fontWeight: "bold" }}>
                          الخطوة: {quranTracker.stepIndex + 1}
                        </span>
                      </div>

                      <p style={{ margin: "0 0 6px", fontSize: "0.95rem" }}>
                        <b>الورد الحالي:</b> <span style={{ color: "#fbbf24" }}>{todayWirdLabel}</span>
                      </p>
                      <p style={{ margin: "0 0 12px", fontSize: "0.85rem", color: "#94a3b8" }}>
                        <b>الورد التالي:</b> {nextDayWirdLabel}
                      </p>

                      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginBottom: "12px" }}>
                        <button
                          type="button"
                          className="primary small"
                          disabled={isTodayWirdCompleted}
                          onClick={completeTodayQuranWird}
                        >
                          {isTodayWirdCompleted ? "✅ تم إتمام ورد اليوم (+10 نقاط)" : "إتمام الورد والانتقال للتالي (+10 نقاط)"}
                        </button>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px", paddingTop: "10px", borderTop: "1px solid #334155" }}>
                        <label style={{ fontSize: "0.8rem", color: "#cbd5e1" }}>
                          نظام الورد
                          <select
                            value={quranTracker.unitType}
                            onChange={e => saveQuranTracker({
                              ...quranTracker,
                              unitType: e.target.value as "quarter" | "page" | "half_juz",
                              stepIndex: 0
                            })}
                            style={{ display: "block", width: "100%", marginTop: "4px", padding: "7px", borderRadius: "8px", background: "#1e293b", color: "#fff", border: "1px solid #475569" }}
                          >
                            <option value="quarter">أرباع (حزب / ربع)</option>
                            <option value="page">صفحات المصحف</option>
                            <option value="half_juz">نصف جزء</option>
                          </select>
                        </label>

                        <label style={{ fontSize: "0.8rem", color: "#cbd5e1" }}>
                          بداية الورد المخصص (اختياري)
                          <input
                            value={quranTracker.customStartLabel}
                            onChange={e => saveQuranTracker({
                              ...quranTracker,
                              customStartLabel: e.target.value,
                              stepIndex: 0
                            })}
                            placeholder="مثال: البقرة — الربع الأول"
                            style={{ display: "block", width: "100%", marginTop: "4px", padding: "7px", borderRadius: "8px", background: "#1e293b", color: "#fff", border: "1px solid #475569" }}
                          />
                        </label>
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginBottom: "16px" }}>
                      <button type="button" className="soft small" onClick={() => setAzkarModalType("sabah")}>
                        ☀️ قراءة أذكار الصباح
                      </button>
                      <button type="button" className="soft small" onClick={() => setAzkarModalType("masaa")}>
                        🌙 قراءة أذكار المساء
                      </button>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                      {[
                        { key: "fajr", label: "صلاة الفجر" },
                        { key: "dhuhr", label: "صلاة الظهر" },
                        { key: "asr", label: "صلاة العصر" },
                        { key: "maghrib", label: "صلاة المغرب" },
                        { key: "isha", label: "صلاة العشاء" },
                        { key: "qiyam", label: "قيام الليل" },
                        { key: "duha", label: "صلاة الضحى" },
                        { key: "azkarSabah", label: "أذكار الصباح" },
                        { key: "azkarMasaa", label: "أذكار المساء" },
                        { key: "quran", label: "ورد القرآن اليومي" }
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
                    <h2>طلبات الانضمام للمنصة</h2>
                    {members.filter(m => m.status === "pending").length === 0 ? <Empty>لا توجد طلبات معلقة حالياً.</Empty> : members.filter(m => m.status === "pending").map(m => (
                      <div className="listrow" key={m.id}>
                        <div><b>{m.student?.full_name}</b></div>
                        <div className="actions">
                          <button type="button" className="primary small" onClick={() => reviewMember(m.id, "active")}>قبول</button>
                          <button type="button" className="danger small" onClick={() => reviewMember(m.id, "rejected")}>رفض</button>
                          <button type="button" className="danger small" onClick={() => requestRemoveStudentFromCamp(m.id, m.student_id, m.student?.full_name || "طالبة")}>إزالة</button>
                        </div>
                      </div>
                    ))}
                  </section>
                )}

                {tab === "daily_report" && isDoctor && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <h2 style={{ color: "#38bdf8", marginTop: 0 }}>إرسال تقرير إنجاز للطالبة 📋</h2>
                    <p style={{ color: "#94a3b8", fontSize: "0.9rem", marginBottom: "18px" }}>
                      اختاري الطالبة لتجهيز تقرير إنجازها تلقائياً من واقع مهامها وساعاتها ونقاطها مع إمكانية إضافة نقاط أو رسالة مخصصة.
                    </p>

                    <form onSubmit={sendStudentAchievementReport} className="form" style={{ background: "#1e293b", padding: "18px", borderRadius: "14px", border: "1px solid #334155" }}>
                      <label style={{ color: "#cbd5e1" }}>
                        اختر الطالبة
                        <select
                          value={achStudentId}
                          onChange={e => setAchStudentId(e.target.value)}
                          required
                          style={{ padding: "10px", borderRadius: "8px", background: "#0f172a", color: "#fff", border: "1px solid #334155", width: "100%", marginTop: "4px" }}
                        >
                          <option value="">-- اختر طالبة --</option>
                          {members.filter(m => m.status === "active").map(m => (
                            <option key={m.student_id} value={m.student_id}>
                              {m.student?.full_name || m.student_id}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label style={{ color: "#cbd5e1", marginTop: "10px" }}>
                        نقاط إضافية (اختياري)
                        <input
                          type="number"
                          value={achPointsInput}
                          onChange={e => setAchPointsInput(e.target.value)}
                          placeholder="مثال: 50"
                          style={{ marginTop: "4px" }}
                        />
                      </label>

                      <label style={{ color: "#cbd5e1", marginTop: "10px" }}>
                        رسالة أو ملاحظة من الدكتور (اختياري)
                        <textarea
                          rows={3}
                          value={achDoctorNote}
                          onChange={e => setAchDoctorNote(e.target.value)}
                          placeholder="اكتب ملاحظة أو تشجيع للطالبة..."
                          style={{ marginTop: "4px", background: "#0f172a", color: "#fff", border: "1px solid #334155", borderRadius: "8px", padding: "10px", width: "100%" }}
                        />
                      </label>

                      {achStudentId && (() => {
                        const preview = buildAutomaticStudentAchievementReport(
                          achStudentId,
                          achPointsInput.trim() !== "" ? Number(achPointsInput) : undefined,
                          achDoctorNote
                        );
                        return (
                          <div style={{ marginTop: "14px", background: "#0f172a", border: "1px solid #475569", borderRadius: "10px", padding: "14px" }}>
                            <div style={{ fontSize: "0.82rem", color: "#38bdf8", fontWeight: "bold", marginBottom: "6px" }}>
                              معاينة التقرير:
                            </div>
                            <pre style={{ margin: 0, whiteSpace: "pre-wrap", fontSize: "0.86rem", color: "#e2e8f0", lineHeight: "1.75", fontFamily: "inherit" }}>
                              {preview.body}
                            </pre>
                          </div>
                        );
                      })()}

                      <button type="submit" className="primary" disabled={achSending || !achStudentId} style={{ marginTop: "14px", background: "#10b981", color: "#fff" }}>
                        {achSending ? "جارٍ الإرسال..." : "إرسال تقرير الإنجاز"}
                      </button>
                    </form>
                  </section>
                )}

                {tab === "reviews" && isDoctor && (
                  <section className="card">
                    <h2>مراجعة إنجازات الطلاب وإثباتات المذاكرة</h2>
                    {submissions.length === 0 ? <Empty>لا توجد إنجازات للمراجعة حالياً.</Empty> : submissions.map(s => {
                      const proofImg = s.proof_image_url || s.task?.proof_image_url;
                      return (
                        <div className="task" key={s.id}>
                          <div className="taskTop">
                            <div><b>{s.task?.title}</b><small>{s.student?.full_name} · {s.task?.subject}</small></div>
                            <span className={"status " + s.status}>{s.status === "approved" ? "معتمدة" : s.status === "rejected" ? "مرفوضة" : "قيد المراجعة"}</span>
                          </div>
                          {proofImg && (
                            <div style={{ marginTop: "10px" }}>
                              <a href={proofImg} target="_blank" rel="noreferrer">
                                <img
                                  src={proofImg}
                                  alt="إثبات الإنجاز"
                                  style={{ maxWidth: "240px", maxHeight: "180px", borderRadius: "8px", border: "1px solid #cbd5e1", objectFit: "cover" }}
                                />
                              </a>
                            </div>
                          )}
                          {s.status === "submitted" && (
                            <div className="actions" style={{ marginTop: "10px" }}>
                              <button type="button" className="primary small" onClick={() => reviewSubmission(s.id, "approved")}>اعتماد</button>
                              <button type="button" className="danger small" onClick={() => reviewSubmission(s.id, "rejected")}>رفض</button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </section>
                )}

                {tab === "challenge_100" && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #38bdf8", borderRadius: "20px", padding: "24px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "18px" }}>
                      <div>
                        <span style={{ background: "rgba(56, 189, 248, 0.16)", color: "#38bdf8", padding: "4px 12px", borderRadius: "20px", fontSize: "0.8rem", fontWeight: "bold" }}>
                          ⚡ تحدي 100 ساعة خلال 12 يوماً
                        </span>
                        <h2 style={{ margin: "6px 0 2px", color: "#ffffff", fontSize: "1.35rem" }}>تحدي كسر حاجز الـ 100 ساعة</h2>
                        <p style={{ margin: 0, color: "#94a3b8", fontSize: "0.86rem" }}>
                          بداية الدورة: <b>{challenge100StartKey}</b> · اليوم <b>{challenge100Stats.elapsedDays}</b> من <b>{challenge100Stats.totalDays}</b> (متبقي {challenge100Stats.remainingDays} أيام)
                        </p>
                      </div>
                      {isDoctor && (
                        <button type="button" className="soft small" onClick={handleReset100ChallengeWindow}>
                          بدء دورة 12 يوماً جديدة
                        </button>
                      )}
                    </div>

                    {!isDoctor && (
                      <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "14px", padding: "16px", marginBottom: "20px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                          <b style={{ color: "#38bdf8" }}>تقدمك الشخصي نحو 100 ساعة:</b>
                          <span style={{ fontWeight: "bold", color: challenge100Stats.onTrack ? "#34d399" : "#fbbf24" }}>
                            {challenge100Stats.myHours} / 100 ساعة ({challenge100Stats.myPct}%)
                          </span>
                        </div>
                        <div style={{ width: "100%", background: "#0f172a", height: "14px", borderRadius: "7px", overflow: "hidden", marginBottom: "10px" }}>
                          <div style={{ width: `${challenge100Stats.myPct}%`, background: "linear-gradient(90deg, #38bdf8, #34d399)", height: "100%", borderRadius: "7px" }} />
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", fontSize: "0.84rem", color: "#cbd5e1" }}>
                          <span>المتبقي لكِ: <b>{challenge100Stats.myRemainingHours} ساعة</b></span>
                          <span>المستهدف حتى اليوم {challenge100Stats.elapsedDays}: <b>{challenge100Stats.expectedHoursByToday} ساعة</b></span>
                        </div>
                      </div>
                    )}

                    <div style={{ background: "linear-gradient(135deg, #451a03, #1e293b)", border: "1px solid #f59e0b", borderRadius: "14px", padding: "16px", marginBottom: "20px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                        <div>
                          <b style={{ color: "#fbbf24", fontSize: "1rem" }}>👑 وسام كاسر حاجز الـ 100 ساعة الأول</b>
                          <p style={{ margin: "4px 0 0", fontSize: "0.86rem", color: "#fde68a" }}>
                            {challenge100Stats.breakerName
                              ? `الحاصلة على الوسام: ${challenge100Stats.breakerName}`
                              : "لم يكسر أحد حاجز الـ 100 ساعة في هذه الدورة بعد."}
                          </p>
                        </div>
                        {isDoctor && (
                          <select
                            value={firstBreakerStudentId}
                            onChange={e => handleSetFirstBreaker(e.target.value)}
                            style={{ padding: "7px 10px", borderRadius: "8px", background: "#0f172a", color: "#fff", border: "1px solid #f59e0b", fontSize: "0.84rem" }}
                          >
                            <option value="">-- تحديد أول كاسرة للـ 100 ساعة --</option>
                            {members.filter(m => m.status === "active").map(m => (
                              <option key={m.student_id} value={m.student_id}>
                                {m.student?.full_name || m.student_id}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>

                    <h3 style={{ color: "#38bdf8", marginTop: 0, marginBottom: "12px" }}>ترتيب المتنافسات في التحدي:</h3>
                    {challenge100Stats.ranked.length === 0 ? (
                      <Empty>لا توجد ساعات معتمدة في دورة التحدي الحالية بعد.</Empty>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                        {challenge100Stats.ranked.map((row, idx) => {
                          const isBreaker = row.studentId === challenge100Stats.breakerStudentId;
                          return (
                            <div key={row.studentId} style={{ background: "#1e293b", border: isBreaker ? "1px solid #fbbf24" : "1px solid #334155", borderRadius: "12px", padding: "14px" }}>
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                                <div>
                                  <b style={{ color: "#ffffff" }}>
                                    {idx + 1}. {row.name}
                                  </b>
                                  {isBreaker && (
                                    <span style={{ marginRight: "8px", background: "rgba(251, 191, 36, 0.2)", color: "#fbbf24", padding: "2px 8px", borderRadius: "12px", fontSize: "0.75rem", fontWeight: "bold" }}>
                                      👑 كاسر الـ 100 ساعة الأول
                                    </span>
                                  )}
                                </div>
                                <span style={{ color: "#38bdf8", fontWeight: "bold", fontSize: "0.9rem" }}>
                                  {row.hoursDecimal} / 100 ساعة ({row.pct}%)
                                </span>
                              </div>
                              <div style={{ width: "100%", background: "#0f172a", height: "10px", borderRadius: "5px", overflow: "hidden" }}>
                                <div style={{ width: `${row.pct}%`, background: isBreaker ? "linear-gradient(90deg, #f59e0b, #fbbf24)" : "linear-gradient(90deg, #38bdf8, #34d399)", height: "100%" }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                )}

                {tab === "confessions_tab" && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <h2 style={{ color: "#38bdf8", marginTop: 0 }}>🪑 كرسي الاعتراف الدراسي</h2>
                    <p style={{ color: "#94a3b8", fontSize: "0.88rem", marginBottom: "16px" }}>
                      شاركينا بصراحة وهدوء ما تم إنجازه، وما عطّلك أو شتّتك، والمادة المحتاجة مساعدة، وهدفك لبكرة.
                    </p>

                    <form onSubmit={handleAddConfession} className="form" style={{ background: "#1e293b", padding: "18px", borderRadius: "14px", border: "1px solid #334155", marginBottom: "22px" }}>
                      <label style={{ color: "#cbd5e1" }}>
                        ما الذي تم إنجازه اليوم؟
                        <textarea
                          rows={2}
                          value={confessionInput}
                          onChange={e => setConfessionInput(e.target.value)}
                          placeholder="اكتبي ما أنجزتيه اليوم..."
                          style={{ marginTop: "4px", background: "#0f172a", color: "#fff", border: "1px solid #475569", borderRadius: "8px", padding: "10px", width: "100%" }}
                        />
                      </label>

                      <label style={{ color: "#cbd5e1", marginTop: "10px" }}>
                        ما الذي عطّلك أو شتّتك؟
                        <input
                          value={confessionBlocked}
                          onChange={e => setConfessionBlocked(e.target.value)}
                          placeholder="مثال: ضغط درس معين أو عدم تنظيم الوقت..."
                          style={{ marginTop: "4px" }}
                        />
                      </label>

                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px", marginTop: "10px" }}>
                        <label style={{ color: "#cbd5e1" }}>
                          مادة محتاجة مساعدة
                          <select
                            value={confessionHelpSubject}
                            onChange={e => setConfessionHelpSubject(e.target.value)}
                            style={{ padding: "9px", borderRadius: "8px", background: "#0f172a", color: "#fff", border: "1px solid #475569", width: "100%", marginTop: "4px" }}
                          >
                            {AVAILABLE_SUBJECTS.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                          </select>
                        </label>

                        <label style={{ color: "#cbd5e1" }}>
                          هدف الغد
                          <input
                            value={confessionTomorrowGoal}
                            onChange={e => setConfessionTomorrowGoal(e.target.value)}
                            placeholder="هدفك الواضح لبكرة..."
                            style={{ marginTop: "4px" }}
                          />
                        </label>
                      </div>

                      <label style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "12px", color: "#e2e8f0", fontSize: "0.88rem", cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={confessionAnon}
                          onChange={e => setConfessionAnon(e.target.checked)}
                          style={{ width: "18px", height: "18px", accentColor: "#38bdf8" }}
                        />
                        نشر الاعتراف بدون إظهار الاسم (مجهول)
                      </label>

                      <button type="submit" className="primary" style={{ marginTop: "14px", background: "#0284c7", color: "#fff" }}>
                        نشر على كرسي الاعتراف
                      </button>
                    </form>

                    {confessionsList.length === 0 ? (
                      <Empty>لا توجد اعترافات دراسية منشورة حتى الآن.</Empty>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                        {confessionsList.map(item => (
                          <div key={item.id} style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "14px" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                              <b style={{ color: "#38bdf8" }}>{item.author}</b>
                              <small style={{ color: "#94a3b8" }}>{item.dayKey}</small>
                            </div>
                            <pre style={{ margin: 0, whiteSpace: "pre-wrap", color: "#f1f5f9", fontSize: "0.9rem", lineHeight: "1.75", fontFamily: "inherit" }}>
                              {item.text}
                            </pre>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {tab === "announcements" && (
                  <section className="card">
                    <h2>الإعلانات</h2>
                    {announcements.length === 0 ? <Empty>لا توجد إعلانات حالياً.</Empty> : announcements.map(a => (
                      <div key={a.id} className="task"><b>{a.title}</b><p>{a.body}</p></div>
                    ))}
                  </section>
                )}
              </>
            )}

            {!isDoctor && currentAzkarBanner && (
              <div
                role="button"
                tabIndex={0}
                onClick={() => setAzkarModalType(currentAzkarBanner.type)}
                onKeyDown={e => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setAzkarModalType(currentAzkarBanner.type);
                  }
                }}
                style={{
                  marginTop: "24px",
                  background: currentAzkarBanner.done ? "#ecfdf5" : "#fef3c7",
                  border: currentAzkarBanner.done ? "1px solid #10b981" : "1px solid #f59e0b",
                  color: currentAzkarBanner.done ? "#065f46" : "#92400e",
                  padding: "12px 18px",
                  borderRadius: "14px",
                  fontSize: "0.9rem",
                  fontWeight: "bold",
                  cursor: "pointer",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "8px"
                }}
              >
                <span>{currentAzkarBanner.text}</span>
                <span style={{ fontSize: "0.8rem", textDecoration: "underline" }}>
                  {currentAzkarBanner.done ? "تم التسجيل — عرض الأذكار" : "فتح الأذكار"}
                </span>
              </div>
            )}

            {!isDoctor && (
              <div style={{ marginTop: "14px" }}>
                <Challenge100TrackerWidget
                  approvedMinutes={challenge100Stats.myMins}
                  startDayKey={challenge100StartKey}
                />
              </div>
            )}
          </section>
        </>
      )}

      {azkarModalType && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.72)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 1000
          }}
          onClick={() => setAzkarModalType(null)}
        >
          <div
            style={{
              background: "#ffffff",
              color: "#0f172a",
              borderRadius: "18px",
              maxWidth: "560px",
              width: "100%",
              maxHeight: "85vh",
              overflowY: "auto",
              padding: "24px",
              boxShadow: "0 20px 50px rgba(0,0,0,0.25)"
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
              <h2 style={{ margin: 0, fontSize: "1.2rem" }}>
                {azkarModalType === "sabah" ? "☀️ أذكار الصباح" : "🌙 أذكار المساء"}
              </h2>
              <button type="button" className="soft small" onClick={() => setAzkarModalType(null)}>
                إغلاق
              </button>
            </div>

            {azkarModalType === "sabah" ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px", lineHeight: "1.9", fontSize: "0.95rem" }}>
                <p style={{ margin: 0, background: "#f8fafc", padding: "12px", borderRadius: "10px" }}>
                  <b>آية الكرسي:</b> «اللَّهُ لَا إِلَهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ...» (مرة واحدة).
                </p>
                <p style={{ margin: 0, background: "#f8fafc", padding: "12px", borderRadius: "10px" }}>
                  <b>سيد الاستغفار:</b> «اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ، وَأَبُوءُ بِذَنْبِي فَاغْفِرْ لِي فَإِنَّهُ لَا يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ».
                </p>
                <p style={{ margin: 0, background: "#f8fafc", padding: "12px", borderRadius: "10px" }}>
                  <b>الذكر:</b> «أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ».
                </p>
                <p style={{ margin: 0, background: "#f8fafc", padding: "12px", borderRadius: "10px" }}>
                  <b>الذكر:</b> «اللَّهُمَّ بِكَ أَصْبَحْنَا، وَبِكَ أَمْسَيْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ وَإِلَيْكَ النُّشُورُ».
                </p>
                <p style={{ margin: 0, background: "#f8fafc", padding: "12px", borderRadius: "10px" }}>
                  <b>الذكر:</b> «رَضِيتُ بِاللَّهِ رَبًّا، وَبِالْإِسْلَامِ دِينًا، وَبِمُحَمَّدٍ ﷺ نَبِيًّا» (3 مرات).
                </p>
                <p style={{ margin: 0, background: "#f8fafc", padding: "12px", borderRadius: "10px" }}>
                  <b>الذكر:</b> «سُبْحَانَ اللَّهِ وَبِحَمْدِهِ» (100 مرة).
                </p>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px", lineHeight: "1.9", fontSize: "0.95rem" }}>
                <p style={{ margin: 0, background: "#f8fafc", padding: "12px", borderRadius: "10px" }}>
                  <b>آية الكرسي:</b> «اللَّهُ لَا إِلَهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ...» (مرة واحدة).
                </p>
                <p style={{ margin: 0, background: "#f8fafc", padding: "12px", borderRadius: "10px" }}>
                  <b>الذكر:</b> «أَمْسَيْنَا وَأَمْسَى الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ».
                </p>
                <p style={{ margin: 0, background: "#f8fafc", padding: "12px", borderRadius: "10px" }}>
                  <b>الذكر:</b> «اللَّهُمَّ بِكَ أَمْسَيْنَا، وَبِكَ أَصْبَحْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ وَإِلَيْكَ الْمَصِيرُ».
                </p>
                <p style={{ margin: 0, background: "#f8fafc", padding: "12px", borderRadius: "10px" }}>
                  <b>الذكر:</b> «أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ» (3 مرات).
                </p>
                <p style={{ margin: 0, background: "#f8fafc", padding: "12px", borderRadius: "10px" }}>
                  <b>الذكر:</b> «اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّدٍ» (10 مرات).
                </p>
              </div>
            )}

            <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", marginTop: "18px", flexWrap: "wrap" }}>
              <button type="button" className="soft" onClick={() => setAzkarModalType(null)}>
                إغلاق
              </button>
              <button
                type="button"
                className="primary"
                onClick={() => completeAzkarFromModal(azkarModalType)}
              >
                {azkarModalType === "sabah"
                  ? "تمت قراءة أذكار الصباح (+10 نقاط)"
                  : "تمت قراءة أذكار المساء (+10 نقاط)"}
              </button>
            </div>
          </div>
        </div>
      )}

      {proofTask && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.72)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 1000
          }}
          onClick={closeProofModal}
        >
          <div
            style={{
              background: "#ffffff",
              color: "#0f172a",
              borderRadius: "18px",
              maxWidth: "500px",
              width: "100%",
              padding: "24px",
              boxShadow: "0 20px 50px rgba(0,0,0,0.25)"
            }}
            onClick={e => e.stopPropagation()}
          >
            <h2 style={{ margin: "0 0 6px 0", fontSize: "1.2rem" }}>إرفاق إثبات الإنجاز</h2>
            <p style={{ margin: "0 0 14px 0", fontSize: "0.9rem", color: "#475569" }}>
              المهمة: <b>{proofTask.title}</b> ({proofTask.subject || "عام"})
            </p>
            <p style={{ margin: "0 0 14px 0", fontSize: "0.85rem", color: "#b45309", background: "#fef3c7", padding: "10px 12px", borderRadius: "10px" }}>
              إثبات الإنجاز إجباري: ارفعي صورة واضحة للي ذاكرتيه أو حليته قبل إرسال المهمة للدكتور.
            </p>

            <label style={{ display: "block", fontSize: "0.9rem", fontWeight: "bold", marginBottom: "8px" }}>
              اختاري صورة الإثبات:
              <input
                type="file"
                accept="image/*"
                onChange={handleProofFileSelect}
                style={{ display: "block", marginTop: "8px", width: "100%" }}
              />
            </label>

            {proofPreview && (
              <div style={{ marginTop: "12px", marginBottom: "14px", textAlign: "center" }}>
                <img
                  src={proofPreview}
                  alt="معاينة صورة الإثبات"
                  style={{ maxWidth: "100%", maxHeight: "220px", borderRadius: "10px", border: "1px solid #cbd5e1", objectFit: "contain" }}
                />
              </div>
            )}

            <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", marginTop: "18px" }}>
              <button type="button" className="soft" disabled={proofSubmitting} onClick={closeProofModal}>
                إلغاء
              </button>
              <button
                type="button"
                className="primary"
                disabled={!proofFile || proofSubmitting}
                onClick={confirmProofAndSubmitTask}
              >
                {proofSubmitting ? "جارٍ الرفع والإرسال..." : "تأكيد وإرسال للدكتور"}
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmState && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.72)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 1000
          }}
          onClick={() => { if (!confirmBusy) setConfirmState(null); }}
        >
          <div
            style={{
              background: "#ffffff",
              color: "#0f172a",
              borderRadius: "18px",
              maxWidth: "440px",
              width: "100%",
              padding: "24px",
              boxShadow: "0 20px 50px rgba(0,0,0,0.25)"
            }}
            onClick={e => e.stopPropagation()}
          >
            <h2 style={{ margin: "0 0 8px 0", fontSize: "1.15rem" }}>{confirmState.title}</h2>
            <p style={{ margin: "0 0 18px 0", fontSize: "0.92rem", color: "#475569", lineHeight: "1.7" }}>
              {confirmState.description}
            </p>
            <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
              <button type="button" className="soft" disabled={confirmBusy} onClick={() => setConfirmState(null)}>
                إلغاء
              </button>
              <button type="button" className="danger" disabled={confirmBusy} onClick={executeConfirmedAction}>
                {confirmBusy ? "جارٍ التنفيذ..." : confirmState.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function membershipStatusArabic(status?: string) {
  if (status === "active") return "مفعّلة";
  if (status === "pending") return "قيد المراجعة";
  if (status === "rejected") return "مرفوضة";
  return status || "غير محددة";
}

function Brand() {
  return (
    <div className="brand">
      <span className="mark" style={{ background: "#0f172a", color: "#38bdf8", border: "1px solid #38bdf8" }}>ق</span>
      <div><b>منصة تيم متابعة دكتور عمر جمال</b><small>متابعة الإنجاز والتركيز</small></div>
    </div>
  );
}
function Stat({ label, value }: { label: string; value: string | number }) {
  return <div className="stat card"><small>{label}</small><b>{value}</b></div>;
}
function Notice({ children, onDismiss }: { children: ReactNode; onDismiss?: () => void }) {
  return (
    <div className="notice" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
      <span>{children}</span>
      {onDismiss && (
        <button type="button" className="soft small" onClick={onDismiss}>
          إغلاق
        </button>
      )}
    </div>
  );
}
function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}
