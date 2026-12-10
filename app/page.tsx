'use client';

import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent, FormEvent, ReactNode } from "react";
import { supabase } from "../lib/supabase";
import {
  Challenge100TrackerWidget,
  type SubmitToDoctorPayload,
} from "../components/Challenge100TrackerWidget";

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

const THEME = {
  bgMain: "#07120e",
  bgSidebar: "#0b1a15",
  bgCard: "#0f221b",
  bgCardAlt: "#142c23",
  border: "#1e4235",
  borderGold: "#d97706",
  emerald: "#10b981",
  emeraldBright: "#34d399",
  emeraldDark: "#065f46",
  gold: "#fbbf24",
  goldSoft: "rgba(251, 191, 36, 0.16)",
  emeraldSoft: "rgba(16, 185, 129, 0.22)",
  textPrimary: "#f0fdf4",
  textSecondary: "#a7f3d0",
  textMuted: "#86efac"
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

const MAX_SINGLE_SESSION_SECONDS = 300 * 60;
const MAX_SINGLE_SESSION_MINUTES = 300;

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
  const [doctorStudentSearch, setDoctorStudentSearch] = useState("");
  const [manualPointsStudentId, setManualPointsStudentId] = useState<string>("");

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

  const [todayAchievementRows, setTodayAchievementRows] = useState<TodayAchievementRow[]>([
    { id: "ach-row-1", subject: "القرآن الكريم", activityType: "حفظ ومراجعة", sourceBook: "", completedCount: "" }
  ]);
  const [tomorrowPlanRows, setTomorrowPlanRows] = useState<TomorrowPlanRow[]>([
    { id: "plan-row-1", subject: "الفيزياء", sourceBook: "", planDetails: "" }
  ]);
  const [platformSyncNotes, setPlatformSyncNotes] = useState<string>("");
  const [sendingDailyPayload, setSendingDailyPayload] = useState<boolean>(false);
  const [copiedInboxNoteId, setCopiedInboxNoteId] = useState<string | null>(null);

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

  const [todayIbadahEarnedPoints, setTodayIbadahEarnedPoints] = useState<number>(() => {
    try {
      return typeof window !== "undefined"
        ? Math.max(0, Number(localStorage.getItem("qemma_ibadah_today_earned_points")) || 0)
        : 0;
    } catch (_e) {
      return 0;
    }
  });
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
  const [liveTickNow, setLiveTickNow] = useState<number>(() => Date.now());

  const toggleArchiveDoctorNote = (noteId: string) => {
    setArchivedNoteIds(prev => {
      const next = prev.includes(noteId) ? prev.filter(id => id !== noteId) : [...prev, noteId];
      try {
        localStorage.setItem("qemma_doctor_archived_notes", JSON.stringify(next));
      } catch (_e) {}
      return next;
    });
  };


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
      if (currentStudyDayKey === nextKey) return;
      const previousKey = currentStudyDayKey;
      setCurrentStudyDayKey(nextKey);
      setTodayIbadahEarnedPoints(0);
      try { localStorage.removeItem("qemma_ibadah_today_earned_points"); } catch (_e) {}
      if (!supabase && lastIbadahCountedDay !== previousKey) {
        try {
          const prevIbadahRaw = localStorage.getItem(`qemma_ibadah_${previousKey}`);
          if (prevIbadahRaw) {
            const parsedPrev = JSON.parse(prevIbadahRaw);
            const prevPts = Object.values(parsedPrev).filter(Boolean).length * 10;
            if (prevPts > 0) {
              setCumulativeIbadahPoints(c => {
                const nextCum = c + prevPts;
                localStorage.setItem("qemma_ibadah_cumulative_points", String(nextCum));
                return nextCum;
              });
              setLastIbadahCountedDay(previousKey);
              localStorage.setItem("qemma_ibadah_last_counted_day", previousKey);
            }
          }
        } catch (_e) {}
      }
      if (session?.user?.id) void loadAll(session.user.id, false);
    };

    updateDay();
    const timer = window.setInterval(() => {
      updateDay();
      setLiveTickNow(Date.now());
    }, 5 * 1000);
    const onWake = () => updateDay();
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
    };
  }, [session?.user?.id, lastIbadahCountedDay, currentStudyDayKey]);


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
    const checkedCount = Object.values(nextIbadah).filter(Boolean).length;
    const calculatedDailyPoints = checkedCount * 10;
    if (!supabase || !session?.user?.id) {
      const localEarned = Math.max(todayIbadahEarnedPoints, calculatedDailyPoints);
      setTodayIbadahEarnedPoints(localEarned);
      try { localStorage.setItem("qemma_ibadah_today_earned_points", String(localEarned)); } catch (_e) {}
      return localEarned;
    }
    try {
      const { data: existing } = await supabase
        .from("ibadah_logs")
        .select("cumulative_points")
        .eq("student_id", session.user.id)
        .eq("study_day", targetDayKey)
        .maybeSingle();
      // نقاط اليوم المكتسبة لا تُمحى عند إعادة ضبط علامات الصح.
      const earnedDailyPoints = Math.max(
        Number(existing?.cumulative_points) || 0,
        calculatedDailyPoints
      );
      const { error } = await supabase.from("ibadah_logs").upsert(
        {
          camp_id: camp?.id || null,
          student_id: session.user.id,
          study_day: targetDayKey,
          fajr: Boolean(nextIbadah.fajr),
          dhuhr: Boolean(nextIbadah.dhuhr),
          asr: Boolean(nextIbadah.asr),
          maghrib: Boolean(nextIbadah.maghrib),
          isha: Boolean(nextIbadah.isha),
          qiyam_layl: Boolean(nextIbadah.qiyam),
          duha: Boolean(nextIbadah.duha),
          azkar_sabah: Boolean(nextIbadah.azkarSabah),
          azkar_masaa: Boolean(nextIbadah.azkarMasaa),
          quran: Boolean(nextIbadah.quran),
          cumulative_points: earnedDailyPoints,
          updated_at: new Date().toISOString()
        },
        { onConflict: "student_id,study_day" }
      );
      if (error) throw error;
      if (targetDayKey === currentStudyDayKey) {
        setTodayIbadahEarnedPoints(earnedDailyPoints);
        try { localStorage.setItem("qemma_ibadah_today_earned_points", String(earnedDailyPoints)); } catch (_e) {}
      }
      return earnedDailyPoints;
    } catch (error) {
      console.error("تعذر حفظ نقاط العبادات في قاعدة البيانات:", error);
      const localEarned = Math.max(todayIbadahEarnedPoints, calculatedDailyPoints);
      setTodayIbadahEarnedPoints(localEarned);
      try { localStorage.setItem("qemma_ibadah_today_earned_points", String(localEarned)); } catch (_e) {}
      return localEarned;
    }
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
            qiyam: Boolean(data.qiyam_layl ?? data.qiyam),
            duha: Boolean(data.duha),
            azkarSabah: Boolean(data.azkar_sabah),
            azkarMasaa: Boolean(data.azkar_masaa),
            quran: Boolean(data.quran)
          };
          setIbadah(fromDb);
          const savedEarnedPoints = Math.max(0, Number(data.cumulative_points) || 0);
          setTodayIbadahEarnedPoints(savedEarnedPoints);
          try { localStorage.setItem("qemma_ibadah_today_earned_points", String(savedEarnedPoints)); } catch (_e) {}
          localStorage.setItem(dayKey, JSON.stringify(fromDb));
        } else {
          setIbadah(emptyIbadah);
          setTodayIbadahEarnedPoints(0);
          try { localStorage.removeItem("qemma_ibadah_today_earned_points"); } catch (_e) {}
        }
      } catch (_e) {}
    };

    void loadDbIbadah();
    return () => {
      cancelled = true;
    };
  }, [currentStudyDayKey, session?.user?.id]);

  useEffect(() => {
    let cancelled = false;
    const loadHistoricalIbadahPoints = async () => {
      if (!supabase || !session?.user?.id) return;
      const { data, error } = await supabase
        .from("ibadah_logs")
        .select("study_day,cumulative_points,fajr,dhuhr,asr,maghrib,isha,qiyam_layl,duha,azkar_sabah,azkar_masaa,quran")
        .eq("student_id", session.user.id)
        .lt("study_day", currentStudyDayKey);
      if (cancelled || error || !Array.isArray(data)) return;
      const total = data.reduce((sum: number, row: any) => {
        const checked = [row.fajr, row.dhuhr, row.asr, row.maghrib, row.isha, row.qiyam_layl, row.duha, row.azkar_sabah, row.azkar_masaa, row.quran].filter(Boolean).length * 10;
        return sum + Math.max(Number(row.cumulative_points) || 0, checked);
      }, 0);
      setCumulativeIbadahPoints(prev => Math.max(prev, total));
    };
    void loadHistoricalIbadahPoints();
    return () => { cancelled = true; };
  }, [session?.user?.id, currentStudyDayKey]);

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
    if (!supabase && dayPts > 0 && lastIbadahCountedDay !== currentStudyDayKey) {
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
    const bonusPts = Number(bonusPointsByStudent[uid]) || 0;
    if (lbRow?.includes_bonus) {
      return Math.max(lbPts, bonusPts);
    }
    return lbPts + bonusPts;
  }, [leaderboard, bonusPointsByStudent, session]);

  const todayIbadahPoints = Math.max(Object.values(ibadah).filter(Boolean).length * 10, todayIbadahEarnedPoints);
  const ibadahBonus = cumulativeIbadahPoints + todayIbadahPoints;
  const hasServerPointsRow = Boolean(session?.user?.id && leaderboard.some((row: any) => row.student_id === session.user.id));
  const totalPoints = basePoints + (hasServerPointsRow ? 0 : ibadahBonus);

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

  async function finalizeExistingTimer(targetTaskId: string, fallbackSpentMins: number, sessionIdOverride?: string | null): Promise<boolean> {
    if (!supabase || !session) return false;

    const savedTimer = localStorage.getItem("qemma_active_task_timer");
    let savedSessionId = sessionIdOverride ?? activeLiveSessionId;
    let baseSec = Math.max(0, (Number(fallbackSpentMins) || 0) * 60);
    let runSec = 0;

    if (savedTimer) {
      try {
        const parsed = JSON.parse(savedTimer);
        if (parsed?.taskId === targetTaskId) {
          if (typeof parsed.baseSeconds === "number") {
            // The stored base is the value from before this session; the task row may already
            // contain heartbeat mirrors for the running session, so never add those twice.
            baseSec = Math.max(0, parsed.baseSeconds);
          }
          if (parsed?.startedAt) {
            runSec = Math.min(
              MAX_SINGLE_SESSION_SECONDS,
              Math.max(0, Math.floor((Date.now() - Number(parsed.startedAt)) / 1000))
            );
          }
          if (parsed?.sessionId && !savedSessionId) savedSessionId = parsed.sessionId;
        }
      } catch (_e) {}
    }

    // Recover the server-side active session if an older browser state did not retain its id.
    if (!savedSessionId && camp?.id) {
      const { data: existingSession } = await supabase
        .from("study_sessions")
        .select("id")
        .eq("camp_id", camp.id)
        .eq("student_id", session.user.id)
        .eq("task_id", targetTaskId)
        .eq("status", "active")
        .is("ended_at", null)
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (existingSession?.id) savedSessionId = String(existingSession.id);
    }

    const totalAccumulatedSec = baseSec + runSec;
    const updatedSecondsMap = { ...taskSecondsById, [targetTaskId]: totalAccumulatedSec };
    persistTaskSecondsMap(updatedSecondsMap);

    const activeTask = tasks.find(t => t.id === targetTaskId);
    let endedAtIso = new Date().toISOString();
    let finalSessionMinutes = Math.floor(runSec / 60);

    if (savedSessionId) {
      const { data: finishData, error: finishError } = await supabase.rpc(
        "finish_camp_study_session",
        { p_session_id: savedSessionId }
      );
      if (finishError) {
        console.error("تعذر إنهاء جلسة المذاكرة على الخادم:", finishError.message);
        setMessage("تعذر حفظ نهاية الجلسة على قاعدة البيانات: " + finishError.message);
        return false;
      }
      const finishRow = Array.isArray(finishData) ? finishData[0] : finishData;
      finalSessionMinutes = Math.max(0, Number(finishRow?.focus_minutes ?? finalSessionMinutes) || 0);
      endedAtIso = finishRow?.ended_at || endedAtIso;
      setLiveSessions(prev => prev.map(item =>
        String(item.id) === String(savedSessionId)
          ? {
              ...item,
              status: "completed",
              ended_at: endedAtIso,
              last_ping_at: endedAtIso,
              focus_minutes: finalSessionMinutes
            }
          : item
      ));
    } else {
      // Do not fabricate a historical server session from a browser-only timer.
      // Keep only the minutes already persisted on the task record.
      finalSessionMinutes = Math.max(0, Number(fallbackSpentMins) || 0);
      setMessage("لم نعثر على جلسة محفوظة في قاعدة البيانات؛ احتفظنا بالوقت المسجل سابقًا ولم نضف وقتًا غير موثق.");
    }

    const exactTaskMins = savedSessionId
      ? Math.floor(totalAccumulatedSec / 60)
      : Math.max(0, Number(fallbackSpentMins) || 0);
    const { error: taskUpdateError } = await supabase
      .from("tasks")
      .update({ time_spent: exactTaskMins })
      .eq("id", targetTaskId);
    if (taskUpdateError) console.error("تعذر تحديث ملخص وقت المهمة:", taskUpdateError.message);

    try { localStorage.removeItem("qemma_active_task_timer"); } catch (_e) {}
    setActiveTimerTaskId(null);
    setActiveLiveSessionId(null);
    setTaskSeconds(0);
    return true;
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
        void finalizeExistingTimer(activeTimerTaskId, Number(currentTaskObj?.time_spent) || 0, activeLiveSessionId).then((saved) => {
          if (!saved) return;
          setMessage("تم إغلاق الجلسة تلقائياً بعد 5 ساعات (300 دقيقة) وحفظ وقتك الفعلي بدقة.");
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
        const [t, a, lb, notif, rep, discRaw, profilesRes] = await Promise.all([
          supabase.from("tasks").select("*").eq("camp_id", selectedCamp.id).order("created_at", { ascending: false }),
          supabase.from("announcements").select("*").eq("is_published", true).order("created_at", { ascending: false }),
          supabase.rpc("get_camp_leaderboard", { p_camp_id: selectedCamp.id }),
          supabase.from("notifications").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
          supabase.from("student_reports").select("*").eq("student_id", userId),
          supabase.from("discussions").select("*").eq("camp_id", selectedCamp.id).order("created_at", { ascending: false }),
          supabase.from("profiles").select("id, full_name")
        ]);

        // الطالبات يحصلن على سجل آمن للوقت فقط عبر RPC مع صفحات كاملة؛ الدكتور يحصل على السجل التفصيلي.
        let allSessionsRows: any[] = [];
        const sessionPageSize = 1000;
        if (p.data?.role === "doctor") {
          for (let offset = 0; ; offset += sessionPageSize) {
            const page = await supabase
              .from("study_sessions")
              .select("*")
              .eq("camp_id", selectedCamp.id)
              .order("started_at", { ascending: false })
              .range(offset, offset + sessionPageSize - 1);
            if (page.error || !Array.isArray(page.data)) {
              setMessage("تعذر تحميل سجل الجلسات الكامل: " + (page.error?.message || "خطأ غير معروف"));
              break;
            }
            allSessionsRows.push(...page.data);
            if (page.data.length < sessionPageSize) break;
          }
        } else {
          let publicSessionsFailed = false;
          for (let offset = 0; ; offset += sessionPageSize) {
            const page = await supabase
              .rpc("get_camp_public_study_sessions", { p_camp_id: selectedCamp.id })
              .range(offset, offset + sessionPageSize - 1);
            if (page.error || !Array.isArray(page.data)) {
              publicSessionsFailed = true;
              break;
            }
            allSessionsRows.push(...page.data);
            if (page.data.length < sessionPageSize) break;
          }
          if (publicSessionsFailed) {
            // وضع احتياطي عند عدم تطبيق RPC بعد: الجلسات الخاصة بالحساب فقط وفق RLS.
            const fallback = await supabase
              .from("study_sessions")
              .select("id,camp_id,student_id,subject,focus_minutes,status,started_at,ended_at,last_ping_at,study_day")
              .eq("camp_id", selectedCamp.id)
              .eq("student_id", userId)
              .order("started_at", { ascending: false })
              .limit(1000);
            if (!fallback.error && Array.isArray(fallback.data)) allSessionsRows = fallback.data;
            else setMessage("تعذر تحميل بيانات غرفة المذاكرة العامة؛ شغّلي أمر SQL الخاص بالتحديث الجديد.");
          }
        }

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

        const enrichedLeaderboard = (lb.data || [])
          .map((row: any) => {
            const sid = row?.student_id;
            const rpcPts = Number(row?.total_points) || 0;
            const extraBonus = sid ? (Number(bonusTotals[sid]) || 0) : 0;
            // الـ RPC يجمع نقاط الدكتور والعبادات وسجل النقاط لكل الطلاب؛ لا نضيفها مرة ثانية هنا.
            const combinedPts = rpcPts;
            const focusMins = Math.max(0, Number(row?.focus_minutes) || 0);
            return {
              ...row,
              student_name:
                row?.student_name ||
                row?.full_name ||
                row?.name ||
                nameMap[sid] ||
                "طالبة",
              rpc_points: rpcPts,
              bonus_points: extraBonus,
              includes_bonus: true,
              total_points: combinedPts,
              focus_minutes: focusMins
            };
          })
          .sort((a: any, b: any) => {
            if ((b.total_points || 0) !== (a.total_points || 0)) {
              return (b.total_points || 0) - (a.total_points || 0);
            }
            return (b.focus_minutes || 0) - (a.focus_minutes || 0);
          });

        const enrichedDisc = (discRaw.data || []).map((d: any) => ({
          ...d,
          student: { full_name: nameMap[d.student_id] || "مشارِكة" }
        }));

        const enrichedLive = allSessionsRows.map((s: any) => ({
          ...s,
          id: String(s.id ?? `${s.student_id ?? "sess"}-${s.started_at ?? s.created_at ?? Math.random()}`),
          minutes: Math.max(0, Math.floor(Number(s.focus_minutes ?? s.minutes ?? 0) || 0)),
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

    const intervalId = window.setInterval(triggerQuietRefresh, 15 * 1000);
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

  // تحديث مستقل لغرفة المذاكرة: يسحب الجلسات النشطة الآمنة لكل أعضاء المعسكر كل 5 ثوانٍ.
  // هذا لا يعيد تحميل كل بيانات المنصة ولا يعتمد على بث تغييرات الصفوف المحجوبة بسياسات RLS.
  useEffect(() => {
    if (!supabase || !session?.user?.id || !camp?.id) return;
    let cancelled = false;
    let inFlight = false;

    const refreshActiveStudyRoom = async () => {
      if (inFlight || cancelled) return;
      inFlight = true;
      try {
        const { data, error } = await supabase.rpc("get_camp_active_study_sessions", {
          p_camp_id: camp.id
        });
        if (cancelled || error || !Array.isArray(data)) {
          if (error) console.error("تعذر تحديث غرفة المذاكرة:", error.message);
          return;
        }

        const activeRows = data.map((row: any) => ({
          ...row,
          id: String(row.id),
          minutes: Math.max(0, Math.floor(Number(row.focus_minutes) || 0)),
          student: { full_name: row.full_name || "طالبة" }
        }));
        const activeIds = new Set(activeRows.map((row: any) => String(row.id)));

        setLiveSessions((previous: Row[]) => {
          // احتفظ بكل الجلسات التاريخية، واحذف فقط الجلسات التي كانت نشطة وأصبحت بلا نبضة حديثة.
          const retained = previous.filter((row: Row) => {
            const isOpen = row.status === "active" && !row.ended_at;
            return !isOpen || activeIds.has(String(row.id));
          });
          const byId = new Map<string, Row>();
          retained.forEach((row: Row) => byId.set(String(row.id), row));
          activeRows.forEach((row: Row) => {
            const id = String(row.id);
            byId.set(id, { ...(byId.get(id) || {}), ...row });
          });
          return Array.from(byId.values());
        });
      } finally {
        inFlight = false;
      }
    };

    void refreshActiveStudyRoom();
    const roomTimer = window.setInterval(() => void refreshActiveStudyRoom(), 5 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(roomTimer);
    };
  }, [session?.user?.id, camp?.id]);

  useEffect(() => {
    if (!supabase || !session?.user?.id || !activeTimerTaskId) return;
    let cancelled = false;
    let inFlight = false;

    const syncHeartbeatToDb = async () => {
      if (cancelled || inFlight || !supabase || !session?.user?.id || !activeTimerTaskId) return;
      inFlight = true;
      try {
        const { data: timerTaskRow, error: taskReadError } = await supabase
          .from("tasks")
          .select("completed,time_spent")
          .eq("id", activeTimerTaskId)
          .maybeSingle();
        if (taskReadError) console.error("تعذر فحص حالة المهمة قبل تحديث الجلسة:", taskReadError.message);

        if (timerTaskRow?.completed) {
          const saved = await finalizeExistingTimer(activeTimerTaskId, Number(timerTaskRow.time_spent) || 0, activeLiveSessionId);
          if (!saved) return;
          setMessage("المهمة مكتملة؛ تم إيقاف المؤقت ومنع احتساب وقت إضافي.");
          void refresh();
          return;
        }

        let saved: any = null;
        try {
          const raw = localStorage.getItem("qemma_active_task_timer");
          saved = raw ? JSON.parse(raw) : null;
        } catch (_e) {}

        let sessionId = activeLiveSessionId || saved?.sessionId || null;
        if (!sessionId) {
          const { data: activeRow } = await supabase
            .from("study_sessions")
            .select("id")
            .eq("camp_id", camp?.id)
            .eq("student_id", session.user.id)
            .eq("task_id", activeTimerTaskId)
            .eq("status", "active")
            .is("ended_at", null)
            .order("started_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (activeRow?.id) sessionId = String(activeRow.id);
        }

        if (!sessionId) {
          console.error("لا توجد جلسة محفوظة يمكن تحديث نبضتها؛ لن ننشئ وقتًا تاريخيًا من المتصفح.");
          return;
        }

        const startedAtMs = Number(saved?.startedAt) || Date.now();
        const baseSeconds = Math.max(0, Number(saved?.baseSeconds) || 0);
        const runSeconds = Math.min(
          MAX_SINGLE_SESSION_SECONDS,
          Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000))
        );
        const totalMinutes = Math.min(
          MAX_SINGLE_SESSION_MINUTES,
          Math.max(0, Math.floor((baseSeconds + runSeconds) / 60))
        );

        const { data: heartbeatData, error: heartbeatError } = await supabase.rpc(
          "heartbeat_camp_study_session",
          { p_session_id: sessionId }
        );
        if (heartbeatError) {
          console.error("تعذر تحديث جلسة المذاكرة:", heartbeatError.message);
          return;
        }

        const heartbeatRow = Array.isArray(heartbeatData) ? heartbeatData[0] : heartbeatData;
        if (heartbeatRow?.is_active === false) {
          try { localStorage.removeItem("qemma_active_task_timer"); } catch (_e) {}
          setActiveTimerTaskId(null);
          setActiveLiveSessionId(null);
          setTaskSeconds(0);
          setMessage("تم إغلاق جلسة المذاكرة من جلسة أخرى أو من الخادم؛ أوقفت المؤقت المحلي لمنع تضارب الوقت.");
          void refresh();
          return;
        }
        const nextSaved = { ...(saved || {}), taskId: activeTimerTaskId, sessionId };
        try { localStorage.setItem("qemma_active_task_timer", JSON.stringify(nextSaved)); } catch (_e) {}
        if (sessionId !== activeLiveSessionId) setActiveLiveSessionId(sessionId);

        // time_spent is a compatibility mirror only; study_sessions remains the canonical source.
        const { error: mirrorError } = await supabase
          .from("tasks")
          .update({ time_spent: totalMinutes })
          .eq("id", activeTimerTaskId);
        if (mirrorError) console.error("تعذر تحديث ملخص وقت المهمة:", mirrorError.message);

        if (heartbeatRow?.focus_minutes !== undefined) {
          setLiveSessions(prev => prev.map(row =>
            String(row.id) === String(sessionId)
              ? {
                  ...row,
                  focus_minutes: Number(heartbeatRow.focus_minutes) || 0,
                  last_ping_at: heartbeatRow.last_ping_at || new Date().toISOString()
                }
              : row
          ));
        }
      } finally {
        inFlight = false;
      }
    };

    // Send the first heartbeat immediately, then every 15 seconds.
    void syncHeartbeatToDb();
    const intervalId = window.setInterval(() => void syncHeartbeatToDb(), 15 * 1000);
    const onVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") void syncHeartbeatToDb();
    };
    window.addEventListener("focus", onVisibilityOrFocus);
    document.addEventListener("visibilitychange", onVisibilityOrFocus);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onVisibilityOrFocus);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
    };
  }, [activeTimerTaskId, activeLiveSessionId, session?.user?.id, camp?.id]);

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

  const handleSubmitToDoctor = async (payload: SubmitToDoctorPayload) => {
    if (!supabase) {
      throw new Error("اتصال قاعدة البيانات غير متاح حاليًا.");
    }

    const currentUserId = session?.user?.id || profile?.id;
    const targetStudentId = payload.studentId || currentUserId;

    if (!targetStudentId) {
      throw new Error("تعذر تحديد هوية الطالبة، يرجى إعادة تسجيل الدخول.");
    }

    const cleanSubject = (payload.subject || "مهمة / جلسة مذاكرة").trim();
    const cleanMinutes = Math.max(0, Number(payload.minutes) || 0);
    const cleanNote = (payload.note || "").trim();
    const formattedNote = `${cleanSubject} (${cleanMinutes} دقيقة)${
      cleanNote ? `: ${cleanNote}` : ""
    }`;

    const submissionRow: Record<string, any> = {
      student_id: targetStudentId,
      status: "submitted",
      student_note: formattedNote,
      submitted_at: new Date().toISOString(),
    };
    if (payload.sessionId) {
      submissionRow.session_id = payload.sessionId;
    }

    let { error: subError } = await supabase
      .from("task_submissions")
      .insert(submissionRow);

    if (subError && payload.sessionId && /session_id|column/i.test(subError.message || "")) {
      const fallbackRes = await supabase
        .from("task_submissions")
        .insert({
          student_id: targetStudentId,
          status: "submitted",
          student_note: `${formattedNote} [جلسة: ${payload.sessionId}]`,
          submitted_at: new Date().toISOString(),
        });
      subError = fallbackRes.error;
    }

    if (subError) {
      throw new Error(subError.message);
    }

    let resolvedDoctorId: string | null =
      (camp as any)?.doctor_id ||
      (camp as any)?.owner_id ||
      (camp as any)?.created_by ||
      null;

    if (!resolvedDoctorId) {
      const { data: docProfile } = await supabase
        .from("profiles")
        .select("id")
        .eq("role", "doctor")
        .limit(1)
        .maybeSingle();
      resolvedDoctorId = docProfile?.id || null;
    }

    if (resolvedDoctorId) {
      const { error: notifError } = await supabase.from("notifications").insert({
        user_id: resolvedDoctorId,
        title: `تسليم ${cleanSubject} (${cleanMinutes} دقيقة)`,
        body: cleanNote || formattedNote,
        notification_type: "submission",
        is_read: false,
      });

      if (notifError) {
        setMessage("تم تسجيل التسليم، لكن تعذر إرسال الإشعار الفوري للدكتور: " + notifError.message);
      }
    }

    await refresh();
  };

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

  function getCairoOffsetMinutesAt(utcMs: number): number {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Cairo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    }).formatToParts(new Date(utcMs));
    const get = (type: string) => Number(parts.find(part => part.type === type)?.value || 0);
    const localAsUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
    return Math.round((localAsUtc - utcMs) / 60000);
  }

  function getStudyDayBoundaryMs(dayKey: string): number {
    const [year, month, day] = dayKey.split("-").map(Number);
    if (!year || !month || !day) return NaN;
    const localFiveAmAsUtc = Date.UTC(year, month - 1, day, 5, 0, 0);
    const firstOffset = getCairoOffsetMinutesAt(localFiveAmAsUtc);
    const firstGuess = localFiveAmAsUtc - firstOffset * 60000;
    const actualOffset = getCairoOffsetMinutesAt(firstGuess);
    return localFiveAmAsUtc - actualOffset * 60000;
  }

  function getNextStudyDayKey(dayKey: string): string {
    const [year, month, day] = dayKey.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
  }

  function getSessionIntervalMs(sessionRow: Row): { startMs: number; endMs: number } | null {
    if (!sessionRow?.started_at) return null;
    const startMs = Date.parse(sessionRow.started_at);
    if (!Number.isFinite(startMs)) return null;

    const hardCapEndMs = startMs + MAX_SINGLE_SESSION_SECONDS * 1000;
    const savedMinutes = Math.min(
      MAX_SINGLE_SESSION_MINUTES,
      Math.max(0, Math.floor(Number(sessionRow.focus_minutes) || 0))
    );
    const savedEndMs = startMs + savedMinutes * 60000;
    const nowMs = getAuthoritativeNow().getTime();

    const isClosed =
      Boolean(sessionRow.ended_at) ||
      sessionRow.status === "completed" ||
      sessionRow.status === "paused";

    if (isClosed) {
      const recordedEndMs = sessionRow.ended_at ? Date.parse(sessionRow.ended_at) : savedEndMs;
      const validRecordedEnd = Number.isFinite(recordedEndMs) ? recordedEndMs : savedEndMs;
      const effectiveEnd =
        savedMinutes > 0
          ? Math.min(savedEndMs, validRecordedEnd, hardCapEndMs)
          : Math.min(validRecordedEnd, hardCapEndMs);
      return { startMs, endMs: Math.max(startMs, effectiveEnd) };
    }

    const pingMs = Date.parse(sessionRow.last_ping_at || sessionRow.started_at);
    if (!Number.isFinite(pingMs)) {
      return { startMs, endMs: Math.min(hardCapEndMs, Math.max(startMs, savedEndMs)) };
    }

    const pingAgeMs = nowMs - pingMs;
    if (pingAgeMs >= -30000 && pingAgeMs <= 120 * 1000) {
      const liveEndMs = Math.min(nowMs, hardCapEndMs);
      return { startMs, endMs: Math.max(startMs, liveEndMs) };
    }

    const staleEndMs = Math.min(pingMs + 30 * 1000, hardCapEndMs);
    return { startMs, endMs: Math.max(startMs, Math.min(staleEndMs, Math.max(savedEndMs, pingMs))) };
  }

  function getSessionMinutesForStudyDay(sessionRow: Row, dayKey: string): number {
    const interval = getSessionIntervalMs(sessionRow);
    if (!interval) return 0;
    const dayStartMs = getStudyDayBoundaryMs(dayKey);
    const dayEndMs = getStudyDayBoundaryMs(getNextStudyDayKey(dayKey));
    if (!Number.isFinite(dayStartMs) || !Number.isFinite(dayEndMs)) return 0;
    const overlapStart = Math.max(interval.startMs, dayStartMs);
    const overlapEnd = Math.min(interval.endMs, dayEndMs);
    return Math.max(0, Math.floor((overlapEnd - overlapStart) / 60000));
  }

  function getSessionMinutesForStudyDayRange(sessionRow: Row, firstDayKey: string, lastDayKey: string): number {
    const interval = getSessionIntervalMs(sessionRow);
    if (!interval) return 0;
    const rangeStartMs = getStudyDayBoundaryMs(firstDayKey);
    const rangeEndMs = getStudyDayBoundaryMs(getNextStudyDayKey(lastDayKey));
    if (!Number.isFinite(rangeStartMs) || !Number.isFinite(rangeEndMs)) return 0;
    const overlapStart = Math.max(interval.startMs, rangeStartMs);
    const overlapEnd = Math.min(interval.endMs, rangeEndMs);
    return Math.max(0, Math.floor((overlapEnd - overlapStart) / 60000));
  }

  // Study time is counted automatically from the session record.
  // Task-proof approval remains separate and does not gate study hours.
  function getSessionApprovedMinutes(sessionRow: Row): number {
    const interval = getSessionIntervalMs(sessionRow);
    if (!interval) return Math.min(MAX_SINGLE_SESSION_MINUTES, Math.max(0, Math.floor(Number(sessionRow?.focus_minutes) || 0)));
    return Math.min(MAX_SINGLE_SESSION_MINUTES, Math.max(0, Math.floor((interval.endMs - interval.startMs) / 60000)));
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
    const seenSessionIds = new Set<string>();

    liveSessions.forEach(s => {
      const sessionMinutesForToday = getSessionMinutesForStudyDay(s, currentStudyDayKey);
      if (sessionMinutesForToday <= 0) return;
      const uid = s.student_id;
      if (!uid) return;

      if (s.id && seenSessionIds.has(String(s.id))) return;
      if (s.id) seenSessionIds.add(String(s.id));

      const resolvedName = resolveStudentDisplayName(uid, s.student?.full_name);

      if (!map[uid]) {
        map[uid] = { name: resolvedName, totalMins: 0 };
      } else if ((map[uid].name === "طالبة" || map[uid].name === "طالب") && resolvedName !== "طالبة") {
        map[uid].name = resolvedName;
      }

      map[uid].totalMins += sessionMinutesForToday;
    });

    // إجمالي اليوم مصدره جلسات المذاكرة المؤرخة فقط؛ لا نضيف time_spent التراكمي للمهمة
    // حتى لا تُنسب دقائق أيام سابقة إلى اليوم الحالي.

    const activeNowNames = new Set<string>();
    if (activeTimerTaskId && session?.user?.id) {
      activeNowNames.add(resolveStudentDisplayName(session.user.id, profile?.full_name));
    }
    liveSessions.forEach(s => {
      const hasEnded = Boolean(s.ended_at) || s.status === "completed" || s.status === "paused";
      if (!hasEnded && s.status === "active" && s.student_id) {
        const startedMs = s.started_at ? new Date(s.started_at).getTime() : 0;
        const pingMs = s.last_ping_at ? new Date(s.last_ping_at).getTime() : startedMs;
        const nowMs = getAuthoritativeNow().getTime();
        if (startedMs > 0 && !Number.isNaN(startedMs) && (nowMs - startedMs) <= 5 * 60 * 60 * 1000 && (nowMs - pingMs) <= 2 * 60 * 1000) {
          activeNowNames.add(resolveStudentDisplayName(s.student_id, s.student?.full_name));
        }
      }
    });

    return Object.entries(map)
      .filter(([, info]) => info.totalMins > 0 || activeNowNames.has(info.name))
      .sort((a, b) => b[1].totalMins - a[1].totalMins);
  }, [liveSessions, currentStudyDayKey, session, profile, activeTimerTaskId, taskSeconds, members, leaderboard, approvedSessionMinsMap, submissions, tasks, taskSecondsById, liveTickNow]);

  const weeklyStudyChart = useMemo(() => {
    const base = new Date(`${currentStudyDayKey}T12:00:00Z`);
    const uid = session?.user?.id;
    return Array.from({ length: 7 }, (_, index) => {
      const day = new Date(base);
      day.setUTCDate(base.getUTCDate() - (6 - index));
      const key = day.toISOString().slice(0, 10);
      const minutes = liveSessions.reduce((sum, row) => {
        if (row.student_id !== uid) return sum;
        return sum + getSessionMinutesForStudyDay(row, key);
      }, 0);
      return { key, label: new Intl.DateTimeFormat("ar-EG", { weekday: "short", timeZone: "UTC" }).format(day), hours: minutes / 60 };
    });
  }, [liveSessions, session?.user?.id, currentStudyDayKey, liveTickNow]);

  const currentStudentFocusMinsToday = useMemo(() => {
    const uid = session?.user?.id;
    if (!uid) return 0;
    return todayStats.find(([id]) => id === uid)?.[1]?.totalMins || 0;
  }, [todayStats, session?.user?.id]);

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
    const rawPts = manualBonusPointsMap[studentId] ?? "";
    const ptsVal = Number(rawPts);
    const reasonVal = (manualBonusReasonMap[studentId] || "").trim();

    if (rawPts.trim() === "" || !Number.isInteger(ptsVal) || ptsVal === 0) {
      setMessage("من فضلك اكتبي عددًا صحيحًا غير صفر للنقاط (موجب للإضافة أو سالب للخصم).");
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
              ? { ...row, total_points: (Number(row.total_points) || 0) + ptsVal, includes_bonus: true }
              : row
          );
        }
        return [...prev, { student_id: studentId, student_name: studentName, total_points: ptsVal, includes_bonus: true }];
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
        const finalMins = Math.min(MAX_SINGLE_SESSION_MINUTES, Math.max(prevFocus, elapsedMins));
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
    if (!supabase || !session?.user?.id) {
      setMessage("يرجى التأكد من تسجيل الدخول أولاً.");
      return;
    }
    if (!camp?.id) {
      setMessage("لم يتم تحميل بيانات المعسكر بعد، اضغطي تحديث البيانات.");
      return;
    }
    if (timerActionBusy) return;

    setTimerActionBusy(true);
    try {
      if (activeTimerTaskId === taskId) {
        const saved = await finalizeExistingTimer(taskId, currentSpent);
        if (!saved) return;
        setMessage("تم إيقاف المؤقت وحفظ وقتك الفعلي بنجاح.");
        void refresh();
        return;
      }

      if (activeTimerTaskId && activeTimerTaskId !== taskId) {
        const prevTask = tasks.find(t => t.id === activeTimerTaskId);
        const saved = await finalizeExistingTimer(
          activeTimerTaskId,
          Number(prevTask?.time_spent) || 0,
          activeLiveSessionId
        );
        if (!saved) return;
      }

      const startedAt = Date.now();
      const startIso = new Date(startedAt).toISOString();
      const baseSeconds = taskSecondsById[taskId] ?? (Number(currentSpent) || 0) * 60;
      const activeTask = tasks.find(t => t.id === taskId);
      const studyDayStr = getStudyDayKey(new Date(startedAt));
      const optimisticId = `local-live-${session.user.id}-${startedAt}`;

      // Optimistic UI: the timer and room update immediately while the server creates the session.
      setActiveTimerTaskId(taskId);
      setActiveLiveSessionId(null);
      setTaskSeconds(baseSeconds);
      try {
        localStorage.setItem("qemma_active_task_timer", JSON.stringify({
          taskId,
          startedAt,
          baseSeconds,
          sessionId: null,
          studyDayKey: studyDayStr
        }));
      } catch (_e) {}

      setLiveSessions(prev => [
        {
          id: optimisticId,
          camp_id: camp.id,
          student_id: session.user.id,
          task_id: taskId,
          subject: activeTask?.subject || "مهمة شخصية",
          focus_minutes: 0,
          status: "active",
          started_at: startIso,
          ended_at: null,
          study_day: studyDayStr,
          last_ping_at: startIso,
          student: { full_name: profile?.full_name || "طالبة" }
        },
        ...prev.filter(row => !(row.student_id === session.user.id && row.status === "active"))
      ]);

      const { data: startData, error: startError } = await supabase.rpc(
        "start_camp_study_session",
        {
          p_camp_id: camp.id,
          p_task_id: taskId,
          p_subject: activeTask?.subject || "مهمة شخصية",
          p_session_note: `جاري المذاكرة الآن: ${activeTask?.title || "مهمة"}`
        }
      );

      if (startError) {
        setLiveSessions(prev => prev.filter(row => String(row.id) !== optimisticId));
        try { localStorage.removeItem("qemma_active_task_timer"); } catch (_e) {}
        setActiveTimerTaskId(null);
        setActiveLiveSessionId(null);
        setTaskSeconds(0);
        setMessage("تعذر تشغيل جلسة المذاكرة على الخادم: " + startError.message);
        return;
      }

      const startRow = Array.isArray(startData) ? startData[0] : startData;
      const createdSessionId = startRow?.session_id ? String(startRow.session_id) : "";
      const serverStartedAt = startRow?.started_at || startIso;
      const serverStartedMs = Date.parse(serverStartedAt);
      const effectiveStartedAt = Number.isFinite(serverStartedMs) ? serverStartedMs : startedAt;

      if (!createdSessionId) {
        setLiveSessions(prev => prev.filter(row => String(row.id) !== optimisticId));
        try { localStorage.removeItem("qemma_active_task_timer"); } catch (_e) {}
        setActiveTimerTaskId(null);
        setActiveLiveSessionId(null);
        setTaskSeconds(0);
        setMessage("الخادم لم يُرجع رقم جلسة صالحًا؛ لم يتم اعتماد تشغيل المؤقت.");
        return;
      }

      setActiveLiveSessionId(createdSessionId);
      const savedState = {
        taskId,
        startedAt: effectiveStartedAt,
        baseSeconds,
        sessionId: createdSessionId,
        studyDayKey: getStudyDayKey(new Date(effectiveStartedAt))
      };
      try { localStorage.setItem("qemma_active_task_timer", JSON.stringify(savedState)); } catch (_e) {}

      setLiveSessions(prev => prev.map(row =>
        String(row.id) === optimisticId
          ? {
              ...row,
              id: createdSessionId,
              started_at: serverStartedAt,
              last_ping_at: serverStartedAt,
              study_day: savedState.studyDayKey
            }
          : row
      ));
      setMessage("تم تشغيل مؤقت المذاكرة وحفظ الجلسة على الخادم.");

    } catch (err: any) {
      console.error("toggleTaskTimer error:", err);
      setMessage("حدث خطأ أثناء تشغيل المؤقت: " + (err?.message || "يرجى المحاولة مرة أخرى"));
    } finally {
      setTimerActionBusy(false);
    }
  }

  async function toggleQuickTaskComplete(taskRow: Row) {
    if (!supabase || !session || !taskRow?.id) return;
    const currentlyDone = isTaskCompletedRow(taskRow);
    if (currentlyDone) {
      await supabase
        .from("tasks")
        .update({ completed: false, proof_status: null })
        .eq("id", taskRow.id);
      setMessage("تمت إعادة فتح المهمة.");
      await refresh();
      return;
    }

    // إغلاق الجلسة والمؤقت فوراً إذا كانت المهمة تعمل الآن حتى يتوقف احتساب الوقت نهائياً
    if (activeTimerTaskId === taskRow.id) {
      const saved = await finalizeExistingTimer(
        taskRow.id,
        Number(taskRow.time_spent) || 0,
        activeLiveSessionId
      );
      if (!saved) return;
    }

    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from("tasks")
      .update({
        completed: true,
        proof_submitted_at: nowIso,
        proof_status: "completed"
      })
      .eq("id", taskRow.id);

    if (error) {
      setMessage("تعذر تحديث حالة المهمة: " + error.message);
      return;
    }

    setMessage("تم تعليم المهمة كمكتملة وإغلاق جلستها وإيقاف احتساب الوقت نهائياً.");
    await refresh();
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
      // إيقاف مؤقت المهمة فور إرسال إثبات إنجازها، قبل تحديث completed.
      // يمنع استمرار heartbeat في احتساب وقت بعد إنهاء المهمة.
      if (activeTimerTaskId === proofTask.id) {
        const saved = await finalizeExistingTimer(
          proofTask.id,
          Number(proofTask.time_spent) || 0,
          activeLiveSessionId
        );
        if (!saved) return;
      }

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
    const MAX_LIVE_AGE_MS = 5 * 60 * 60 * 1000;

    const getDayTotalForUid = (uid: string) => {
      return Number(todayStats.find(([id]) => id === uid)?.[1]?.totalMins) || 0;
    };

    if (activeTimerTaskId && session?.user?.id) {
      const uid = session.user.id;
      const ownActiveSession = liveSessions.find(row => String(row.id) === String(activeLiveSessionId) && row.status === "active" && !row.ended_at);
      const curMins = ownActiveSession ? getSessionApprovedMinutes(ownActiveSession) : 0;
      activeMap.set(uid, {
        id: uid,
        name: profile?.full_name || "أنتِ",
        currentSessionMins: curMins,
        totalDayMins: getDayTotalForUid(uid)
      });
    }

    liveSessions.forEach(s => {
      const uid = s.student_id;
      if (!uid || activeMap.has(uid)) return;

      const hasExplicitEnded = Boolean(s.ended_at) || s.status === "completed" || s.status === "paused";
      if (hasExplicitEnded || s.status !== "active") return;

      const startedAtMs = s.started_at ? new Date(s.started_at).getTime() : 0;
      if (!startedAtMs || Number.isNaN(startedAtMs)) return;

      const pingMs = s.last_ping_at ? new Date(s.last_ping_at).getTime() : startedAtMs;
      const nowMs = getAuthoritativeNow().getTime();
      const ageMs = nowMs - startedAtMs;
      if (ageMs < 0 || ageMs > MAX_LIVE_AGE_MS || nowMs - pingMs > 2 * 60 * 1000) return;

      const curMins = getSessionApprovedMinutes(s);
      const resolvedName = resolveStudentDisplayName(uid, s.student?.full_name);

      activeMap.set(uid, {
        id: uid,
        name: resolvedName,
        currentSessionMins: curMins,
        totalDayMins: getDayTotalForUid(uid)
      });
    });

    return Array.from(activeMap.values());
  }, [liveSessions, activeTimerTaskId, activeLiveSessionId, session, profile, todayStats, liveTickNow]);

  const smartAnalytics = useMemo(() => {
    return members.map(m => {
      const membershipId = m.id;
      const membershipStatus = m.status;
      const studentId = m.student_id;
      const studentName = m.student?.full_name || "طالبة";
      const approvedCount = submissions.filter(s => s.student_id === studentId && s.status === "approved").length;
      const lbRow = leaderboard.find((r: any) => r.student_id === studentId);
      const lbPts = Number(lbRow?.total_points) || 0;
      const bonusPts = Number(bonusPointsByStudent[studentId]) || 0;
      const studentPoints = lbRow?.includes_bonus ? Math.max(lbPts, bonusPts) : (lbPts + bonusPts);
      const activeSession = liveSessions.find(s => s.student_id === studentId);

      return { membershipId, membershipStatus, studentId, studentName, approvedCount, studentPoints, activeSession };
    }).sort((a, b) => b.studentPoints - a.studentPoints);
  }, [members, submissions, leaderboard, liveSessions, bonusPointsByStudent]);

  const doctorOverview = useMemo(() => {
    const active = members.filter(m => m.status === "active");
    const todayActiveIds = new Set(todayStats.map(([uid, stats]) => stats.totalMins > 0 ? uid : "").filter(Boolean));
    const totalSessionMinutes = liveSessions.reduce((sum, row) => sum + getSessionApprovedMinutes(row), 0);
    const completedTasks = tasks.filter(row => isTaskCompletedRow(row)).length;
    const totalTasks = tasks.length;
    const pendingProofs = submissions.filter(row => row.status === "submitted" || row.status === "pending").length;
    return {
      activeStudents: active.length,
      studyingNow: currentlyStudying.length,
      studiedToday: active.filter(m => todayActiveIds.has(m.student_id)).length,
      sessionHours: Math.round(totalSessionMinutes / 60 * 10) / 10,
      averageHours: active.length ? Math.round((totalSessionMinutes / active.length / 60) * 10) / 10 : 0,
      teamPoints: leaderboard.reduce((sum: number, row: any) => sum + (Number(row.total_points) || 0), 0),
      taskCompletion: totalTasks ? Math.round(completedTasks / totalTasks * 100) : 0,
      completedTasks,
      totalTasks,
      pendingProofs,
    };
  }, [members, todayStats, liveSessions, tasks, submissions, leaderboard, currentlyStudying, approvedSessionMinsMap, approvedTaskHoursMap, taskSecondsById, liveTickNow]);

  const filteredDoctorStudents = useMemo(() => {
    const q = doctorStudentSearch.trim().toLocaleLowerCase("ar");
    if (!q) return smartAnalytics;
    return smartAnalytics.filter(st => st.studentName.toLocaleLowerCase("ar").includes(q));
  }, [smartAnalytics, doctorStudentSearch]);

  const subjectProgress = useMemo(() => {
    const myTasks = tasks.filter(t => t.student_id === session?.user?.id || !t.student_id);
    const map: Record<string, { total: number; completed: number; totalMins: number; lastStudiedAt: string | null }> = {};

    AVAILABLE_SUBJECTS.forEach(sub => {
      map[sub] = { total: 0, completed: 0, totalMins: 0, lastStudiedAt: null };
    });

    myTasks.forEach(t => {
      const sub = t.subject || "القرآن الكريم";
      if (!map[sub]) map[sub] = { total: 0, completed: 0, totalMins: 0, lastStudiedAt: null };
      map[sub].total += 1;
      const subObj = submissions.find(s => s.task_id === t.id);
      const isDone = Boolean(t.completed) || subObj?.status === "approved" || subObj?.status === "submitted";
      if (isDone) {
        map[sub].completed += 1;
      }
    });

    liveSessions.forEach(row => {
      if (row.student_id !== session?.user?.id) return;
      const subject = row.subject || "القرآن الكريم";
      if (!map[subject]) map[subject] = { total: 0, completed: 0, totalMins: 0, lastStudiedAt: null };
      map[subject].totalMins += getSessionApprovedMinutes(row);
      const activityAt = row.ended_at || row.last_ping_at || row.started_at || null;
      if (activityAt && (!map[subject].lastStudiedAt || Date.parse(activityAt) > Date.parse(map[subject].lastStudiedAt!))) {
        map[subject].lastStudiedAt = activityAt;
      }
    });

    return AVAILABLE_SUBJECTS.map(sub => {
      const data = map[sub];
      const percent = data.total > 0 ? Math.round((data.completed / data.total) * 100) : 0;
      return { subject: sub, ...data, percent };
    });
  }, [tasks, submissions, session, liveSessions, liveTickNow]);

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
      const sessionMinutesInWeek = getSessionMinutesForStudyDayRange(s, minWeekStudyDay, currentStudyDayKey);
      if (sessionMinutesInWeek <= 0) return;
      const uid = s.student_id;
      if (!uid) return;
      const displayName = resolveStudentDisplayName(uid, s.student?.full_name);
      const mins = sessionMinutesInWeek;
      if (!map[uid]) {
        map[uid] = { name: displayName, totalMins: 0 };
      } else if ((map[uid].name === "طالبة" || map[uid].name === "طالب") && displayName !== "طالبة") {
        map[uid].name = displayName;
      }
      map[uid].totalMins += Math.min(MAX_SINGLE_SESSION_MINUTES, mins);
    });
    leaderboard.forEach((row: any) => {
      const uid = row?.student_id;
      if (uid && !map[uid]) map[uid] = { name: resolveStudentDisplayName(uid, row?.student_name), totalMins: 0 };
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
  }, [liveSessions, todayStats, members, leaderboard, session?.user?.id, profile?.full_name, approvedSessionMinsMap, tasks, submissions, currentStudyDayKey, liveTickNow]);

  const monthlyHonorStats = useMemo(() => {
    const currentStudyMonth = currentStudyDayKey.slice(0, 7);
    const map: Record<string, { name: string; totalMins: number }> = {};
    const seenIds = new Set<string>();
    liveSessions.forEach(s => {
      if (s.id && seenIds.has(s.id)) return;
      if (s.id) seenIds.add(s.id);
      const monthStartKey = `${currentStudyMonth}-01`;
      const sessionMinutesInMonth = getSessionMinutesForStudyDayRange(s, monthStartKey, currentStudyDayKey);
      if (sessionMinutesInMonth <= 0) return;
      const uid = s.student_id;
      if (!uid) return;
      const displayName = resolveStudentDisplayName(uid, s.student?.full_name);
      const mins = sessionMinutesInMonth;
      if (!map[uid]) {
        map[uid] = { name: displayName, totalMins: 0 };
      } else if ((map[uid].name === "طالبة" || map[uid].name === "طالب") && displayName !== "طالبة") {
        map[uid].name = displayName;
      }
      map[uid].totalMins += Math.min(MAX_SINGLE_SESSION_MINUTES, mins);
    });
    leaderboard.forEach((row: any) => {
      const uid = row?.student_id;
      if (uid && !map[uid]) map[uid] = { name: resolveStudentDisplayName(uid, row?.student_name), totalMins: 0 };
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
  }, [liveSessions, todayStats, members, leaderboard, session?.user?.id, profile?.full_name, approvedSessionMinsMap, tasks, submissions, currentStudyDayKey, liveTickNow]);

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

    // Include every active camp member, even before their first approved study session,
    // so the challenge leaderboard always shows the full participant list.
    members.forEach((member: any) => {
      const uid = member?.student_id;
      if (uid) ensureEntry(uid, member?.student?.full_name);
    });
    leaderboard.forEach((row: any) => {
      const uid = row?.student_id;
      if (uid) ensureEntry(uid, row?.student_name || row?.full_name);
    });

    const seenChallengeSessionIds = new Set<string>();
    const approvedSessionMinsByStudent: Record<string, number> = {};
    liveSessions.forEach(s => {
      const sessionMinutesInChallenge = getSessionMinutesForStudyDayRange(s, challenge100StartKey, currentStudyDayKey);
      if (sessionMinutesInChallenge <= 0) return;

      const uid = s.student_id;
      if (!uid) return;
      if (s.id && seenChallengeSessionIds.has(s.id)) return;
      if (s.id) seenChallengeSessionIds.add(s.id);

      const safeMins = Math.max(0, Math.floor(sessionMinutesInChallenge));
      ensureEntry(uid, s.student?.full_name);
      approvedSessionMinsByStudent[uid] = (approvedSessionMinsByStudent[uid] || 0) + safeMins;
    });

    // التحدي يعتمد على جلسات المذاكرة المسجلة فقط؛ لا نستخدم time_spent التراكمي للمهمة
    // لأنه قد يجمع دقائق أيام مختلفة أو يتكرر مع جلسات المذاكرة.

    // دمج ساعات اليوم الفعلية في حساب تحدي الـ 100 ساعة لضمان ظهور ساعات اليوم فوراً في التحدي
    const todayMapByUid: Record<string, number> = {};
    todayStats.forEach(([uid, info]) => {
      todayMapByUid[uid] = info.totalMins || 0;
    });

    const allTrackedUids = new Set([
      ...Object.keys(approvedSessionMinsByStudent),
      ...Object.keys(todayMapByUid)
    ]);
    allTrackedUids.forEach(uid => {
      const entry = ensureEntry(uid);
      if (entry) {
        const baseTracked = approvedSessionMinsByStudent[uid] || 0;
        // نضمن أن إجمالي التحدي لا يقل أبداً عن ساعات اليوم الفعلية المسجلة
        entry.totalMins = Math.max(baseTracked, todayMapByUid[uid] || 0);
      }
    });

    const todayMinsByStudent: Record<string, number> = {};
    todayStats.forEach(([uid, info]) => {
      todayMinsByStudent[uid] = info.totalMins || 0;
    });

    const pointsByStudent: Record<string, number> = {};
    leaderboard.forEach((row: any) => {
      const uid = row?.student_id;
      if (!uid) return;
      const pts = Number(row?.total_points ?? row?.rpc_points ?? 0) || 0;
      const extra = Number(bonusPointsByStudent[uid]) || 0;
      pointsByStudent[uid] = row?.includes_bonus ? Math.max(pointsByStudent[uid] || 0, pts, extra) : (pts + extra);
    });
    Object.entries(bonusPointsByStudent).forEach(([uid, bPts]) => {
      if (!(uid in pointsByStudent)) {
        pointsByStudent[uid] = Number(bPts) || 0;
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
          reached100,
          todayStudyDayMinutes: todayMinsByStudent[uid] || 0,
          cumulativePoints: pointsByStudent[uid] || 0,
        };
      })
      .sort((a, b) => {
        if (b.totalMins !== a.totalMins) return b.totalMins - a.totalMins;
        return (b.cumulativePoints || 0) - (a.cumulativePoints || 0);
      })
      .map((item, idx) => ({
        ...item,
        rankPosition: idx + 1,
      }));

    const autoBreaker = ranked.find(r => r.reached100)?.studentId || "";
    const effectiveBreakerId = firstBreakerStudentId || autoBreaker;
    const breakerEntry = ranked.find(r => r.studentId === effectiveBreakerId);

    const currentUid = session?.user?.id || profile?.id || "";
    const myRankIndex = currentUid ? ranked.findIndex(r => r.studentId === currentUid) : -1;
    const myRankedEntry = myRankIndex >= 0 ? ranked[myRankIndex] : null;
    const myMins = currentUid
      ? (myRankedEntry ? myRankedEntry.totalMins : (minutesByStudent[currentUid]?.totalMins || 0))
      : 0;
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
      expectedHoursByToday: (expectedMinsByToday / 60).toFixed(1),
      myRankPosition: myRankIndex >= 0 ? myRankIndex + 1 : undefined,
      myTodayStudyDayMinutes: currentUid ? (todayMinsByStudent[currentUid] || 0) : 0,
      myCumulativePoints: currentUid ? (pointsByStudent[currentUid] || 0) : 0,
    };
  }, [challenge100StartKey, currentStudyDayKey, members, leaderboard, session?.user?.id, profile?.full_name, liveSessions, tasks, firstBreakerStudentId, approvedSessionMinsMap, approvedTaskHoursMap, submissions, todayStats, liveTickNow]);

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

  const complianceRatePct = useMemo(() => {
    const total = myTodayTasks.length + myCompletedTasksCount;
    if (total === 0) return 100;
    return Math.min(100, Math.round((myCompletedTasksCount / total) * 100));
  }, [myTodayTasks.length, myCompletedTasksCount]);

  return (
    <main
      className="appShell"
      style={{
        background: `radial-gradient(circle at top right, rgba(16, 185, 129, 0.14), transparent 45%), linear-gradient(180deg, ${THEME.bgMain}, #050d0a)`,
        color: THEME.textPrimary,
        minHeight: "100vh"
      }}
    >
      <style>{`
        .mobileBottomNav { display: none; }
        @media (max-width: 900px) {
          html, body { max-width: 100%; overflow-x: hidden; }
          main.appShell { display: block !important; width: 100%; min-width: 0; }
          main.appShell > .sidebar { display: none !important; }
          main.appShell > .content {
            display: block !important;
            width: 100% !important;
            max-width: 100% !important;
            min-width: 0 !important;
            margin: 0 !important;
            padding: 14px 12px calc(104px + env(safe-area-inset-bottom)) !important;
            box-sizing: border-box !important;
          }
          main.appShell .pageHead { gap: 10px; flex-wrap: wrap; }
          main.appShell .pageHead h1 { font-size: clamp(1.15rem, 5vw, 1.65rem); line-height: 1.5; }
          .mobileBottomNav {
            display: flex !important;
            position: fixed;
            z-index: 9999;
            right: 0;
            left: 0;
            bottom: 0;
            width: 100%;
            max-width: 100%;
            box-sizing: border-box;
            gap: 7px;
            padding: 9px 10px calc(9px + env(safe-area-inset-bottom));
            overflow-x: auto;
            overflow-y: hidden;
            white-space: nowrap;
            direction: rtl;
            background: rgba(7, 18, 14, 0.97);
            border-top: 1px solid #1e4235;
            box-shadow: 0 -8px 24px rgba(0,0,0,0.28);
            -webkit-overflow-scrolling: touch;
            scrollbar-width: thin;
          }
          .mobileBottomNav button {
            flex: 0 0 auto;
            min-height: 43px;
            padding: 9px 13px;
            border: 1px solid #1e4235;
            border-radius: 12px;
            background: #0b1a15;
            color: #a7f3d0;
            font: inherit;
            font-size: 0.82rem;
            font-weight: 700;
            white-space: nowrap;
            cursor: pointer;
            touch-action: manipulation;
          }
          .mobileBottomNav button.mobileNavActive {
            background: rgba(16, 185, 129, 0.24);
            color: #ffffff;
            border-color: #fbbf24;
            box-shadow: inset 0 -2px 0 #fbbf24;
          }
        }
      `}</style>
      {!supabase ? (
        <section className="auth card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
          <h1>ربط المنصة مطلوب</h1>
        </section>
      ) : !session ? (
        <section className="auth card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
          <div className="eyebrow" style={{ color: THEME.gold }}>منصة تيم متابعة دكتور عمر جمال</div>
          <h1 style={{ color: THEME.textPrimary }}>كل يوم فرصة<br /><em style={{ color: THEME.emeraldBright }}>لإنجاز جديد.</em></h1>
          <div className="switch">
            <button
              type="button"
              className={mode === "login" ? "chosen" : ""}
              style={{
                background: mode === "login" ? THEME.emeraldDark : THEME.bgCardAlt,
                color: "#ffffff",
                border: `1px solid ${mode === "login" ? THEME.emeraldBright : THEME.border}`
              }}
              onClick={() => setMode("login")}
            >
              دخول
            </button>
            <button
              type="button"
              className={mode === "signup" ? "chosen" : ""}
              style={{
                background: mode === "signup" ? THEME.emeraldDark : THEME.bgCardAlt,
                color: "#ffffff",
                border: `1px solid ${mode === "signup" ? THEME.emeraldBright : THEME.border}`
              }}
              onClick={() => setMode("signup")}
            >
              حساب جديد
            </button>
          </div>
          <form onSubmit={authSubmit} className="form">
            {mode === "signup" && (
              <label style={{ color: THEME.textSecondary }}>
                الاسم
                <input
                  value={name}
                  onChange={e => setName(e.target.value)}
                  required
                  style={{ background: THEME.bgMain, color: "#ffffff", border: `1px solid ${THEME.border}` }}
                />
              </label>
            )}
            <label style={{ color: THEME.textSecondary }}>
              البريد الإلكتروني
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
                style={{ background: THEME.bgMain, color: "#ffffff", border: `1px solid ${THEME.border}` }}
              />
            </label>
            <label style={{ color: THEME.textSecondary }}>
              كلمة المرور
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                minLength={6}
                style={{ background: THEME.bgMain, color: "#ffffff", border: `1px solid ${THEME.border}` }}
              />
            </label>
            <button
              className="primary"
              disabled={busy}
              style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}
            >
              {busy ? "جارٍ..." : "تنفيذ"}
            </button>
          </form>
          {message && <Notice onDismiss={() => setMessage("")}>{message}</Notice>}
        </section>
      ) : loading ? (
        <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
          <p>جارٍ التحميل...</p>
        </section>
      ) : !profile ? (
        <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
          <h2>الحساب غير مكتمل</h2>
          <button type="button" onClick={logout}>خروج</button>
        </section>
      ) : (
        <>
          <aside
            className="sidebar"
            style={{
              background: THEME.bgSidebar,
              borderLeft: `1px solid ${THEME.border}`,
              color: THEME.textPrimary
            }}
          >
            <Brand />
            <div className="userbox" style={{ background: THEME.bgCard, border: `1px solid ${THEME.border}` }}>
              <div className="avatar" style={{ background: THEME.emeraldDark, color: THEME.gold, border: `1px solid ${THEME.gold}` }}>
                {profile.full_name?.slice(0, 1) || "م"}
              </div>
              <div>
                <b style={{ color: "#ffffff" }}>{profile.full_name}</b>
                <small style={{ color: THEME.textMuted }}>{isDoctor ? "إدارة المنصة" : "طالبة مجتهدة"}</small>
              </div>
            </div>
            {!isDoctor && (
              <div
                style={{
                  background: `linear-gradient(135deg, ${THEME.emeraldSoft}, ${THEME.goldSoft})`,
                  border: `1px solid ${THEME.gold}`,
                  borderRadius: "12px",
                  padding: "12px",
                  margin: "10px 0",
                  textAlign: "center"
                }}
              >
                <div style={{ fontSize: "2rem" }}>{levelInfo.stage}</div>
                <div style={{ fontSize: "0.82rem", fontWeight: "bold", color: THEME.gold }}>{levelInfo.title}</div>
                <div style={{ fontSize: "0.76rem", color: THEME.textSecondary }}>إجمالي النقاط التراكمية: {totalPoints}</div>
              </div>
            )}
            <nav>
              {(isDoctor ? [
                ["home", "الرئيسية"],
                ["doctor_ai", "لوحة الـ AI (جداول وتقارير)"],
                ["daily_report", "إرسال تقرير اليوم للطالبة 📋"],
                ["student_files", "ملفات الطلاب 📁"],
                ["points_approval", "اعتماد النقاط ⭐"],
                ["challenge_100", "تحدي 100 ساعة (12 يوم) ⚡"],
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
                ["competitions", "الأسبوع والشهر ولوحة الشرف"],
                ["notifications", "الإشعارات"],
                ["profile", "ملفي الشخصي"]
              ]).map(([id, label]) => {
                const isSelected = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    className={isSelected ? "navActive" : ""}
                    style={{
                      background: isSelected ? THEME.emeraldSoft : "transparent",
                      color: isSelected ? "#ffffff" : THEME.textSecondary,
                      borderRight: isSelected ? `3px solid ${THEME.gold}` : "3px solid transparent",
                      fontWeight: isSelected ? "bold" : "normal"
                    }}
                    onClick={() => setTab(id)}
                  >
                    {label}
                  </button>
                );
              })}
            </nav>
            <div style={{ display: "flex", flexDirection: "column", gap: "5px", marginTop: "auto" }}>
              <button type="button" className="logout" onClick={logout}>تسجيل الخروج</button>
            </div>
          </aside>

          <nav className="mobileBottomNav" aria-label="قائمة أقسام المنصة">
            {(isDoctor ? [
              ["home", "الرئيسية"],
              ["doctor_ai", "لوحة AI"],
              ["daily_report", "تقرير اليوم"],
              ["student_files", "ملفات الطلاب"],
              ["points_approval", "اعتماد النقاط"],
              ["challenge_100", "تحدي 100 ساعة"],
              ["doctor_inbox", "الرسائل"],
              ["requests", "طلبات الانضمام"],
              ["reviews", "مراجعة الإنجاز"],
              ["live_room", "غرفة المذاكرة"],
              ["discussions", "المناقشات"],
              ["competitions", "لوحة الشرف"],
              ["announcements", "الإعلانات"]
            ] : [
              ["home", "الرئيسية"],
              ["tasks", "جدول المهام"],
              ["subject_progress", "تقدم المواد"],
              ["submission", "إثبات الإنجاز"],
              ["today_tomorrow_plan", "إنجاز اليوم"],
              ["analytics_dashboard", "تقارير الأداء"],
              ["backlog_plan", "التراكمات"],
              ["ibadah", "جدول العبادات"],
              ["live_room", "غرفة المذاكرة"],
              ["discussions", "المناقشات"],
              ["reports", "تقارير الأداء"],
              ["challenge_100", "تحدي 100 ساعة"],
              ["competitions", "لوحة الشرف"],
              ["notifications", "الإشعارات"],
              ["profile", "ملفي الشخصي"]
            ]).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={tab === id ? "mobileNavActive" : ""}
                aria-current={tab === id ? "page" : undefined}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </nav>

          <section className="content">
            <header
              className="pageHead"
              style={{
                borderBottom: `2px solid ${THEME.border}`,
                paddingBottom: "15px",
                marginBottom: "20px"
              }}
            >
              <div>
                <div className="eyebrow" style={{ color: THEME.gold, fontWeight: "bold" }}>منصة تيم متابعة دكتور عمر جمال</div>
                <h1 style={{ color: "#ffffff" }}>
                  {isDoctor ? "لوحة متابعة وإدارة المنصة الاحترافية" : "لوحة الطالبة — متابعة الإنجاز والتركيز"}
                </h1>
                <p className="muted" style={{ color: THEME.textMuted }}>{camp?.name || "المنصة"} · {today()}</p>
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                <button
                  type="button"
                  className="soft"
                  style={{ background: THEME.bgCardAlt, color: "#ffffff", border: `1px solid ${THEME.border}` }}
                  onClick={refresh}
                >
                  تحديث البيانات
                </button>
              </div>
            </header>

            {message && <Notice onDismiss={() => setMessage("")}>{message}</Notice>}

            {!camp ? (
              <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
                <h2>لم يتم إنشاء المنصة بعد</h2>
              </section>
            ) : !isDoctor && !activeMember ? (
              <section className="card pendingCard" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.borderGold}` }}>
                <div className="bigIcon">⌛</div>
                <h2>{pending ? "طلبكِ قيد المراجعة من الإدارة" : "أهلاً بكِ في منصة تيم متابعة دكتور عمر جمال"}</h2>
                {!pending && (
                  <button
                    type="button"
                    className="primary"
                    style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}
                    onClick={applyToCamp}
                  >
                    إرسال طلب الانضمام للمنصة
                  </button>
                )}
              </section>
            ) : (
              <>
                {tab === "home" && (
                  <>
                    <div
                      className="card"
                      style={{
                        background: `linear-gradient(135deg, ${THEME.bgCard}, ${THEME.emeraldDark})`,
                        border: `1px solid ${THEME.gold}`,
                        borderRadius: "18px",
                        padding: "20px",
                        color: "#ffffff",
                        marginBottom: "18px",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: "12px"
                      }}
                    >
                      <div>
                        <span
                          style={{
                            background: THEME.goldSoft,
                            color: THEME.gold,
                            padding: "3px 12px",
                            borderRadius: "20px",
                            fontSize: "0.78rem",
                            fontWeight: "bold",
                            border: `1px solid ${THEME.borderGold}`
                          }}
                        >
                          {isDoctor ? "واجهة الدكتور — متابعة التيم" : "واجهة الطالبة — التركيز والالتزام"}
                        </span>
                        <h2 style={{ margin: "8px 0 4px", color: "#ffffff", fontSize: "1.25rem" }}>
                          {isDoctor
                            ? `مرحباً د. عمر جمال — متابعة شاملة لأداء ${members.length} طالبة`
                            : `مرحباً يا ${profile.full_name} — معاً نحو القمة والالتزام اليومي`}
                        </h2>
                        <p style={{ margin: 0, fontSize: "0.86rem", color: THEME.textSecondary }}>
                          {isDoctor
                            ? "راقب المهام والرسائل والطلبات والوقت المسجل لحظة بلحظة."
                            : `نسبة التزامك الحالية: ${complianceRatePct}% · ${levelInfo.title}`}
                        </p>
                      </div>
                      {!isDoctor && (
                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className="soft small"
                            style={{ background: THEME.bgCard, color: THEME.gold, border: `1px solid ${THEME.gold}` }}
                            onClick={() => setTab("today_tomorrow_plan")}
                          >
                            إنجاز اليوم وخطة الغد
                          </button>
                          <button
                            type="button"
                            className="soft small"
                            style={{ background: THEME.bgCard, color: THEME.emeraldBright, border: `1px solid ${THEME.emerald}` }}
                            onClick={() => setTab("challenge_100")}
                          >
                            تحدي 100 ساعة
                          </button>
                        </div>
                      )}
                    </div>

                    {isDoctor && (
                      <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}`, borderRadius: "18px", padding: "20px", marginBottom: "18px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "16px" }}>
                          <div>
                            <h2 style={{ color: THEME.emeraldBright, margin: 0 }}>لوحة متابعة الطلاب العامة</h2>
                            <p style={{ color: THEME.textMuted, margin: "5px 0 0", fontSize: "0.86rem" }}>ملخص مباشر لأداء التيم وساعات التركيز والإنجاز.</p>
                          </div>
                          <button type="button" className="primary small" style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold" }} onClick={() => { void refresh(); }}>تحديث البيانات</button>
                        </div>
                        <div className="doctor-overview-grid">
                          {[
                            ["إجمالي الطلاب", doctorOverview.activeStudents, "عضويات نشطة في التيم", "♙"],
                            ["بيذاكروا الآن", doctorOverview.studyingNow, "جلسات نشطة حاليًا", "⏱"],
                            ["ذاكروا اليوم", doctorOverview.studiedToday, "وفق وقت اليوم الفعلي", "◷"],
                            ["إجمالي ساعات التركيز", doctorOverview.sessionHours, "كل الجلسات المسجلة", "⌛"],
                            ["متوسط ساعات الطالب", doctorOverview.averageHours, "مقارنة بإجمالي الطلاب", "◴"],
                            ["إجمالي نقاط التيم", doctorOverview.teamPoints, "النقاط التراكمية", "⭐"],
                            ["إنجاز المهام", `${doctorOverview.taskCompletion}%`, `${doctorOverview.completedTasks} من ${doctorOverview.totalTasks} مهمة`, "✓"],
                            ["إثباتات تنتظر المراجعة", doctorOverview.pendingProofs, "تسليمات قيد المراجعة", "▣"],
                          ].map(([label, value, note, icon]) => (
                            <div className="doctor-overview-tile" key={String(label)}>
                              <span className="doctor-overview-icon">{icon}</span>
                              <span className="doctor-overview-label">{label}</span>
                              <strong>{value}</strong>
                              <small>{note}</small>
                            </div>
                          ))}
                        </div>
                        <div className="analytics-chart-card doctor-chart-card" style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, marginTop: "16px" }}>
                          <div className="analytics-chart-heading">
                            <div><span className="analytics-kicker" style={{ color: THEME.gold }}>متابعة أسبوعية</span><h3>ساعات التركيز حسب الطالب</h3><p>مجموع الساعات المسجلة خلال آخر سبعة أيام.</p></div>
                            <span className="analytics-chart-total">{weeklyHonorStats.length} <small>طالب</small></span>
                          </div>
                          <div className="doctor-bars">
                            {weeklyHonorStats.slice(0, 8).map(st => {
                              const max = Math.max(1, ...weeklyHonorStats.map(item => item[1].totalMins));
                              const width = Math.max(2, (st[1].totalMins / max) * 100);
                              return (
                                <div className="doctor-bar-row" key={st[0]}>
                                  <span title={st[1].name}>{st[1].name}</span>
                                  <div><i style={{ width: `${width}%`, background: THEME.emerald }} /></div>
                                  <b>{(st[1].totalMins / 60).toFixed(1)} س</b>
                                </div>
                              );
                            })}
                            {weeklyHonorStats.length === 0 && <p className="analytics-empty">لا توجد ساعات مسجلة خلال الأسبوع حتى الآن.</p>}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "14px" }}>
                          <button type="button" className="soft small" style={{ background: THEME.bgMain, color: THEME.emeraldBright, border: `1px solid ${THEME.border}` }} onClick={() => setTab("student_files")}>فتح ملفات الطلاب</button>
                          <button type="button" className="soft small" style={{ background: THEME.bgMain, color: THEME.gold, border: `1px solid ${THEME.border}` }} onClick={() => setTab("points_approval")}>اعتماد النقاط</button>
                          <button type="button" className="soft small" style={{ background: THEME.bgMain, color: THEME.emeraldBright, border: `1px solid ${THEME.border}` }} onClick={() => setTab("live_room")}>غرفة المذاكرة الآن</button>
                        </div>
                      </section>
                    )}

                    {!isDoctor && (
                      <div
                        className="card"
                        style={{
                          background: THEME.bgCard,
                          border: `1px solid ${THEME.emerald}`,
                          borderRadius: "18px",
                          padding: "20px",
                          color: THEME.textPrimary,
                          marginBottom: "18px"
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "12px" }}>
                          <div>
                            <span style={{ background: THEME.emeraldSoft, color: THEME.emeraldBright, padding: "3px 10px", borderRadius: "20px", fontSize: "0.78rem", fontWeight: "bold" }}>
                              متابعة إنجاز مهام اليوم
                            </span>
                            <h2 style={{ margin: "6px 0 0", color: "#ffffff", fontSize: "1.18rem" }}>
                              خلصتِ مهامك النهاردة؟
                            </h2>
                          </div>
                          <span style={{ fontSize: "0.84rem", color: THEME.textMuted }}>
                            المهام المكتملة: <b style={{ color: THEME.gold }}>{myCompletedTasksCount}</b>
                          </span>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: "10px", marginBottom: "12px" }}>
                          {[
                            { id: "all_done", label: "✅ خلصتها كلها" },
                            { id: "partial", label: "⚡ خلصت جزء منها" },
                            { id: "not_started", label: "🕒 ما خلصتش حاجة من المهام" }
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
                                  border: selected ? `2px solid ${THEME.gold}` : `1px solid ${THEME.border}`,
                                  background: selected ? THEME.emeraldDark : THEME.bgCardAlt,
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
                          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center", paddingTop: "10px", borderTop: `1px solid ${THEME.border}` }}>
                            <input
                              value={dailyCheckinNote}
                              onChange={e => setDailyCheckinNote(e.target.value)}
                              placeholder="اكتبي ملاحظة مختصرة للدكتور (اختياري)..."
                              style={{ flex: 1, minWidth: "200px", background: THEME.bgMain, color: "#ffffff", border: `1px solid ${THEME.border}`, borderRadius: "10px", padding: "9px 12px" }}
                            />
                            <button
                              type="button"
                              className="primary small"
                              style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold", padding: "10px 20px" }}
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
                          background: THEME.bgCard,
                          color: THEME.textPrimary,
                          border: `1px solid ${THEME.border}`,
                          borderRadius: "18px",
                          padding: "20px",
                          marginTop: "18px"
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "14px" }}>
                          <div>
                            <h3 style={{ margin: 0, color: THEME.emeraldBright, fontSize: "1.12rem" }}>مهام اليوم التفاعلية</h3>
                            <p style={{ margin: "4px 0 0", fontSize: "0.84rem", color: THEME.textMuted }}>
                              تحديث فوري لحالة إنجاز المهام في قاعدة البيانات ولوحة الدكتور والرسوم البيانية.
                            </p>
                          </div>
                          <button
                            type="button"
                            className="soft small"
                            style={{ background: THEME.bgCardAlt, color: "#ffffff", border: `1px solid ${THEME.border}` }}
                            onClick={() => setTab("tasks")}
                          >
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
                                    background: THEME.bgCardAlt,
                                    border: done ? `1px solid ${THEME.emerald}` : `1px solid ${THEME.border}`,
                                    borderRadius: "12px",
                                    padding: "12px 16px"
                                  }}
                                >
                                  <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                                    <button
                                      type="button"
                                      onClick={() => void toggleQuickTaskComplete(t)}
                                      aria-label={done ? "مكتملة" : "تعليم المهمة كمكتملة وإغلاق الجلسة"}
                                      style={{
                                        width: "26px",
                                        height: "26px",
                                        borderRadius: "999px",
                                        border: done ? `2px solid ${THEME.emeraldBright}` : `2px solid ${THEME.gold}`,
                                        background: done ? THEME.emerald : "transparent",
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
                                      <b style={{ color: done ? THEME.textMuted : "#ffffff", textDecoration: done ? "line-through" : "none" }}>
                                        {t.title}
                                      </b>
                                      <div style={{ fontSize: "0.8rem", color: THEME.textMuted }}>
                                        {t.subject || "عام"} · المسجل: <b style={{ color: THEME.gold }}>{formatDurationHoursMins(getTaskRecordedMinutes(t))}</b>
                                      </div>
                                    </div>
                                  </div>

                                  <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                                    <button
                                      type="button"
                                      className={isRunning ? "danger small" : "soft small"}
                                      style={!isRunning ? { background: THEME.bgMain, color: "#ffffff", border: `1px solid ${THEME.border}` } : undefined}
                                      onClick={() => toggleTaskTimer(t.id, t.time_spent)}
                                    >
                                      {isRunning ? `إيقاف (${formatClockFromSeconds(taskSeconds)})` : "تشغيل المؤقت"}
                                    </button>
                                    {!done && (
                                      <button
                                        type="button"
                                        className="primary small"
                                        style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}
                                        onClick={() => openProofModal(t)}
                                      >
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
                        <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
                          <h3 style={{ color: THEME.emeraldBright }}>طلبات الانضمام المعلقة</h3>
                          <b className="number" style={{ color: THEME.gold }}>{members.filter(m => m.status === "pending").length}</b>
                          <button type="button" className="textBtn" style={{ color: THEME.emeraldBright }} onClick={() => setTab("requests")}>مراجعة الطلبات</button>
                        </section>
                        <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
                          <h3 style={{ color: THEME.emeraldBright }}>صندوق رسائل وتقارير الطلاب</h3>
                          <b className="number" style={{ color: THEME.gold }}>{studentNotes.filter(n => !archivedNoteIds.includes(n.id)).length}</b>
                          <button type="button" className="textBtn" style={{ color: THEME.emeraldBright }} onClick={() => setTab("doctor_inbox")}>فتح الصندوق</button>
                        </section>
                      </div>
                    )}
                  </>
                )}

                {tab === "subject_progress" && !isDoctor && (
                  <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}`, borderRadius: "20px", padding: "24px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "22px" }}>
                      <span style={{ fontSize: "2rem" }}>📚</span>
                      <div>
                        <h2 style={{ color: THEME.emeraldBright, margin: 0, fontSize: "1.4rem" }}>تقدم المواد الدراسية (تراكمي وثابت)</h2>
                        <p style={{ margin: "4px 0 0", fontSize: "0.88rem", color: THEME.textMuted }}>
                          نسب الإنجاز والساعات تراكمية وثابتة لجميع المواد العلمية والأدبية والشرعية واللغات دون تصفير تلقائي.
                        </p>
                      </div>
                    </div>

                    <form className="form" onSubmit={createMyTask} style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, padding: "16px", borderRadius: "14px", marginBottom: "24px" }}>
                      <h3 style={{ color: THEME.gold, marginTop: 0, marginBottom: "12px", fontSize: "1.05rem" }}>إضافة مهمة لمادة دراسية</h3>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px" }}>
                        <label style={{ color: THEME.textSecondary }}>المادة
                          <select value={myTaskSubject} onChange={e => setMyTaskSubject(e.target.value)} style={{ padding: "10px", borderRadius: "8px", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}`, width: "100%", marginTop: "4px" }}>
                            {AVAILABLE_SUBJECTS.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                          </select>
                        </label>
                        <label style={{ color: THEME.textSecondary }}>عنوان المهمة
                          <input value={myTaskTitle} onChange={e => setMyTaskTitle(e.target.value)} required placeholder="مثال: فصل التاريخ / درس الجغرافيا / باب الفقه" style={{ marginTop: "4px", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }} />
                        </label>
                      </div>
                      <button type="submit" className="primary" style={{ marginTop: "12px", background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}>إضافة المهمة</button>
                    </form>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))", gap: "16px" }}>
                      {subjectProgress.map(item => (
                        <div key={item.subject} style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, borderRadius: "16px", padding: "18px" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                            <b style={{ color: "#fff", fontSize: "1.05rem" }}>{item.subject}</b>
                            <span style={{ background: THEME.emeraldSoft, color: THEME.emeraldBright, padding: "3px 10px", borderRadius: "20px", fontSize: "0.82rem", fontWeight: "bold" }}>{item.percent}%</span>
                          </div>
                          <div style={{ fontSize: "0.82rem", color: THEME.textMuted, marginBottom: "6px" }}>
                            <span>المهام المنجزة: <b>{item.completed} من {item.total}</b></span>
                            <span style={{ float: "left", color: THEME.gold }}>الوقت التراكمي: <b>{formatDurationHoursMins(item.totalMins)}</b></span>
                          </div>
                          <div style={{ color: THEME.textMuted, fontSize: "0.78rem", marginBottom: "8px" }}>
                            آخر مذاكرة: <b>{item.lastStudiedAt ? new Date(item.lastStudiedAt).toLocaleDateString("ar-EG") : "لم تُسجل مذاكرة بعد"}</b>
                          </div>
                          <div style={{ width: "100%", background: THEME.bgMain, height: "10px", borderRadius: "5px", overflow: "hidden", marginBottom: "12px" }}>
                            <div style={{ width: `${item.percent}%`, background: `linear-gradient(90deg, ${THEME.emerald}, ${THEME.gold})`, height: "100%", borderRadius: "5px", transition: "width 0.5s ease" }} />
                          </div>
                          <button type="button" className="soft small" style={{ width: "100%", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }} onClick={() => setTab("tasks")}>
                            إدارة مهام {item.subject}
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {tab === "student_files" && isDoctor && (
                  <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}`, borderRadius: "20px", padding: "24px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "22px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                        <span style={{ fontSize: "2rem" }}>📊</span>
                        <div>
                          <h2 style={{ color: THEME.emeraldBright, margin: 0, fontSize: "1.4rem" }}>ملفات الطلاب والمتابعة التفصيلية</h2>
                          <p style={{ margin: "4px 0 0", fontSize: "0.88rem", color: THEME.textMuted }}>
                            اختاري الطالبة لفتح ملفها الكامل: المهام، الجلسات، الساعات، الإنجازات، والتقدم الدراسي.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="primary small"
                        style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}
                        onClick={() => { void refresh(); setMessage("تم تحديث بيانات الطلاب والإحصائيات لحظياً."); }}
                      >
                        🔄 تحديث لحظي
                      </button>
                    </div>

                    <div className="doctor-student-tools">
                      <div>
                        <h3>دليل الطالبات</h3>
                        <p>ابحثي عن أي طالبة وافتحي ملفها التفصيلي من نفس الصفحة.</p>
                      </div>
                      <input
                        type="search"
                        value={doctorStudentSearch}
                        onChange={e => setDoctorStudentSearch(e.target.value)}
                        placeholder="ابحثي باسم الطالبة..."
                        aria-label="البحث عن طالبة"
                      />
                      <span>{filteredDoctorStudents.length} من {smartAnalytics.length} طالبة</span>
                      <select
                        value={inspectingStudentId || ""}
                        onChange={e => setInspectingStudentId(e.target.value || null)}
                        aria-label="اختيار طالبة لفتح ملفها"
                        style={{ minWidth: "220px", padding: "9px 12px", borderRadius: "9px", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }}
                      >
                        <option value="">-- اختاري طالبة لعرض ملفها --</option>
                        {members.map(m => (
                          <option key={m.student_id} value={m.student_id}>{m.student?.full_name || m.student_id}</option>
                        ))}
                      </select>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "18px", marginBottom: "28px" }}>
                      {filteredDoctorStudents.map(st => {
                        const maxPts = Math.max(...smartAnalytics.map(x => x.studentPoints), 100);
                        const pct = Math.min(Math.round((st.studentPoints / maxPts) * 100), 100);
                        const isLiveNow = currentlyStudying.some(c => c.id === st.studentId);
                        return (
                          <div key={st.membershipId || st.studentId} style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, borderRadius: "16px", padding: "20px" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px", gap: "8px", flexWrap: "wrap" }}>
                              <b style={{ color: "#ffffff", fontSize: "1.08rem" }}>{st.studentName}</b>
                              <span style={{ background: THEME.goldSoft, color: THEME.gold, padding: "4px 12px", borderRadius: "20px", fontSize: "0.82rem", fontWeight: "bold", border: `1px solid ${THEME.borderGold}` }}>{st.studentPoints} نقطة</span>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.84rem", color: THEME.textMuted, marginBottom: "8px" }}>
                              <span>المهام المعتمدة: <b>{st.approvedCount}</b></span>
                              <span>الحالة: <b style={{ color: isLiveNow ? THEME.emeraldBright : THEME.textSecondary }}>{isLiveNow ? "تذاكر الآن" : membershipStatusArabic(st.membershipStatus)}</b></span>
                            </div>
                            <div style={{ width: "100%", background: THEME.bgMain, height: "10px", borderRadius: "5px", overflow: "hidden", marginBottom: "14px" }}>
                              <div style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${THEME.emerald}, ${THEME.gold})`, height: "100%", borderRadius: "5px" }} />
                            </div>
                            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                              <button type="button" className="soft small" style={{ flex: 1, background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }} onClick={() => setInspectingStudentId(st.studentId)}>فتح ملف الطالبة</button>
                              <button type="button" className="primary small" style={{ flex: 1, background: THEME.emeraldDark, color: "#fff", border: `1px solid ${THEME.emerald}` }} onClick={() => sendEncouragementNudge(st.studentId, st.studentName)}>إرسال تشجيع</button>
                              <button type="button" className="danger small" style={{ border: "none" }} onClick={() => requestRemoveStudentFromCamp(st.membershipId, st.studentId, st.studentName)}>إزالة</button>
                            </div>
                          </div>
                        );
                      })}
                      {filteredDoctorStudents.length === 0 && <p className="analytics-empty">لا توجد طالبة بهذا الاسم في قائمة العضويات المحمّلة.</p>}
                    </div>

                    <div style={{ background: THEME.bgCardAlt, border: `2px solid ${THEME.emerald}`, padding: "22px", borderRadius: "16px", marginBottom: "24px" }}>
                      <h3 style={{ color: THEME.emeraldBright, margin: 0, fontSize: "1.12rem" }}>
                        ⏱️ اعتماد ساعات المهام (حد أقصى 5 ساعات (300 دقيقة) للجلسة/المهمة الواحدة)
                      </h3>
                      <p style={{ margin: "4px 0 12px", fontSize: "0.84rem", color: THEME.textSecondary }}>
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
                            <p style={{ color: THEME.textMuted, fontSize: "0.88rem", margin: 0 }}>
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
                                    background: THEME.bgMain,
                                    border: isApproved ? `1px solid ${THEME.emerald}` : `1px solid ${THEME.border}`,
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
                                      <span style={{ color: THEME.gold, fontWeight: "bold", marginRight: "8px", fontSize: "0.88rem" }}>
                                        [{t.subject || "عام"}]
                                      </span>
                                      <div style={{ color: THEME.textSecondary, fontSize: "0.9rem", marginTop: "3px" }}>
                                        المهمة: <b>{t.title}</b>
                                      </div>
                                      <div style={{ color: THEME.textMuted, fontSize: "0.82rem", marginTop: "3px" }}>
                                        المسجل: <b>{formatDurationHoursMins(recMins)}</b> · المعتمد:{" "}
                                        <b style={{ color: isApproved ? THEME.emeraldBright : THEME.gold }}>
                                          {isApproved ? formatDurationHoursMins(appMins) : "بانتظار الاعتماد"}
                                        </b>
                                        {proofLink && (
                                          <>
                                            {" · "}
                                            <a href={proofLink} target="_blank" rel="noreferrer" style={{ color: THEME.gold, textDecoration: "underline" }}>
                                              عرض الإثبات
                                            </a>
                                          </>
                                        )}
                                      </div>
                                    </div>
                                    <span
                                      style={{
                                        background: isApproved ? THEME.emeraldSoft : THEME.goldSoft,
                                        color: isApproved ? THEME.emeraldBright : THEME.gold,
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
                                    <label style={{ fontSize: "0.78rem", color: THEME.textSecondary, display: "flex", alignItems: "center", gap: "6px" }}>
                                      الدقائق المعتمدة (حد أقصى 300):
                                      <input
                                        type="number"
                                        min={0}
                                        max={MAX_SINGLE_SESSION_MINUTES}
                                        value={draftMinsVal}
                                        onChange={e => setTaskApprovalDraftMins(prev => ({ ...prev, [t.id]: e.target.value }))}
                                        style={{ width: "86px", padding: "6px 8px", borderRadius: "8px", background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}`, fontSize: "0.84rem" }}
                                      />
                                    </label>
                                    <input
                                      type="text"
                                      value={draftNoteVal}
                                      onChange={e => setTaskApprovalDraftNote(prev => ({ ...prev, [t.id]: e.target.value }))}
                                      placeholder="ملاحظة للدكتور (اختياري)"
                                      style={{ flex: 1, minWidth: "180px", padding: "6px 10px", borderRadius: "8px", background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}`, fontSize: "0.84rem" }}
                                    />
                                    <button
                                      type="button"
                                      className="primary small"
                                      style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold", border: "none" }}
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
                      <div style={{ background: THEME.bgCardAlt, border: `2px solid ${THEME.gold}`, padding: "22px", borderRadius: "16px", marginBottom: "20px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "15px" }}>
                          <h3 style={{ color: THEME.gold, margin: 0 }}>
                            ملف الطالبة: {members.find(m => m.student_id === inspectingStudentId)?.student?.full_name}
                          </h3>
                          <button type="button" className="soft small" style={{ background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }} onClick={() => setInspectingStudentId(null)}>إغلاق الملف</button>
                        </div>
                        {(() => {
                          const studentTasks = tasks.filter(t => t.student_id === inspectingStudentId || !t.student_id);
                          const studentSubmissions = submissions.filter(row => row.student_id === inspectingStudentId);
                          const studentSessions = liveSessions.filter(row => row.student_id === inspectingStudentId);
                          const studentReportsRows = studentReports.filter(row => row.student_id === inspectingStudentId);
                          const done = studentTasks.filter(t => isTaskCompletedRow(t)).length;
                          const sessionMins = studentSessions.reduce((sum, row) => sum + getSessionApprovedMinutes(row), 0);
                          const taskMins = studentTasks.reduce((sum, row) => sum + getTaskApprovedMinutes(row), 0);
                          const pending = studentTasks.filter(t => !isTaskCompletedRow(t)).length;
                          const subjects = Array.from(new Set(studentTasks.map(t => t.subject || "عام")));
                          return (
                            <>
                              <div className="student-profile-metrics">
                                <div><small>إجمالي النقاط</small><b>{smartAnalytics.find(x => x.studentId === inspectingStudentId)?.studentPoints ?? 0}</b></div>
                                <div><small>ساعات الجلسات</small><b>{formatDurationHoursMins(sessionMins)}</b></div>
                                <div><small>وقت المهام المسجل</small><b>{formatDurationHoursMins(taskMins)}</b></div>
                                <div><small>المهام المكتملة</small><b>{done}</b></div>
                                <div><small>المهام المتبقية</small><b>{pending}</b></div>
                                <div><small>الإثباتات</small><b>{studentSubmissions.length}</b></div>
                                <div><small>التقارير</small><b>{studentReportsRows.length}</b></div>
                              </div>
                              <div className="student-profile-section">
                                <h4>تقدم المواد</h4>
                                {subjects.length ? subjects.map(subject => {
                                  const rows = studentTasks.filter(t => (t.subject || "عام") === subject);
                                  const completed = rows.filter(t => isTaskCompletedRow(t)).length;
                                  const pct = rows.length ? Math.round(completed / rows.length * 100) : 0;
                                  return <div className="student-subject-row" key={subject}><div><b>{subject}</b><span>{completed}/{rows.length} · {pct}%</span></div><div className="student-progress-track"><i style={{width:`${pct}%`}} /></div></div>;
                                }) : <p>لا توجد مهام مصنفة حسب المادة.</p>}
                              </div>
                              <div className="student-profile-section" style={{ maxHeight: "420px", overflowY: "auto" }}>
                                <h4>كل جلسات المذاكرة ({studentSessions.length})</h4>
                                {studentSessions.map((row, index) => <div className="student-activity-row" key={row.id || index}><span>{row.started_at ? new Date(row.started_at).toLocaleString("ar-EG") : "جلسة مسجلة"}</span><b>{formatDurationHoursMins(getSessionApprovedMinutes(row))}</b></div>)}
                                {!studentSessions.length && <p>لا توجد جلسات مسجلة في البيانات المتاحة.</p>}
                              </div>
                              <div className="student-profile-section">
                                <h4>إثباتات المهام</h4>
                                {studentSubmissions.map((row, index) => <div className="student-activity-row" key={row.id || index}><span>{row.task?.title || tasks.find(t => t.id === row.task_id)?.title || "تسليم مهمة"} · {row.status || "غير محدد"}</span>{(row.proof_image_url || row.task?.proof_image_url) && <a href={row.proof_image_url || row.task?.proof_image_url} target="_blank" rel="noreferrer">عرض الإثبات</a>}</div>)}
                                {!studentSubmissions.length && <p>لا توجد إثباتات مسجلة.</p>}
                              </div>
                              <div className="student-profile-section">
                                <h4>التقارير والمتابعة</h4>
                                {studentReportsRows.map((row, index) => <div className="student-activity-row" key={row.id || index}><span>{row.title || row.report_title || "تقرير متابعة"}</span><small>{row.created_at ? new Date(row.created_at).toLocaleDateString("ar-EG") : ""}</small></div>)}
                                {!studentReportsRows.length && <p>لا توجد تقارير محفوظة للطالبة.</p>}
                              </div>
                            </>
                          );
                        })()}
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          {tasks.filter(t => t.student_id === inspectingStudentId || !t.student_id).length === 0 ? (
                            <p style={{ color: THEME.textMuted, fontSize: "0.9rem" }}>لا توجد مهام مسجلة حالياً.</p>
                          ) : (
                            tasks.filter(t => t.student_id === inspectingStudentId || !t.student_id).map(t => (
                              <div key={t.id} style={{ background: THEME.bgMain, padding: "12px 16px", borderRadius: "10px", border: `1px solid ${THEME.border}`, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                                <div>
                                  <b style={{ color: "#fff" }}>{t.title}</b>
                                  <small style={{ display: "block", color: THEME.textMuted }}>
                                    المادة: {t.subject} · الوقت المسجل: <b>{formatDurationHoursMins(t.time_spent || 0)}</b> · الحالة: <b>{isTaskCompletedRow(t) ? "مكتملة" : "قيد التنفيذ"}</b>
                                  </small>
                                </div>
                                <span style={{ color: getTaskApprovedMinutes(t) > 0 ? THEME.emeraldBright : THEME.gold, fontWeight: "bold", fontSize: "0.84rem" }}>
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

                {tab === "points_approval" && isDoctor && (
                  <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}`, borderRadius: "20px", padding: "24px" }}>
                    <h2 style={{ color: THEME.emeraldBright, marginTop: 0 }}>اعتماد نقاط الطلاب</h2>
                    <p style={{ color: THEME.textMuted, fontSize: "0.9rem" }}>اختاري الطالب، راجعي إنجازه وساعات تركيزه، ثم أضيفي أو اخصمي النقاط مع تسجيل السبب.</p>
                    <label style={{ display: "block", color: THEME.textSecondary, margin: "14px 0" }}>
                      اختيار الطالب
                      <select value={manualPointsStudentId} onChange={e => setManualPointsStudentId(e.target.value)} style={{ display: "block", width: "100%", maxWidth: "520px", marginTop: "6px", padding: "10px", borderRadius: "8px", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }}>
                        <option value="">-- اختاري طالبًا --</option>
                        {members.map(m => <option key={m.student_id} value={m.student_id}>{m.student?.full_name || m.student_id}</option>)}
                      </select>
                    </label>
                    {manualPointsStudentId ? (() => {
                      const student = members.find(m => m.student_id === manualPointsStudentId);
                      const studentName = student?.student?.full_name || "الطالب";
                      const studentTasks = tasks.filter(t => t.student_id === manualPointsStudentId || !t.student_id);
                      const studentSessions = liveSessions.filter(row => row.student_id === manualPointsStudentId);
                      const totalMins = studentSessions.reduce((sum, row) => sum + getSessionApprovedMinutes(row), 0);
                      const todayMins = todayStats.find(([id]) => id === manualPointsStudentId)?.[1]?.totalMins || 0;
                      const studentPoints = smartAnalytics.find(row => row.studentId === manualPointsStudentId)?.studentPoints || 0;
                      return (
                        <div style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, borderRadius: "14px", padding: "16px", marginTop: "14px" }}>
                          <h3 style={{ color: THEME.gold, marginTop: 0 }}>{studentName}</h3>
                          <div className="student-profile-metrics">
                            <div><small>رصيد النقاط الحالي</small><b>{studentPoints}</b></div>
                            <div><small>إجمالي ساعات الجلسات</small><b>{formatDurationHoursMins(totalMins)}</b></div>
                            <div><small>مذاكرة اليوم</small><b>{formatDurationHoursMins(todayMins)}</b></div>
                            <div><small>عدد المهام</small><b>{studentTasks.length}</b></div>
                          </div>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px", marginTop: "16px" }}>
                            <label style={{ color: THEME.textSecondary }}>عدد النقاط (السالب للخصم)
                              <input type="number" value={manualBonusPointsMap[manualPointsStudentId] ?? ""} onChange={e => setManualBonusPointsMap(prev => ({ ...prev, [manualPointsStudentId]: e.target.value }))} placeholder="مثال: 50 أو -10" style={{ width: "100%", marginTop: "5px", padding: "9px", borderRadius: "8px", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }} />
                            </label>
                            <label style={{ color: THEME.textSecondary }}>سبب اعتماد النقاط
                              <input type="text" value={manualBonusReasonMap[manualPointsStudentId] ?? ""} onChange={e => setManualBonusReasonMap(prev => ({ ...prev, [manualPointsStudentId]: e.target.value }))} placeholder="سبب أو وصف الإنجاز" style={{ width: "100%", marginTop: "5px", padding: "9px", borderRadius: "8px", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }} />
                            </label>
                          </div>
                          <button type="button" className="primary" disabled={manualBonusBusyId === manualPointsStudentId} onClick={() => addManualPointsToStudent(manualPointsStudentId, studentName)} style={{ marginTop: "12px", background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}>
                            {manualBonusBusyId === manualPointsStudentId ? "جارٍ الحفظ..." : "اعتماد النقاط وحفظها"}
                          </button>
                          <div className="student-profile-section" style={{ marginTop: "18px" }}>
                            <h4>مهام الطالب</h4>
                            {studentTasks.length ? studentTasks.slice(0, 12).map(task => <div className="student-activity-row" key={task.id}><span>{task.title} · {task.subject || "عام"}</span><b>{isTaskCompletedRow(task) ? "مكتملة" : "قيد التنفيذ"}</b></div>) : <p>لا توجد مهام مسجلة.</p>}
                          </div>
                          <div className="student-profile-section">
                            <h4>آخر جلسات التركيز</h4>
                            {studentSessions.slice(0, 8).map((row, index) => <div className="student-activity-row" key={row.id || index}><span>{row.started_at ? new Date(row.started_at).toLocaleString("ar-EG") : "جلسة مسجلة"}</span><b>{formatDurationHoursMins(getSessionApprovedMinutes(row))}</b></div>)}
                            {!studentSessions.length && <p>لا توجد جلسات مسجلة.</p>}
                          </div>
                        </div>
                      );
                    })() : <p style={{ color: THEME.textMuted }}>اختاري طالبًا لعرض مهامه وساعات تركيزه واعتماد نقاطه.</p>}
                  </section>
                )}

                {tab === "doctor_ai" && isDoctor && (
                  <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}`, borderRadius: "20px", padding: "24px" }}>
                    <h2 style={{ color: THEME.emeraldBright, marginTop: 0 }}>لوحة الـ AI للدكتور (جداول وتقارير)</h2>
                    <p style={{ color: THEME.textMuted, fontSize: "0.9rem", marginBottom: "18px" }}>
                      توليد جدول أسبوعي منظم أو تقرير يومي متكامل بناءً على بيانات الطالبة الفعلية وإرساله مباشرة.
                    </p>

                    <div style={{ display: "flex", gap: "10px", marginBottom: "16px", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className={docAiAction === "daily_report" ? "primary small" : "soft small"}
                        style={docAiAction === "daily_report" ? { background: THEME.emerald, color: "#05140e", fontWeight: "bold" } : { background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}` }}
                        onClick={() => setDocAiAction("daily_report")}
                      >
                        تقرير يومي
                      </button>
                      <button
                        type="button"
                        className={docAiAction === "weekly_schedule" ? "primary small" : "soft small"}
                        style={docAiAction === "weekly_schedule" ? { background: THEME.emerald, color: "#05140e", fontWeight: "bold" } : { background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}` }}
                        onClick={() => setDocAiAction("weekly_schedule")}
                      >
                        جدول أسبوعي
                      </button>
                    </div>

                    <form onSubmit={handleDoctorAiGenerate} className="form" style={{ background: THEME.bgCardAlt, padding: "18px", borderRadius: "14px", border: `1px solid ${THEME.border}` }}>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" }}>
                        <label style={{ color: THEME.textSecondary }}>
                          اختر الطالبة
                          <select
                            value={docTargetStudentId}
                            onChange={e => autofillStudentDayData(e.target.value)}
                            required
                            style={{ padding: "10px", borderRadius: "8px", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}`, width: "100%", marginTop: "4px" }}
                          >
                            <option value="">-- اختر طالبة --</option>
                            {members.filter(m => m.status === "active").map(m => (
                              <option key={m.student_id} value={m.student_id}>{m.student?.full_name || m.student_id}</option>
                            ))}
                          </select>
                        </label>

                        <label style={{ color: THEME.textSecondary }}>
                          طلب جدول أسبوعي سابق (اختياري)
                          <select
                            value={docSelectedRequestId}
                            onChange={e => handleSelectScheduleRequest(e.target.value)}
                            style={{ padding: "10px", borderRadius: "8px", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}`, width: "100%", marginTop: "4px" }}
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

                      <label style={{ color: THEME.textSecondary, marginTop: "10px" }}>
                        المواد / المهام المطلوبة
                        <input
                          value={docSubjects}
                          onChange={e => setDocSubjects(e.target.value)}
                          required
                          placeholder="مثال: فيزياء، كيمياء، تاريخ، جغرافيا، فقه"
                          style={{ marginTop: "4px", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }}
                        />
                      </label>

                      <label style={{ color: THEME.textSecondary }}>
                        الوقت المتاح أو المسجل
                        <input
                          value={docHours}
                          onChange={e => setDocHours(e.target.value)}
                          placeholder="مثال: 4 ساعات مسجلة اليوم"
                          style={{ marginTop: "4px", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }}
                        />
                      </label>

                      <label style={{ color: THEME.textSecondary }}>
                        التراكمات أو النقاط الحرجة
                        <textarea
                          rows={2}
                          value={docBacklogs}
                          onChange={e => setDocBacklogs(e.target.value)}
                          placeholder="اكتب التراكمات أو الملاحظات المهمة..."
                          style={{ marginTop: "4px", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}`, borderRadius: "8px", padding: "10px", width: "100%" }}
                        />
                      </label>

                      <label style={{ color: THEME.textSecondary }}>
                        ملاحظات إضافية
                        <textarea
                          rows={2}
                          value={docNotes}
                          onChange={e => setDocNotes(e.target.value)}
                          placeholder="ملاحظات حول أداء اليوم..."
                          style={{ marginTop: "4px", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}`, borderRadius: "8px", padding: "10px", width: "100%" }}
                        />
                      </label>

                      <button type="submit" className="primary" disabled={docAiLoading} style={{ marginTop: "12px", background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}>
                        {docAiLoading ? "جارٍ التوليد..." : docAiAction === "weekly_schedule" ? "توليد الجدول الأسبوعي" : "توليد التقرير اليومي"}
                      </button>
                    </form>

                    {docGeneratedText && (
                      <div style={{ marginTop: "22px", background: THEME.bgCardAlt, padding: "18px", borderRadius: "14px", border: `1px solid ${THEME.gold}` }}>
                        <label style={{ color: THEME.gold, fontWeight: "bold", display: "block", marginBottom: "6px" }}>
                          عنوان التقرير أو الجدول قبل الإرسال:
                        </label>
                        <input
                          value={docReportTitle}
                          onChange={e => setDocReportTitle(e.target.value)}
                          style={{ marginBottom: "12px", width: "100%", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }}
                        />

                        <label style={{ color: THEME.textSecondary, fontWeight: "bold", display: "block", marginBottom: "6px" }}>
                          مراجعة وتعديل النص النهائي:
                        </label>
                        <textarea
                          rows={12}
                          value={docGeneratedText}
                          onChange={e => setDocGeneratedText(e.target.value)}
                          style={{ width: "100%", background: THEME.bgMain, color: THEME.textPrimary, border: `1px solid ${THEME.border}`, borderRadius: "10px", padding: "12px", lineHeight: "1.8" }}
                        />

                        <button
                          type="button"
                          className="primary"
                          disabled={docSendingReport || !docTargetStudentId}
                          onClick={sendGeneratedToStudent}
                          style={{ marginTop: "12px", background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}
                        >
                          {docSendingReport ? "جارٍ الإرسال..." : "إرسال للطالبة على المنصة"}
                        </button>
                      </div>
                    )}
                  </section>
                )}

                {tab === "today_tomorrow_plan" && !isDoctor && (
                  <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}`, borderRadius: "20px", padding: "24px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "16px" }}>
                      <div>
                        <h2 style={{ color: THEME.emeraldBright, margin: 0 }}>إنجاز اليوم وخطة الغد</h2>
                        <p style={{ margin: "4px 0 0", fontSize: "0.86rem", color: THEME.textMuted }}>
                          سجّلي ما ذاكرتيه وحللتيه اليوم مع الكتب وعدد الأسئلة/الأجزاء، واكتبي خطة بكرة وأرسليها للدكتور.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="soft small"
                        style={{ background: THEME.bgCardAlt, color: THEME.gold, border: `1px solid ${THEME.gold}` }}
                        onClick={importCompletedTasksIntoAchievement}
                      >
                        استيراد المهام المكتملة اليوم
                      </button>
                    </div>

                    <div style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, borderRadius: "14px", padding: "16px", marginBottom: "16px" }}>
                      <div style={{ fontSize: "0.86rem", fontWeight: "bold", color: THEME.gold, marginBottom: "8px" }}>
                        1. ملخص المنصة التلقائي
                      </div>
                      <div style={{ display: "flex", gap: "14px", flexWrap: "wrap", fontSize: "0.84rem", color: THEME.textSecondary, marginBottom: "10px" }}>
                        <span>⏱️ ساعات التركيز اليوم: <b>{formatDurationHoursMins(currentStudentFocusMinsToday)}</b></span>
                        <span>✅ المهام المكتملة: <b>{myCompletedTasksCount}</b></span>
                        <span>⭐ إجمالي النقاط: <b>{totalPoints}</b></span>
                      </div>
                      <label style={{ fontSize: "0.82rem", color: THEME.textMuted, display: "block" }}>
                        ملاحظات إضافية (اختياري)
                        <input
                          value={platformSyncNotes}
                          onChange={e => setPlatformSyncNotes(e.target.value)}
                          placeholder="مثال: استكمال حل تدريبات الباب الأول غداً..."
                          style={{ marginTop: "4px", width: "100%", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}`, borderRadius: "8px", padding: "8px 10px" }}
                        />
                      </label>
                    </div>

                    <div style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, borderRadius: "14px", padding: "16px", marginBottom: "16px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                        <span style={{ fontSize: "0.9rem", fontWeight: "bold", color: THEME.emeraldBright }}>
                          2. إنجاز اليوم
                        </span>
                        <button type="button" className="primary small" style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold" }} onClick={addAchievementRow}>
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
                              background: THEME.bgMain,
                              padding: "10px",
                              borderRadius: "10px",
                              border: `1px solid ${THEME.border}`,
                              alignItems: "center"
                            }}
                          >
                            <select
                              value={row.subject}
                              onChange={e => updateAchievementRow(row.id, "subject", e.target.value)}
                              style={{ padding: "8px", borderRadius: "8px", background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}`, fontSize: "0.84rem" }}
                            >
                              {AVAILABLE_SUBJECTS.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                            </select>

                            <select
                              value={row.activityType}
                              onChange={e => updateAchievementRow(row.id, "activityType", e.target.value)}
                              style={{ padding: "8px", borderRadius: "8px", background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}`, fontSize: "0.84rem" }}
                            >
                              {ACTIVITY_TYPES.map(act => <option key={act} value={act}>{act}</option>)}
                            </select>

                            <input
                              value={row.sourceBook}
                              onChange={e => updateAchievementRow(row.id, "sourceBook", e.target.value)}
                              placeholder="الكتاب أو المصدر"
                              style={{ padding: "8px", borderRadius: "8px", background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}`, fontSize: "0.84rem" }}
                            />

                            <input
                              value={row.completedCount}
                              onChange={e => updateAchievementRow(row.id, "completedCount", e.target.value)}
                              placeholder="عدد الأسئلة أو الأجزاء"
                              style={{ padding: "8px", borderRadius: "8px", background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}`, fontSize: "0.84rem" }}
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

                    <div style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, borderRadius: "14px", padding: "16px", marginBottom: "16px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                        <span style={{ fontSize: "0.9rem", fontWeight: "bold", color: THEME.gold }}>
                          3. خطة الغد
                        </span>
                        <button type="button" className="primary small" style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold" }} onClick={addTomorrowPlanRow}>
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
                              background: THEME.bgMain,
                              padding: "10px",
                              borderRadius: "10px",
                              border: `1px solid ${THEME.border}`,
                              alignItems: "center"
                            }}
                          >
                            <select
                              value={row.subject}
                              onChange={e => updateTomorrowPlanRow(row.id, "subject", e.target.value)}
                              style={{ padding: "8px", borderRadius: "8px", background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}`, fontSize: "0.84rem" }}
                            >
                              {AVAILABLE_SUBJECTS.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                            </select>

                            <input
                              value={row.sourceBook}
                              onChange={e => updateTomorrowPlanRow(row.id, "sourceBook", e.target.value)}
                              placeholder="الكتاب أو المصدر (اختياري)"
                              style={{ padding: "8px", borderRadius: "8px", background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}`, fontSize: "0.84rem" }}
                            />

                            <input
                              value={row.planDetails}
                              onChange={e => updateTomorrowPlanRow(row.id, "planDetails", e.target.value)}
                              placeholder="المطلوب تنفيذه غداً"
                              style={{ padding: "8px", borderRadius: "8px", background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}`, fontSize: "0.84rem" }}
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

                    <div style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.gold}`, borderRadius: "14px", padding: "16px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "10px" }}>
                        <b style={{ color: "#ffffff", fontSize: "0.92rem" }}>معاينة التقرير قبل الإرسال:</b>
                        <button
                          type="button"
                          className="primary small"
                          disabled={sendingDailyPayload}
                          style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold", padding: "9px 16px" }}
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
                          color: THEME.textPrimary,
                          background: THEME.bgMain,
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
                  <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "8px" }}>
                      <h2 style={{ margin: 0, color: THEME.emeraldBright }}>صندوق رسائل وتقارير الطلاب</h2>
                      {archivedNoteIds.length > 0 && (
                        <button
                          type="button"
                          className="soft small"
                          style={{ background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}` }}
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
                              <div key={note.id} style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, padding: "16px", borderRadius: "12px", opacity: isArchived ? 0.72 : 1 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                                  <b style={{ color: "#ffffff", fontSize: "1.02rem" }}>{note.note_title}</b>
                                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                                    <span style={{ color: THEME.gold, fontWeight: "bold", fontSize: "0.9rem" }}>{note.student?.full_name || "طالبة"}</span>
                                    <button
                                      type="button"
                                      className="primary small"
                                      style={{
                                        background: copiedInboxNoteId === note.id ? THEME.emeraldBright : THEME.emerald,
                                        color: "#05140e",
                                        fontWeight: "bold"
                                      }}
                                      onClick={() => handleCopyInboxNoteForAi(note.id, note.note_title || "", note.note_body || "")}
                                    >
                                      {copiedInboxNoteId === note.id ? "✅ تم النسخ للـ AI!" : "📋 نسخ للـ AI"}
                                    </button>
                                    <button
                                      type="button"
                                      className="soft small"
                                      style={{ background: THEME.bgMain, color: THEME.emeraldBright, border: `1px solid ${THEME.border}`, fontWeight: "bold" }}
                                      onClick={() => toggleArchiveDoctorNote(note.id)}
                                    >
                                      {isArchived ? "↩️ استعادة للقائمة" : "✅ تمت المراجعة / إخفاء"}
                                    </button>
                                  </div>
                                </div>
                                <pre style={{ margin: "5px 0 12px", fontSize: "0.92rem", color: THEME.textPrimary, whiteSpace: "pre-wrap", lineHeight: "1.75", background: THEME.bgMain, padding: "12px", borderRadius: "8px", border: `1px solid ${THEME.border}`, fontFamily: "inherit" }}>
                                  {note.note_body}
                                </pre>

                                {replyingToStudentId === note.id ? (
                                  <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "10px", background: THEME.bgMain, padding: "12px", borderRadius: "8px", border: `1px solid ${THEME.border}` }}>
                                    <label style={{ fontSize: "0.85rem", fontWeight: "bold", color: THEME.gold }}>اكتب ردك للطالبة (سيصلها في الإشعارات):</label>
                                    <textarea value={replyText} onChange={e => setReplyText(e.target.value)} placeholder="اكتب الرد هنا..." style={{ padding: "8px", borderRadius: "6px", background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}` }} />
                                    <div style={{ display: "flex", gap: "8px" }}>
                                      <button
                                        type="button"
                                        className="primary small"
                                        style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}
                                        onClick={async () => {
                                          await sendReplyToStudent(note.student_id, note.student?.full_name || "الطالبة");
                                          if (!archivedNoteIds.includes(note.id)) {
                                            toggleArchiveDoctorNote(note.id);
                                          }
                                        }}
                                      >
                                        إرسال الرد وإنهاء
                                      </button>
                                      <button type="button" className="soft small" style={{ background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}` }} onClick={() => setReplyingToStudentId(null)}>إلغاء</button>
                                    </div>
                                  </div>
                                ) : (
                                  <button type="button" className="soft small" style={{ background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }} onClick={() => { setReplyingToStudentId(note.id); setReplyText(""); }}>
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
                  <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
                    <h2 style={{ color: THEME.emeraldBright }}>خطة إنقاذ التراكمات</h2>
                    <p className="muted" style={{ marginBottom: "15px", color: THEME.textMuted }}>قسّمي دروسك أو محاضراتك المتراكمة على عدد الأيام المتاحة بشكل واقعي ومنظم.</p>
                    <form className="form" onSubmit={calculateBacklog} style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, padding: "16px", borderRadius: "12px", marginBottom: "18px" }}>
                      <label style={{ color: THEME.textSecondary }}>المادة<input value={backlogSubject} onChange={e => setBacklogSubject(e.target.value)} required placeholder="مثال: الفيزياء / التاريخ / الجغرافيا" style={{ background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }} /></label>
                      <label style={{ color: THEME.textSecondary }}>عدد الدروس أو المحاضرات المتراكمة<input type="number" min="1" value={backlogLessons} onChange={e => setBacklogLessons(e.target.value)} required placeholder="مثال: 10" style={{ background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }} /></label>
                      <label style={{ color: THEME.textSecondary }}>عدد الأيام المتاحة<input type="number" min="1" value={backlogDays} onChange={e => setBacklogDays(e.target.value)} required placeholder="مثال: 5" style={{ background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }} /></label>
                      <button type="submit" className="primary" style={{ marginTop: "8px", background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}>حساب خطة الإنقاذ</button>
                    </form>

                    {backlogPlan && (
                      <div style={{ background: THEME.emeraldSoft, border: `1px solid ${THEME.emerald}`, padding: "18px", borderRadius: "14px" }}>
                        <h3 style={{ color: THEME.gold, margin: "0 0 8px 0" }}>خطة إنقاذ {backlogPlan.subject}:</h3>
                        <p style={{ margin: 0, fontSize: "0.95rem", color: "#ffffff", lineHeight: "1.8" }}>
                          لإنهاء <b>{backlogPlan.lessons} دروس</b> خلال <b>{backlogPlan.days} أيام</b>، يلزمك إنجاز <b>{backlogPlan.daily} {backlogPlan.daily === 1 ? "درس واحد" : "دروس"} يومياً</b>.
                        </p>
                      </div>
                    )}
                  </section>
                )}

                {tab === "tasks" && !isDoctor && (
                  <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
                    <h2 style={{ color: THEME.emeraldBright }}>جدول المهام ومؤقت المذاكرة</h2>
                    <form className="form inlineForm" onSubmit={createMyTask} style={{ marginBottom: "18px", background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, padding: "15px", borderRadius: "12px" }}>
                      <h3 style={{ color: THEME.gold }}>إضافة مهمة جديدة</h3>
                      <label style={{ color: THEME.textSecondary }}>عنوان المهمة<input value={myTaskTitle} onChange={e => setMyTaskTitle(e.target.value)} required placeholder="مثال: حفظ ورد القرآن / مذاكرة فصل فيزياء" style={{ background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }} /></label>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px" }}>
                        <label style={{ color: THEME.textSecondary }}>المادة
                          <select value={myTaskSubject} onChange={e => setMyTaskSubject(e.target.value)} style={{ padding: "8px", borderRadius: "6px", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}`, width: "100%", marginTop: "4px" }}>
                            {AVAILABLE_SUBJECTS.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                          </select>
                        </label>
                        <label style={{ color: THEME.textSecondary }}>موعد المهمة
                          <select value={myTaskSchedule} onChange={e => setMyTaskSchedule(e.target.value as "today" | "tomorrow")} style={{ padding: "8px", borderRadius: "6px", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}`, width: "100%", marginTop: "4px" }}>
                            <option value="today">مهام اليوم</option>
                            <option value="tomorrow">مهام غداً</option>
                          </select>
                        </label>
                      </div>
                      <button type="submit" className="primary" style={{ marginTop: "10px", background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}>إضافة المهمة</button>
                    </form>

                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
                      {[
                        ["today", "مهام اليوم"],
                        ["tomorrow", "مهام غداً"],
                        ["completed", "المكتمل"]
                      ].map(([key, lbl]) => {
                        const mineAll = tasks.filter(t => t.student_id === session.user.id || !t.student_id);
                        const cnt = mineAll.filter(t => getTaskScheduleBucket(t) === key).length;
                        const activeFilter = taskFilterTab === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            className={activeFilter ? "primary small" : "soft small"}
                            style={activeFilter ? { background: THEME.emerald, color: "#05140e", fontWeight: "bold" } : { background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}` }}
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
                          <div className="task" key={t.id} style={{ background: isRunning ? THEME.emeraldSoft : THEME.bgCardAlt, border: `1px solid ${isRunning ? THEME.emerald : THEME.border}`, padding: "12px", borderRadius: "10px", marginBottom: "10px" }}>
                            {isEditing ? (
                              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                                <label style={{ fontSize: "0.85rem", fontWeight: "bold", color: THEME.textSecondary }}>
                                  عنوان المهمة
                                  <input
                                    value={editTaskTitle}
                                    onChange={e => setEditTaskTitle(e.target.value)}
                                    style={{ marginTop: "4px", width: "100%", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }}
                                  />
                                </label>
                                <label style={{ fontSize: "0.85rem", fontWeight: "bold", color: THEME.textSecondary }}>
                                  المادة
                                  <select
                                    value={editTaskSubject}
                                    onChange={e => setEditTaskSubject(e.target.value)}
                                    style={{ padding: "8px", borderRadius: "6px", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}`, width: "100%", marginTop: "4px" }}
                                  >
                                    {AVAILABLE_SUBJECTS.map(subOpt => <option key={subOpt} value={subOpt}>{subOpt}</option>)}
                                  </select>
                                </label>
                                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                                  <button type="button" className="primary small" style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold" }} onClick={() => saveTaskEdit(t.id)}>حفظ التعديل</button>
                                  <button type="button" className="soft small" style={{ background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }} onClick={cancelEditingTask}>إلغاء</button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="taskTop">
                                  <div>
                                    <b style={{ color: "#ffffff" }}>{t.title}</b>
                                    <small style={{ color: THEME.textMuted }}>
                                      {t.subject || "عام"} · المسجل: <b style={{ color: THEME.gold }}>{formatDurationHoursMins(displayMinsForTask)}</b> ({formatClockFromSeconds(displaySecForTask)})
                                      {" · "}
                                      {getTaskApprovedMinutes(t) > 0 ? (
                                        <span style={{ color: THEME.emeraldBright, fontWeight: "bold" }}>
                                          معتمد: {formatDurationHoursMins(getTaskApprovedMinutes(t))}
                                        </span>
                                      ) : (
                                        <span style={{ color: THEME.gold, fontWeight: "bold" }}>
                                          بانتظار اعتماد الدكتور
                                        </span>
                                      )}
                                    </small>
                                  </div>
                                  <span className="points" style={{ background: THEME.goldSoft, color: THEME.gold, border: `1px solid ${THEME.borderGold}` }}>نقاط يحددها الدكتور</span>
                                </div>
                                <div style={{ display: "flex", gap: "10px", alignItems: "center", marginTop: "10px", flexWrap: "wrap" }}>
                                  {!isTaskCompletedRow(t) && (
                                    isRunning ? (
                                      <button type="button" className="danger small" onClick={() => toggleTaskTimer(t.id, t.time_spent)}>
                                        إيقاف وحفظ الوقت ({formatClockFromSeconds(taskSeconds)})
                                      </button>
                                    ) : (
                                      <button type="button" className="soft small" style={{ background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }} onClick={() => toggleTaskTimer(t.id, t.time_spent)}>
                                        تشغيل المؤقت للمهمة
                                      </button>
                                    )
                                  )}
                                  <button
                                    type="button"
                                    className={isTaskCompletedRow(t) ? "soft small" : "primary small"}
                                    style={isTaskCompletedRow(t)
                                      ? { background: THEME.bgMain, color: THEME.emeraldBright, border: `1px solid ${THEME.emerald}` }
                                      : { background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}
                                    onClick={() => void toggleQuickTaskComplete(t)}
                                  >
                                    {isTaskCompletedRow(t) ? "✅ مكتملة (إعادة فتح)" : "✓ تعليم كمكتملة وإغلاق الجلسة"}
                                  </button>
                                  {canModify && (
                                    <>
                                      <button type="button" className="soft small" style={{ background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }} onClick={() => startEditingTask(t)}>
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
                  <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
                    <h2 style={{ color: THEME.emeraldBright }}>إثبات الإنجاز وإرساله للدكتور</h2>
                    <p className="muted" style={{ marginBottom: "15px", color: THEME.textMuted }}>
                      بعد إتمام المهمة، ارفعي صورة للي ذاكرتيه أو حليته كإثبات إنجاز لإرسالها للدكتور.
                    </p>
                    {tasks.filter(t => (t.student_id === session.user.id || !t.student_id) && getTaskScheduleBucket(t) !== "expired").map(t => {
                      const sub = mySub(t.id);
                      const proofUrl = sub?.proof_image_url || t.proof_image_url;
                      return (
                        <div className="task" key={t.id} style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, borderRadius: "10px", padding: "12px", marginBottom: "10px" }}>
                          <div className="taskTop">
                            <div><b style={{ color: "#ffffff" }}>{t.title}</b><small style={{ color: THEME.textMuted }}>{t.subject}</small></div>
                            <span className="points" style={{ background: THEME.goldSoft, color: THEME.gold }}>نقاط يحددها الدكتور</span>
                          </div>
                          {proofUrl && (
                            <div style={{ marginTop: "10px" }}>
                              <a href={proofUrl} target="_blank" rel="noreferrer" style={{ fontSize: "0.85rem", color: THEME.gold, fontWeight: "bold" }}>
                                عرض صورة الإثبات المرفوعة
                              </a>
                            </div>
                          )}
                          <div style={{ marginTop: "10px" }}>
                            {sub ? (
                              <span className={"status " + sub.status}>{sub.status === "approved" ? "معتمدة" : "قيد المراجعة"}</span>
                            ) : (
                              <button type="button" className="primary small" style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold" }} onClick={() => openProofModal(t)}>إرفاق إثبات وإرسال للدكتور</button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </section>
                )}

                {tab === "analytics_dashboard" && !isDoctor && (
                  <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}`, borderRadius: "20px", padding: "26px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "22px" }}>
                      <span style={{ fontSize: "2rem" }}>📈</span>
                      <div>
                        <h2 style={{ color: THEME.emeraldBright, margin: 0, fontSize: "1.4rem" }}>تقرير الأداء والرسوم البيانية</h2>
                        <p style={{ margin: "4px 0 0", fontSize: "0.9rem", color: THEME.textMuted }}>متابعة النقاط التراكمية وسجل ساعات المذاكرة خلال آخر 7 أيام</p>
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "16px", marginBottom: "24px" }}>
                      <div style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, padding: "20px", borderRadius: "16px", textAlign: "center" }}>
                        <div style={{ fontSize: "0.85rem", color: THEME.textMuted }}>إجمالي النقاط التراكمية</div>
                        <div style={{ fontSize: "2.4rem", fontWeight: "900", color: THEME.emeraldBright, margin: "8px 0" }}>{totalPoints}</div>
                        <div style={{ fontSize: "0.82rem", color: THEME.gold, fontWeight: "bold" }}>{levelInfo.title}</div>
                      </div>
                      <div style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, padding: "20px", borderRadius: "16px", textAlign: "center" }}>
                        <div style={{ fontSize: "0.85rem", color: THEME.textMuted }}>المهام المعتمدة</div>
                        <div style={{ fontSize: "2.4rem", fontWeight: "900", color: THEME.emeraldBright, margin: "8px 0" }}>{submissions.filter(s => s.status === "approved").length}</div>
                        <div style={{ fontSize: "0.82rem", color: THEME.textMuted }}>إنجاز متواصل</div>
                      </div>
                      <div style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, padding: "20px", borderRadius: "16px", textAlign: "center" }}>
                        <div style={{ fontSize: "0.85rem", color: THEME.textMuted }}>نقاط العبادات التراكمية</div>
                        <div style={{ fontSize: "2.4rem", fontWeight: "900", color: THEME.gold, margin: "8px 0" }}>+{ibadahBonus}</div>
                        <div style={{ fontSize: "0.82rem", color: THEME.textMuted }}>صلوات وأذكار وورد</div>
                      </div>
                    </div>

                    <div className="analytics-chart-card" style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}` }}>
                      <div className="analytics-chart-heading">
                        <div><span className="analytics-kicker" style={{ color: THEME.gold }}>آخر 7 أيام</span><h3>سجل وقت المذاكرة اليومي</h3><p>الوقت المسجل من جلسات المذاكرة على المنصة.</p></div>
                        <span className="analytics-chart-total">{weeklyStudyChart.reduce((sum, day) => sum + day.hours, 0).toFixed(1)} <small>ساعة</small></span>
                      </div>
                      <div className="weekly-bars" role="img" aria-label="رسم بياني لساعات المذاكرة خلال آخر سبعة أيام">
                        {weeklyStudyChart.map(day => {
                          const max = Math.max(1, ...weeklyStudyChart.map(item => item.hours));
                          const height = day.hours > 0 ? Math.max(8, (day.hours / max) * 100) : 3;
                          return <div className="weekly-bar-column" key={day.key}><b>{day.hours.toFixed(1)}</b><div className="weekly-bar-track"><i style={{ height: `${height}%`, background: THEME.emerald }} /></div><small>{day.label}</small></div>;
                        })}
                      </div>
                    </div>
                  </section>
                )}

                {tab === "live_room" && (
                  <>
                    <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `2px solid ${THEME.emerald}`, marginBottom: "16px" }}>
                      <h2 style={{ color: THEME.emeraldBright }}>من يذاكرون الآن في هذه اللحظة</h2>
                      {currentlyStudying.length === 0 ? (
                        <Empty>لا توجد جلسات مذاكرة نشطة حالياً.</Empty>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          {currentlyStudying.map((st, i) => (
                            <div key={st.id || i} style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.emerald}`, padding: "12px 16px", borderRadius: "10px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                              <div>
                                <b style={{ color: THEME.emeraldBright }}>{st.name} (تذاكر الآن)</b>
                                <div style={{ fontSize: "0.85rem", color: THEME.textSecondary, marginTop: "3px" }}>
                                  إجمالي اليوم: <b>{formatDurationHoursMins(st.totalDayMins)}</b> · الجلسة الحالية: {formatDurationHoursMins(st.currentSessionMins)}
                                </div>
                              </div>
                              <span style={{ background: THEME.emerald, color: "#05140e", padding: "4px 12px", borderRadius: "20px", fontSize: "0.8rem", fontWeight: "bold" }}>
                                {formatDurationHoursMins(st.totalDayMins)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}`, marginBottom: "16px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                        <h2 style={{ margin: 0, color: THEME.emeraldBright }}>سجل ساعات اليوم والترتيب</h2>
                        <span style={{ background: THEME.goldSoft, color: THEME.gold, padding: "4px 12px", borderRadius: "20px", fontSize: "0.82rem", fontWeight: "bold", border: `1px solid ${THEME.borderGold}` }}>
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
                                  background: isMe ? THEME.emeraldSoft : THEME.bgCardAlt,
                                  borderRadius: "10px",
                                  padding: "10px 14px",
                                  border: isMe ? `1px solid ${THEME.gold}` : `1px solid ${THEME.border}`
                                }}
                              >
                                <div>
                                  <b style={{ color: "#ffffff" }}>
                                    {idx === 0 ? "🥇 الأولى: " : `${idx + 1}. `}
                                    {info.name}
                                    {isMe ? " (أنتِ)" : ""}
                                  </b>
                                </div>
                                <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                                  <span className="points" style={{ background: THEME.goldSoft, color: THEME.gold }}>مسجل تلقائيًا: {formatDurationHoursMins(info.totalMins)}</span>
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
                                        style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}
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
                  <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
                    <h2 style={{ color: THEME.emeraldBright }}>منتدى المناقشات</h2>
                    <form className="form" onSubmit={addDiscussion} style={{ marginBottom: "20px", background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, padding: "15px", borderRadius: "12px" }}>
                      <h3 style={{ color: THEME.gold }}>طرح موضوع أو سؤال جديد</h3>
                      <label style={{ color: THEME.textSecondary }}>العنوان<input value={newDiscTitle} onChange={e => setNewDiscTitle(e.target.value)} required placeholder="مثال: سؤال في مسألة فيزياء أو قاعدة تاريخ" style={{ background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }} /></label>
                      <label style={{ color: THEME.textSecondary }}>التفاصيل<textarea value={newDiscBody} onChange={e => setNewDiscBody(e.target.value)} placeholder="اكتبي تفاصيل سؤالك أو موضوعك..." style={{ background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }} /></label>
                      <button type="submit" className="primary small" style={{ marginTop: "5px", background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}>نشر في المنتدى</button>
                    </form>

                    {discussions.length === 0 ? (
                      <Empty>لا توجد مناقشات منشورة حالياً.</Empty>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                        {discussions.map(d => (
                          <div key={d.id} style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, padding: "14px", borderRadius: "12px" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "5px" }}>
                              <b style={{ color: "#ffffff" }}>{d.title}</b>
                              <small style={{ color: THEME.gold }}>{d.student?.full_name || "مشارِكة"}</small>
                            </div>
                            <p style={{ margin: "5px 0 0", fontSize: "0.9rem", color: THEME.textSecondary }}>{d.body}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {tab === "reports" && !isDoctor && (
                  <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
                    <h2 style={{ color: THEME.emeraldBright }}>تقارير الأداء</h2>
                    {studentReports.length === 0 ? (
                      <Empty>لا توجد تقارير مسجلة بعد.</Empty>
                    ) : (
                      studentReports.map((r, i) => (
                        <div key={i} className="task" style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, borderRadius: "10px", padding: "12px", marginBottom: "10px" }}>
                          <b style={{ color: THEME.gold }}>{r.title || r.report_title || "تقرير أداء"}</b>
                          <p style={{ whiteSpace: "pre-wrap", lineHeight: "1.8", color: THEME.textPrimary }}>{r.summary || r.report_body || ""}</p>
                        </div>
                      ))
                    )}
                  </section>
                )}

                {tab === "competitions" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
                    <section className="card" style={{ border: `2px solid ${THEME.gold}`, background: THEME.bgCard, color: THEME.textPrimary }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                        <h2 style={{ margin: 0, color: THEME.gold }}>🏅 تكريم اليوم</h2>
                        <span style={{ background: THEME.goldSoft, color: THEME.gold, padding: "4px 12px", borderRadius: "20px", fontSize: "0.82rem", fontWeight: "bold", border: `1px solid ${THEME.borderGold}` }}>
                          {currentStudyDayKey}
                        </span>
                      </div>

                      {pinnedDayHonoreeId && (
                        <div style={{ background: THEME.goldSoft, border: `1px solid ${THEME.gold}`, borderRadius: "12px", padding: "12px 16px", marginBottom: "14px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                          <div>
                            <b style={{ color: THEME.gold }}>🎖️ وسام تكريم اليوم المثبت من الدكتور: {pinnedHonoreeName}</b>
                          </div>
                          {isDoctor && (
                            <button
                              type="button"
                              className="soft small"
                              style={{ background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }}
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
                        <div style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, borderRadius: "12px", padding: "14px", marginBottom: "14px" }}>
                          <b style={{ display: "block", color: THEME.gold, marginBottom: "8px", fontSize: "0.92rem" }}>
                            تثبيت وسام تكريم اليوم لطالبة:
                          </b>
                          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
                            <select
                              value={pinnedDayHonoreeId}
                              onChange={e => setPinnedDayHonoreeId(e.target.value)}
                              style={{ padding: "8px 12px", borderRadius: "8px", border: `1px solid ${THEME.border}`, minWidth: "220px", background: THEME.bgMain, color: "#fff" }}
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
                              style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}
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
                                background: isPinned ? THEME.goldSoft : idx === 0 ? THEME.emeraldSoft : THEME.bgCardAlt,
                                border: `1px solid ${isPinned || idx === 0 ? THEME.gold : THEME.border}`,
                                borderRadius: "10px",
                                padding: "10px 14px",
                                marginBottom: "8px",
                                alignItems: "center",
                                gap: "10px",
                                flexWrap: "wrap"
                              }}
                            >
                              <div>
                                <b style={{ color: "#ffffff" }}>
                                  {isPinned ? "🎖️ وسام الدكتور المثبت: " : idx === 0 ? "🥇 الأولى اليوم: " : `${idx + 1}. `}
                                  {info.name}
                                </b>
                              </div>
                              <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                                <span className="points" style={{ background: THEME.goldSoft, color: THEME.gold }}>{formatDurationHoursMins(info.totalMins)}</span>
                                {isDoctor && (
                                  <button
                                    type="button"
                                    className="primary small"
                                    style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}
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
                      <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}`, borderRight: `4px solid ${THEME.emerald}` }}>
                        <h2 style={{ color: THEME.emeraldBright }}>🏆 إنجاز الأسبوع</h2>
                        <p className="muted" style={{ marginBottom: "12px", fontSize: "0.85rem", color: THEME.textMuted }}>إجمالي الساعات المعتمدة خلال آخر 7 أيام.</p>
                        {weeklyHonorStats.length === 0 ? (
                          <Empty>لا توجد إنجازات أسبوعية مسجلة بعد.</Empty>
                        ) : (
                          weeklyHonorStats.map(([uid, info], idx) => (
                            <div className="listrow" key={uid} style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, borderRadius: "8px", padding: "8px 12px", marginBottom: "6px" }}>
                              <div><b style={{ color: "#ffffff" }}>{idx === 0 ? "🏆 الأولى أسبوعياً: " : `${idx + 1}. `} {info.name}</b></div>
                              <span className="points" style={{ background: THEME.goldSoft, color: THEME.gold }}>{formatDurationHoursMins(info.totalMins)}</span>
                            </div>
                          ))
                        )}
                      </section>

                      <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}`, borderRight: `4px solid ${THEME.gold}` }}>
                        <h2 style={{ color: THEME.gold }}>🗓️ إنجاز الشهر</h2>
                        <p className="muted" style={{ marginBottom: "12px", fontSize: "0.85rem", color: THEME.textMuted }}>إجمالي الساعات المعتمدة خلال الشهر الحالي.</p>
                        {monthlyHonorStats.length === 0 ? (
                          <Empty>لا توجد إنجازات شهرية مسجلة بعد.</Empty>
                        ) : (
                          monthlyHonorStats.map(([uid, info], idx) => (
                            <div className="listrow" key={uid} style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, borderRadius: "8px", padding: "8px 12px", marginBottom: "6px" }}>
                              <div><b style={{ color: "#ffffff" }}>{idx === 0 ? "👑 الأولى شهرياً: " : `${idx + 1}. `} {info.name}</b></div>
                              <span className="points" style={{ background: THEME.goldSoft, color: THEME.gold }}>{formatDurationHoursMins(info.totalMins)}</span>
                            </div>
                          ))
                        )}
                      </section>
                    </div>

                    <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `2px solid ${THEME.emerald}` }}>
                      <h2 style={{ color: THEME.emeraldBright, marginTop: 0 }}>⏱️ سجل ساعات المذاكرة الشامل لكل طالبة (اليوم · الأسبوع · الشهر)</h2>
                      <p className="muted" style={{ marginBottom: "14px", fontSize: "0.86rem", color: THEME.textMuted }}>
                        يعرض جميع الطالبات المسجلات وساعات مذاكرتهن الفعلية في اليوم والأسبوع والشهر بشكل دقيق ومباشر.
                      </p>
                      {(() => {
                        const allStudentIds = new Set<string>();
                        members.filter(m => m.status === "active").forEach(m => { if (m.student_id) allStudentIds.add(m.student_id); });
                        todayStats.forEach(([uid]) => allStudentIds.add(uid));
                        weeklyHonorStats.forEach(([uid]) => allStudentIds.add(uid));
                        monthlyHonorStats.forEach(([uid]) => allStudentIds.add(uid));

                        const rows = Array.from(allStudentIds).map(uid => {
                          const dMins = todayStats.find(([id]) => id === uid)?.[1]?.totalMins || 0;
                          const wMins = weeklyHonorStats.find(([id]) => id === uid)?.[1]?.totalMins || dMins;
                          const mMins = monthlyHonorStats.find(([id]) => id === uid)?.[1]?.totalMins || wMins;
                          return {
                            uid,
                            name: resolveStudentDisplayName(uid),
                            dMins,
                            wMins,
                            mMins
                          };
                        }).sort((a, b) => b.mMins - a.mMins || b.wMins - a.wMins || b.dMins - a.dMins);

                        if (rows.length === 0) {
                          return <Empty>لا توجد بيانات طالبات مسجلة بعد.</Empty>;
                        }

                        return (
                          <div style={{ overflowX: "auto" }}>
                            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "right", fontSize: "0.9rem" }}>
                              <thead>
                                <tr style={{ background: THEME.bgCardAlt, borderBottom: `2px solid ${THEME.gold}` }}>
                                  <th style={{ padding: "10px 12px", color: THEME.gold }}>#</th>
                                  <th style={{ padding: "10px 12px", color: "#ffffff" }}>اسم الطالبة</th>
                                  <th style={{ padding: "10px 12px", color: THEME.emeraldBright }}>ساعات اليوم</th>
                                  <th style={{ padding: "10px 12px", color: THEME.emeraldBright }}>ساعات الأسبوع</th>
                                  <th style={{ padding: "10px 12px", color: THEME.gold }}>ساعات الشهر</th>
                                </tr>
                              </thead>
                              <tbody>
                                {rows.map((r, i) => (
                                  <tr key={r.uid} style={{ borderBottom: `1px solid ${THEME.border}`, background: i % 2 === 0 ? "transparent" : "rgba(255,255,255,0.02)" }}>
                                    <td style={{ padding: "10px 12px", color: THEME.textMuted, fontWeight: "bold" }}>{i + 1}</td>
                                    <td style={{ padding: "10px 12px", color: "#ffffff", fontWeight: "bold" }}>{r.name}</td>
                                    <td style={{ padding: "10px 12px", color: THEME.textSecondary }}>{formatDurationHoursMins(r.dMins)}</td>
                                    <td style={{ padding: "10px 12px", color: THEME.textSecondary }}>{formatDurationHoursMins(r.wMins)}</td>
                                    <td style={{ padding: "10px 12px", color: THEME.gold, fontWeight: "bold" }}>{formatDurationHoursMins(r.mMins)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        );
                      })()}
                    </section>

                    <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
                      <h2 style={{ color: THEME.emeraldBright }}>🌟 لوحة الشرف العامة (النقاط التراكمية)</h2>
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
                            <div className="listrow" key={l.student_id || idx} style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, borderRadius: "8px", padding: "8px 12px", marginBottom: "6px" }}>
                              <div><b style={{ color: "#ffffff" }}>{rankLabel}{displayName}</b></div>
                              <span className="points" style={{ background: THEME.goldSoft, color: THEME.gold }}>{(Number(l.total_points) || 0) > 0 ? Number(l.total_points) : (bonusPointsByStudent[l.student_id] ?? 0)} نقطة</span>
                            </div>
                          );
                        })
                      )}
                    </section>
                  </div>
                )}

                {tab === "notifications" && !isDoctor && (
                  <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "14px" }}>
                      <h2 style={{ margin: 0, color: THEME.emeraldBright }}>الإشعارات</h2>
                      {notifications.length > 0 && (
                        <button type="button" className="soft small" style={{ background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}` }} onClick={markAllNotificationsRead}>
                          تحديد الكل كمقروء
                        </button>
                      )}
                    </div>
                    {notifications.length === 0 ? <Empty>لا توجد إشعارات جديدة.</Empty> : notifications.map(n => (
                      <div
                        key={n.id}
                        className="task"
                        style={{ background: THEME.bgCardAlt, opacity: n.is_read ? 0.72 : 1, borderRight: n.is_read ? `3px solid ${THEME.border}` : `3px solid ${THEME.gold}`, borderRadius: "10px", padding: "12px", marginBottom: "10px" }}
                      >
                        <b style={{ color: "#ffffff" }}>{n.title || "تنبيه"} {n.is_read ? <small style={{ color: THEME.textMuted }}>(مقروء)</small> : null}</b>
                        <p style={{ color: THEME.textSecondary, margin: "6px 0 0" }}>{n.body}</p>
                      </div>
                    ))}
                  </section>
                )}

                {tab === "profile" && !isDoctor && (
                  <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
                    <h2 style={{ color: THEME.emeraldBright }}>ملفي الشخصي</h2>
                    <p><b>الاسم:</b> {profile.full_name}</p>
                    <p><b>المستوى الحالي:</b> <span style={{ color: THEME.gold }}>{levelInfo.title}</span></p>
                    <p><b>إجمالي النقاط التراكمية:</b> <span style={{ color: THEME.emeraldBright }}>{totalPoints} نقطة</span></p>
                  </section>
                )}

                {tab === "ibadah" && !isDoctor && (
                  <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                      <h2 style={{ margin: 0, color: THEME.emeraldBright }}>جدول العبادات والورد اليومي</h2>
                      <button type="button" className="soft small" style={{ background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}` }} onClick={refreshTodayTasksAndIbadah}>
                        تحديث عبادات اليوم (حفظ النقاط)
                      </button>
                    </div>
                    <p className="muted" style={{ color: THEME.textMuted }}>كل عبادة تنجزينها اليوم تضيف <b>+10 نقاط</b> تلقائياً إلى نقاطك التراكمية.</p>

                    {currentAzkarBanner && (
                      <div
                        style={{
                          background: currentAzkarBanner.done ? THEME.emeraldSoft : THEME.goldSoft,
                          border: `1px solid ${currentAzkarBanner.done ? THEME.emerald : THEME.gold}`,
                          borderRadius: "12px",
                          padding: "12px 16px",
                          marginBottom: "16px",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "10px",
                          flexWrap: "wrap"
                        }}
                      >
                        <b style={{ color: "#ffffff", fontSize: "0.92rem" }}>
                          {currentAzkarBanner.text}
                          {currentAzkarBanner.done ? " — (تم التسجيل ✅)" : ""}
                        </b>
                        <button
                          type="button"
                          className="primary small"
                          style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}
                          onClick={() => setAzkarModalType(currentAzkarBanner.type)}
                        >
                          {currentAzkarBanner.done ? "إعادة قراءة الأذكار" : "قراءة الأذكار الآن"}
                        </button>
                      </div>
                    )}

                    <div style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, borderRadius: "14px", padding: "16px", marginBottom: "18px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "12px" }}>
                        <h3 style={{ margin: 0, color: THEME.gold }}>📖 متابعة ورد القرآن اليومي التراكمي</h3>
                        <span style={{ background: isTodayWirdCompleted ? THEME.emeraldSoft : THEME.goldSoft, color: isTodayWirdCompleted ? THEME.emeraldBright : THEME.gold, padding: "4px 12px", borderRadius: "20px", fontSize: "0.82rem", fontWeight: "bold" }}>
                          {isTodayWirdCompleted ? "✅ تم إتمام ورد اليوم" : "⏳ ورد اليوم بانتظار الإتمام"}
                        </span>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "10px", marginBottom: "12px" }}>
                        <label style={{ fontSize: "0.84rem", fontWeight: "bold", color: THEME.textSecondary }}>
                          نظام الورد اليومي
                          <select
                            value={quranTracker.unitType}
                            onChange={e =>
                              saveQuranTracker({
                                ...quranTracker,
                                unitType: e.target.value as "quarter" | "page" | "half_juz"
                              })
                            }
                            style={{ marginTop: "4px", width: "100%", padding: "8px", borderRadius: "8px", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }}
                          >
                            <option value="quarter">ربع حزب يومياً</option>
                            <option value="page">صفحة يومياً</option>
                            <option value="half_juz">نصف جزء يومياً</option>
                          </select>
                        </label>

                        <label style={{ fontSize: "0.84rem", fontWeight: "bold", color: THEME.textSecondary }}>
                          بداية الورد الحالي
                          <input
                            value={quranTracker.customStartLabel}
                            onChange={e =>
                              saveQuranTracker({
                                ...quranTracker,
                                customStartLabel: e.target.value
                              })
                            }
                            placeholder="مثال: البقرة — الربع الأول"
                            style={{ marginTop: "4px", width: "100%", padding: "8px", borderRadius: "8px", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }}
                          />
                        </label>
                      </div>

                      <div style={{ background: THEME.bgMain, border: `1px solid ${THEME.border}`, borderRadius: "10px", padding: "12px", marginBottom: "12px" }}>
                        <div style={{ fontSize: "0.92rem", marginBottom: "6px", color: "#fff" }}>
                          <b>ورد اليوم المطلوب:</b> <span style={{ color: THEME.emeraldBright }}>{todayWirdLabel}</span>
                        </div>
                        <div style={{ fontSize: "0.86rem", color: THEME.textMuted }}>
                          <b>ورد الغد التالي تلقائياً:</b> {nextDayWirdLabel}
                        </div>
                      </div>

                      <button
                        type="button"
                        className="primary small"
                        style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}
                        disabled={isTodayWirdCompleted}
                        onClick={completeTodayQuranWird}
                      >
                        {isTodayWirdCompleted ? "تم تسجيل ورد اليوم" : "إتمام ورد اليوم والانتقال للورد التالي"}
                      </button>
                    </div>

                    <div className="grid2">
                      {[
                        ["fajr", "صلاة الفجر في وقتها"],
                        ["dhuhr", "صلاة الظهر في وقتها"],
                        ["asr", "صلاة العصر في وقتها"],
                        ["maghrib", "صلاة المغرب في وقتها"],
                        ["isha", "صلاة العشاء في وقتها"],
                        ["qiyam", "قيام الليل"],
                        ["duha", "صلاة الضحى"],
                        ["azkarSabah", "أذكار الصباح"],
                        ["azkarMasaa", "أذكار المساء"],
                        ["quran", "قراءة الورد القرآني"]
                      ].map(([key, label]) => (
                        <label key={key} className="checkRow" style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, color: "#ffffff" }}>
                          <input type="checkbox" checked={ibadah[key as keyof typeof ibadah]} onChange={() => toggleIbadahKey(key as keyof typeof ibadah)} />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>
                  </section>
                )}

                {tab === "challenge_100" && (
                  <Challenge100TrackerWidget
                    isDoctor={Boolean(isDoctor)}
                    challenge100StartKey={challenge100StartKey}
                    totalDays={challenge100Stats.totalDays}
                    elapsedDays={challenge100Stats.elapsedDays}
                    remainingDays={challenge100Stats.remainingDays}
                    targetHours={challenge100Stats.targetHours}
                    ranked={challenge100Stats.ranked}
                    breakerStudentId={challenge100Stats.breakerStudentId}
                    breakerName={challenge100Stats.breakerName}
                    myHours={challenge100Stats.myHours}
                    myRemainingHours={challenge100Stats.myRemainingHours}
                    myPct={challenge100Stats.myPct}
                    onTrack={challenge100Stats.onTrack}
                    expectedHoursByToday={challenge100Stats.expectedHoursByToday}
                    myRankPosition={challenge100Stats.myRankPosition}
                    myTodayStudyDayMinutes={challenge100Stats.myTodayStudyDayMinutes}
                    myCumulativePoints={challenge100Stats.myCumulativePoints}
                    studentId={session?.user?.id || profile?.id || ""}
                    onSetFirstBreaker={handleSetFirstBreaker}
                    onResetChallengeWindow={handleReset100ChallengeWindow}
                    onSubmitToDoctor={handleSubmitToDoctor}
                  />
                )}

                {tab === "daily_report" && isDoctor && (
                  <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
                    <h2 style={{ color: THEME.emeraldBright }}>إرسال تقرير إنجاز للطالبة</h2>
                    <form className="form" onSubmit={sendStudentAchievementReport}>
                      <label style={{ color: THEME.textSecondary }}>
                        اختر الطالبة
                        <select
                          value={achStudentId}
                          onChange={e => setAchStudentId(e.target.value)}
                          required
                          style={{ padding: "10px", borderRadius: "8px", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}`, width: "100%", marginTop: "4px" }}
                        >
                          <option value="">-- اختر طالبة --</option>
                          {members.filter(m => m.status === "active").map(m => (
                            <option key={m.student_id} value={m.student_id}>{m.student?.full_name || m.student_id}</option>
                          ))}
                        </select>
                      </label>

                      <label style={{ color: THEME.textSecondary }}>
                        نقاط إضافية أو محدثة (اختياري)
                        <input
                          type="number"
                          value={achPointsInput}
                          onChange={e => setAchPointsInput(e.target.value)}
                          placeholder="مثال: 20"
                          style={{ marginTop: "4px", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}` }}
                        />
                      </label>

                      <label style={{ color: THEME.textSecondary }}>
                        رسالة أو توجيه خاص للطالبة (اختياري — يتم توليد رسالة تشجيعية تلقائياً إذا تُرك فارغاً)
                        <textarea
                          rows={3}
                          value={achDoctorNote}
                          onChange={e => setAchDoctorNote(e.target.value)}
                          placeholder="اكتب ملاحظتك أو تشجيعك للطالبة..."
                          style={{ marginTop: "4px", width: "100%", background: THEME.bgMain, color: "#fff", border: `1px solid ${THEME.border}`, borderRadius: "8px", padding: "10px" }}
                        />
                      </label>

                      <button type="submit" className="primary" disabled={achSending} style={{ marginTop: "10px", background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}>
                        {achSending ? "جارٍ الإرسال..." : "إرسال تقرير الإنجاز للطالبة"}
                      </button>
                    </form>
                  </section>
                )}

                {tab === "requests" && isDoctor && (
                  <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
                    <h2 style={{ color: THEME.emeraldBright }}>طلبات الانضمام للمنصة</h2>
                    {members.length === 0 ? (
                      <Empty>لا توجد طلبات انضمام حالياً.</Empty>
                    ) : (
                      members.map(m => (
                        <div className="listrow" key={m.id} style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, borderRadius: "10px", padding: "12px", marginBottom: "10px" }}>
                          <div>
                            <b style={{ color: "#ffffff" }}>{m.student?.full_name || "طالبة"}</b>
                            <small style={{ color: THEME.textMuted }}>الحالة: {membershipStatusArabic(m.status)}</small>
                          </div>
                          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                            {m.status !== "active" && (
                              <button type="button" className="primary small" style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold" }} onClick={() => reviewMember(m.id, "active")}>
                                قبول
                              </button>
                            )}
                            {m.status !== "rejected" && (
                              <button type="button" className="danger small" onClick={() => reviewMember(m.id, "rejected")}>
                                رفض
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </section>
                )}

                {tab === "reviews" && isDoctor && (
                  <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
                    <h2 style={{ color: THEME.emeraldBright }}>مراجعة إنجازات الطلاب</h2>
                    {submissions.length === 0 ? (
                      <Empty>لا توجد تسليمات للمراجعة حالياً.</Empty>
                    ) : (
                      submissions.map(s => (
                        <div className="task" key={s.id} style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, borderRadius: "10px", padding: "12px", marginBottom: "10px" }}>
                          <div className="taskTop">
                            <div>
                              <b style={{ color: "#ffffff" }}>{s.student?.full_name || "طالبة"} — {s.task?.title || "تسليم مذاكرة"}</b>
                              <small style={{ color: THEME.textMuted }}>{s.student_note || ""}</small>
                            </div>
                            <span className={"status " + s.status}>{s.status === "approved" ? "معتمدة" : s.status === "rejected" ? "مرفوضة" : "قيد المراجعة"}</span>
                          </div>
                          {(s.proof_image_url || s.task?.proof_image_url) && (
                            <div style={{ marginTop: "8px" }}>
                              <a href={s.proof_image_url || s.task?.proof_image_url} target="_blank" rel="noreferrer" style={{ color: THEME.gold, fontSize: "0.85rem", fontWeight: "bold" }}>
                                عرض صورة الإثبات
                              </a>
                            </div>
                          )}
                          <div style={{ display: "flex", gap: "8px", marginTop: "10px", flexWrap: "wrap" }}>
                            <button type="button" className="primary small" style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold" }} onClick={() => reviewSubmission(s.id, "approved")}>
                              اعتماد
                            </button>
                            <button type="button" className="danger small" onClick={() => reviewSubmission(s.id, "rejected")}>
                              رفض
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </section>
                )}

                {tab === "announcements" && isDoctor && (
                  <section className="card" style={{ background: THEME.bgCard, color: THEME.textPrimary, border: `1px solid ${THEME.border}` }}>
                    <h2 style={{ color: THEME.emeraldBright }}>الإعلانات المنشورة</h2>
                    {announcements.length === 0 ? (
                      <Empty>لا توجد إعلانات منشورة حالياً.</Empty>
                    ) : (
                      announcements.map(a => (
                        <div key={a.id} className="task" style={{ background: THEME.bgCardAlt, border: `1px solid ${THEME.border}`, borderRadius: "10px", padding: "12px", marginBottom: "10px" }}>
                          <b style={{ color: THEME.gold }}>{a.title}</b>
                          <p style={{ color: THEME.textSecondary, margin: "6px 0 0" }}>{a.body}</p>
                        </div>
                      ))
                    )}
                  </section>
                )}
              </>
            )}

            {proofTask && (
              <div
                style={{
                  position: "fixed",
                  inset: 0,
                  background: "rgba(0, 0, 0, 0.72)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  zIndex: 1000,
                  padding: "16px"
                }}
              >
                <div
                  style={{
                    background: THEME.bgCard,
                    color: THEME.textPrimary,
                    border: `1px solid ${THEME.gold}`,
                    borderRadius: "16px",
                    padding: "24px",
                    maxWidth: "460px",
                    width: "100%",
                    boxShadow: "0 20px 50px rgba(0,0,0,0.5)"
                  }}
                >
                  <h3 style={{ marginTop: 0, color: THEME.gold }}>إرفاق إثبات إنجاز المهمة</h3>
                  <p style={{ fontSize: "0.9rem", color: THEME.textSecondary, marginBottom: "14px" }}>
                    المهمة: <b style={{ color: "#fff" }}>{proofTask.title}</b> — ارفعي صورة للي ذاكرتيه أو حليته قبل الإرسال.
                  </p>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleProofFileSelect}
                    style={{ marginBottom: "12px", width: "100%", color: "#fff" }}
                  />
                  {proofPreview && (
                    <div style={{ marginBottom: "14px", textAlign: "center" }}>
                      <img
                        src={proofPreview}
                        alt="معاينة الإثبات"
                        style={{ maxHeight: "200px", maxWidth: "100%", borderRadius: "10px", border: `1px solid ${THEME.border}` }}
                      />
                    </div>
                  )}
                  <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="soft small"
                      style={{ background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}` }}
                      disabled={proofSubmitting}
                      onClick={closeProofModal}
                    >
                      إلغاء
                    </button>
                    <button
                      type="button"
                      className="primary small"
                      style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}
                      disabled={proofSubmitting || !proofFile}
                      onClick={confirmProofAndSubmitTask}
                    >
                      {proofSubmitting ? "جارٍ الرفع..." : "تأكيد وإرسال للدكتور"}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {azkarModalType && (
              <div
                style={{
                  position: "fixed",
                  inset: 0,
                  background: "rgba(0, 0, 0, 0.72)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  zIndex: 1000,
                  padding: "16px"
                }}
              >
                <div
                  style={{
                    background: THEME.bgCard,
                    color: THEME.textPrimary,
                    border: `1px solid ${THEME.emerald}`,
                    borderRadius: "16px",
                    padding: "24px",
                    maxWidth: "500px",
                    width: "100%",
                    boxShadow: "0 20px 50px rgba(0,0,0,0.5)"
                  }}
                >
                  <h3 style={{ marginTop: 0, color: THEME.emeraldBright }}>
                    {azkarModalType === "sabah" ? "☀️ أذكار الصباح" : "🌙 أذكار المساء"}
                  </h3>
                  <div style={{ lineHeight: "1.9", fontSize: "0.95rem", color: THEME.textSecondary, marginBottom: "18px" }}>
                    <p>• آية الكرسي: ﴿اللَّهُ لَا إِلَهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ...﴾</p>
                    <p>• قراءة سورة الإخلاص والمعوذتين (3 مرات)</p>
                    <p>• سيد الاستغفار: اللهم أنت ربي لا إله إلا أنت، خلقتني وأنا عبدك...</p>
                    <p>• رضيتُ بالله ربّاً، وبالإسلام ديناً، وبمحمد ﷺ نبيّاً (3 مرات)</p>
                    <p>• سبحان الله وبحمده (100 مرة)</p>
                  </div>
                  <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="soft small"
                      style={{ background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}` }}
                      onClick={() => setAzkarModalType(null)}
                    >
                      إغلاق
                    </button>
                    <button
                      type="button"
                      className="primary small"
                      style={{ background: THEME.emerald, color: "#05140e", fontWeight: "bold" }}
                      onClick={() => completeAzkarFromModal(azkarModalType)}
                    >
                      تمت القراءة وتسجيل (+10 نقاط)
                    </button>
                  </div>
                </div>
              </div>
            )}

            {confirmState && (
              <div
                style={{
                  position: "fixed",
                  inset: 0,
                  background: "rgba(0, 0, 0, 0.72)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  zIndex: 1100,
                  padding: "16px"
                }}
              >
                <div
                  style={{
                    background: THEME.bgCard,
                    color: THEME.textPrimary,
                    border: `1px solid ${THEME.gold}`,
                    borderRadius: "16px",
                    padding: "24px",
                    maxWidth: "420px",
                    width: "100%",
                    boxShadow: "0 20px 50px rgba(0,0,0,0.5)"
                  }}
                >
                  <h3 style={{ marginTop: 0, color: THEME.gold }}>{confirmState.title}</h3>
                  <p style={{ fontSize: "0.92rem", color: THEME.textSecondary, marginBottom: "18px", lineHeight: "1.7" }}>
                    {confirmState.description}
                  </p>
                  <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="soft small"
                      style={{ background: THEME.bgCardAlt, color: "#fff", border: `1px solid ${THEME.border}` }}
                      disabled={confirmBusy}
                      onClick={() => setConfirmState(null)}
                    >
                      إلغاء
                    </button>
                    <button
                      type="button"
                      className="danger small"
                      disabled={confirmBusy}
                      onClick={executeConfirmedAction}
                    >
                      {confirmBusy ? "جارٍ التنفيذ..." : confirmState.confirmLabel}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}

function membershipStatusArabic(status?: string) {
  if (status === "active") return "نشطة";
  if (status === "pending") return "قيد الانتظار";
  if (status === "rejected") return "مرفوضة";
  return status || "غير محددة";
}

function Brand() {
  return (
    <div className="brand">
      <div className="mark" style={{ background: THEME.emeraldDark, color: THEME.gold, border: `1px solid ${THEME.gold}` }}>ع</div>
      <div>
        <b style={{ color: "#ffffff" }}>تيم د. عمر جمال</b>
        <small style={{ color: THEME.textMuted }}>منصة المتابعة والإنجاز</small>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="stat" style={{ background: THEME.bgCard, border: `1px solid ${THEME.border}` }}>
      <span style={{ color: THEME.textMuted }}>{label}</span>
      <b style={{ color: THEME.emeraldBright }}>{value}</b>
    </div>
  );
}

function Notice({ children, onDismiss }: { children: ReactNode; onDismiss: () => void }) {
  return (
    <div
      className="notice"
      style={{
        background: THEME.bgCardAlt,
        color: THEME.textPrimary,
        border: `1px solid ${THEME.gold}`,
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "12px"
      }}
    >
      <span>{children}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="إغلاق التنبيه"
        style={{
          background: "transparent",
          border: "none",
          color: THEME.gold,
          fontWeight: "bold",
          cursor: "pointer",
          fontSize: "1rem",
          padding: "0 4px"
        }}
      >
        ✕
      </button>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="empty" style={{ color: THEME.textMuted }}>{children}</p>;
}
