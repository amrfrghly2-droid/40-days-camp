'use client';

import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent, FormEvent, ReactNode } from "react";
import { supabase } from "../lib/supabase";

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

const MAX_SINGLE_SESSION_MINS = 8 * 60; // 480 دقيقة كحد أقصى للجلسة الواحدة لمنع تضخم العداد
const MAX_OPEN_SESSION_AGE_MS = 3 * 60 * 60 * 1000; // 3 ساعات لأي جلسة مفتوحة بلا إغلاق
const MAX_LIVE_STUDYING_AGE_MS = 2 * 60 * 60 * 1000; // ساعتان للظهور في قائمة المذاكرين الآن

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

// يوم المذاكرة يبدأ الساعة 5:00 فجراً بتوقيت القاهرة (00:00 - 04:59 يتبع اليوم السابق)
function getStudyDayKey(dateInput?: string | Date): string {
  const targetDate = dateInput !== undefined ? dateInput : getAuthoritativeNow();
  const cairoParts = getCairoDateParts(targetDate);
  let year = cairoParts.year;
  let month = cairoParts.month;
  let day = cairoParts.day;
  const shiftedHour = cairoParts.hour - 5;

  if (shiftedHour < 0) {
    const prevDate = new Date(Date.UTC(year, month - 1, day - 1));
    year = prevDate.getUTCFullYear();
    month = prevDate.getUTCMonth() + 1;
    day = prevDate.getUTCDate();
  }

  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// تحديد مفتاح يوم المذاكرة الفعلي للجلسة بدقة من الطابع الزمني بتوقيت القاهرة أولاً
function resolveSessionStudyDay(sessionRow: Row): string {
  const refTime = sessionRow.started_at || sessionRow.ended_at || sessionRow.created_at;
  const computedFromTime = refTime ? getStudyDayKey(refTime) : "";
  const rawDay = typeof sessionRow.study_day === "string" ? sessionRow.study_day.slice(0, 10) : "";

  if (computedFromTime) {
    return computedFromTime;
  }
  return rawDay || "";
}

function isValidSessionRow(sessionRow: Row, nowMs: number): boolean {
  if (!sessionRow || !sessionRow.student_id) return false;
  const startedMs = sessionRow.started_at ? new Date(sessionRow.started_at).getTime() : NaN;
  const isOpen = sessionRow.status === "active" && !sessionRow.ended_at;

  // تجاهل الجلسات المفتوحة المعلقة التي مر عليها أكثر من 3 ساعات دون إغلاق
  if (isOpen && !Number.isNaN(startedMs) && (nowMs - startedMs) > MAX_OPEN_SESSION_AGE_MS) {
    return false;
  }

  // تجاهل الطوابع الزمنية المستقبلية غير المنطقية
  if (!Number.isNaN(startedMs) && startedMs > nowMs + 5 * 60 * 1000) {
    return false;
  }

  const mins = Number(sessionRow.focus_minutes) || 0;
  const sec = Number(sessionRow.accumulated_seconds) || 0;
  if (mins <= 0 && sec <= 0 && !isOpen) {
    return false;
  }

  return true;
}

function getSessionMinutesAccurate(
  sessionRow: Row,
  nowMs: number,
  isCurrentUserActiveTask: boolean,
  activeTaskSeconds: number
): number {
  const isOpen = sessionRow.status === "active" && !sessionRow.ended_at;
  const rawFocus = Number(sessionRow.focus_minutes);
  const rawSec = Number(sessionRow.accumulated_seconds);

  let savedMins = 0;
  if (Number.isFinite(rawFocus) && rawFocus > 0) {
    savedMins = Math.floor(rawFocus);
  } else if (Number.isFinite(rawSec) && rawSec > 0) {
    savedMins = Math.floor(rawSec / 60);
  }

  savedMins = Math.min(MAX_SINGLE_SESSION_MINS, Math.max(0, savedMins));

  const liveElapsedMins =
    isOpen && isCurrentUserActiveTask
      ? Math.min(MAX_SINGLE_SESSION_MINS, Math.floor(activeTaskSeconds / 60))
      : 0;

  return Math.max(savedMins, liveElapsedMins);
}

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

  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState("");
  const [editTaskSubject, setEditTaskSubject] = useState("القرآن الكريم");

  const [doctorMsgTitle, setDoctorMsgTitle] = useState("");
  const [doctorMsgBody, setDoctorMsgBody] = useState("");

  const [replyText, setReplyText] = useState("");
  const [replyingToStudentId, setReplyingToStudentId] = useState<string | null>(null);

  const [newDiscTitle, setNewDiscTitle] = useState("");
  const [newDiscBody, setNewDiscBody] = useState("");

  const [activeTimerTaskId, setActiveTimerTaskId] = useState<string | null>(null);
  const [activeLiveSessionId, setActiveLiveSessionId] = useState<string | null>(null);
  const [taskSeconds, setTaskSeconds] = useState(0);
  const [taskSecondsById, setTaskSecondsById] = useState<Record<string, number>>({});

  const [backlogSubject, setBacklogSubject] = useState("");
  const [backlogLessons, setBacklogLessons] = useState("");
  const [backlogDays, setBacklogDays] = useState("");
  const [backlogPlan, setBacklogPlan] = useState<{ subject: string; daily: number; lessons: number; days: number } | null>(null);

  const [pomoSeconds, setPomoSeconds] = useState(60 * 60);
  const [pomoRunning, setPomoRunning] = useState(false);
  const [pomoMode, setPomoMode] = useState<"focus" | "break">("focus");
  const [pomoEndAt, setPomoEndAt] = useState<number | null>(null);

  const [ibadah, setIbadah] = useState({
    fajr: false, dhuhr: false, asr: false, maghrib: false, isha: false, azkarSabah: false, azkarMasaa: false, quran: false
  });

  const [proofTask, setProofTask] = useState<Row | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string>("");
  const [proofSubmitting, setProofSubmitting] = useState(false);

  const [studentAiMode, setStudentAiMode] = useState<"explain" | "organize">("explain");
  const [studentAiPrompt, setStudentAiPrompt] = useState("");
  const [studentAiReply, setStudentAiReply] = useState("");
  const [studentAiTasks, setStudentAiTasks] = useState<{ subject: string; title: string }[]>([]);
  const [studentAiLoading, setStudentAiLoading] = useState(false);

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

  const [reqSubjects, setReqSubjects] = useState("");
  const [reqHours, setReqHours] = useState("");
  const [reqBacklogs, setReqBacklogs] = useState("");
  const [reqNotes, setReqNotes] = useState("");
  const [reqSending, setReqSending] = useState(false);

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

  const [taskFilterTab, setTaskFilterTab] = useState<"today" | "tomorrow" | "week" | "completed">("today");
  const [myTaskSchedule, setMyTaskSchedule] = useState<"today" | "tomorrow">("today");

  const [todayAchievementRows, setTodayAchievementRows] = useState<TodayAchievementRow[]>([
    { id: "ach-row-1", subject: "القرآن الكريم", activityType: "حفظ ومراجعة", sourceBook: "", completedCount: "" }
  ]);
  const [tomorrowPlanRows, setTomorrowPlanRows] = useState<TomorrowPlanRow[]>([
    { id: "plan-row-1", subject: "الفيزياء", sourceBook: "", planDetails: "" }
  ]);
  const [platformSyncNotes, setPlatformSyncNotes] = useState<string>("");
  const [copiedAiPayload, setCopiedAiPayload] = useState<boolean>(false);
  const [sendingDailyPayload, setSendingDailyPayload] = useState<boolean>(false);
  const [copiedInboxNoteId, setCopiedInboxNoteId] = useState<string | null>(null);

  const [archivedNoteIds, setArchivedNoteIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("qemma_doctor_archived_notes");
      return saved ? JSON.parse(saved) : [];
    } catch (_e) {
      return [];
    }
  });
  const [showArchivedNotes, setShowArchivedNotes] = useState<boolean>(false);

  // بداية تحدي الـ 100 ساعة من الساعة 5:00 فجراً
  const [challenge100StartKey, setChallenge100StartKey] = useState<string>(() => {
    try {
      return localStorage.getItem("qemma_100h_start_day") || getStudyDayKey(getAuthoritativeNow());
    } catch (_e) {
      return getStudyDayKey(getAuthoritativeNow());
    }
  });
  const [firstBreakerStudentId, setFirstBreakerStudentId] = useState<string>(() => {
    try {
      return localStorage.getItem("qemma_100h_first_breaker") || "";
    } catch (_e) {
      return "";
    }
  });
  const [selectedBadgeTitle, setSelectedBadgeTitle] = useState<string>(() => {
    try {
      return localStorage.getItem("qemma_selected_badge") || "بطل الاستمرارية";
    } catch (_e) {
      return "بطل الاستمرارية";
    }
  });
  const [dailyMissionDone, setDailyMissionDone] = useState<boolean>(false);
  const [doctorDailyMessage, setDoctorDailyMessage] = useState<string>(() => {
    try {
      return localStorage.getItem("qemma_doctor_daily_msg") || "أبطال القمة، ابدأوا اليوم بتركيز وثبات من 5 الفجر وربنا يفتح عليكم ويكرمكم بأعلى الدرجات!";
    } catch (_e) {
      return "أبطال القمة، ابدأوا اليوم بتركيز وثبات من 5 الفجر وربنا يفتح عليكم ويكرمكم بأعلى الدرجات!";
    }
  });
  const [doctorDailyMsgDraft, setDoctorDailyMsgDraft] = useState<string>("");
  const [confessionInput, setConfessionInput] = useState<string>("");
  const [confessionBlocked, setConfessionBlocked] = useState<string>("");
  const [confessionHelpSubject, setConfessionHelpSubject] = useState<string>("الفيزياء");
  const [confessionTomorrowGoal, setConfessionTomorrowGoal] = useState<string>("");
  const [confessionAnon, setConfessionAnon] = useState<boolean>(true);
  const [confessionsList, setConfessionsList] = useState<{ id: string; author: string; text: string; dayKey: string }[]>(() => {
    try {
      const raw = localStorage.getItem("qemma_study_confessions");
      return raw ? JSON.parse(raw) : [];
    } catch (_e) {
      return [];
    }
  });
  const [cumulativeIbadahPoints, setCumulativeIbadahPoints] = useState<number>(() => {
    try {
      const raw = localStorage.getItem("qemma_ibadah_cumulative_points");
      return raw ? Number(raw) || 0 : 0;
    } catch (_e) {
      return 0;
    }
  });
  const [lastIbadahCountedDay, setLastIbadahCountedDay] = useState<string>(() => {
    try {
      return localStorage.getItem("qemma_ibadah_last_counted_day") || "";
    } catch (_e) {
      return "";
    }
  });

  const toggleArchiveDoctorNote = (noteId: string) => {
    setArchivedNoteIds(prev => {
      const next = prev.includes(noteId) ? prev.filter(id => id !== noteId) : [...prev, noteId];
      localStorage.setItem("qemma_doctor_archived_notes", JSON.stringify(next));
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

  const availableSubjects = [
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
    "التوحيد"
  ];

  const activityTypes = ["شرح", "حفظ", "مراجعة", "حل", "حفظ ومراجعة", "شرح وحل"];

  const [currentStudyDayKey, setCurrentStudyDayKey] = useState<string>(() => getStudyDayKey(getAuthoritativeNow()));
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
    localStorage.setItem("qemma_task_seconds_map", JSON.stringify(nextMap));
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
      fajr: false, dhuhr: false, asr: false, maghrib: false, isha: false, azkarSabah: false, azkarMasaa: false, quran: false
    };

    try {
      Object.keys(localStorage).forEach((k) => {
        if ((k.startsWith("qemma_ibadah_") && k !== dayKey) || k === "qemma_ibadah") {
          localStorage.removeItem(k);
        }
      });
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
            azkarSabah: Boolean(data.azkar_sabah),
            azkarMasaa: Boolean(data.azkar_masaa),
            quran: Boolean(data.quran)
          };
          setIbadah(fromDb);
          localStorage.setItem(dayKey, JSON.stringify(fromDb));
        } else {
          setIbadah(emptyIbadah);
          localStorage.removeItem(dayKey);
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
    localStorage.setItem(`qemma_ibadah_${currentStudyDayKey}`, JSON.stringify(updated));
    void syncIbadahToSupabase(updated, currentStudyDayKey);
  };

  const resetTodayIbadah = async () => {
    const emptyIbadah = {
      fajr: false, dhuhr: false, asr: false, maghrib: false, isha: false, azkarSabah: false, azkarMasaa: false, quran: false
    };
    setIbadah(emptyIbadah);
    localStorage.setItem(`qemma_ibadah_${currentStudyDayKey}`, JSON.stringify(emptyIbadah));
    await syncIbadahToSupabase(emptyIbadah, currentStudyDayKey);
    setMessage("تم تحديث جدول العبادات لبدء يوم جديد مع الحفاظ على رصيد نقاطك التراكمي!");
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
        text: "☀️ وقت أذكار الصباح! اضغط هنا لقراءة أذكار الصباح وتسجيلها (+10 نقاط)"
      };
    }
    if (hour >= 15 && hour < 23) {
      return {
        type: "masaa" as const,
        done: ibadah.azkarMasaa,
        text: "🌙 وقت أذكار المساء! اضغط هنا لقراءة أذكار المساء وتسجيلها (+10 نقاط)"
      };
    }
    return null;
  }, [ibadah.azkarSabah, ibadah.azkarMasaa]);

  const completeAzkarFromModal = (type: "sabah" | "masaa") => {
    const key = type === "sabah" ? "azkarSabah" : "azkarMasaa";
    if (!ibadah[key]) {
      const updated = { ...ibadah, [key]: true };
      setIbadah(updated);
      localStorage.setItem(`qemma_ibadah_${currentStudyDayKey}`, JSON.stringify(updated));
      void syncIbadahToSupabase(updated, currentStudyDayKey);
    }
    setAzkarModalType(null);
    setMessage(
      type === "sabah"
        ? "تقبّل الله منك! تم تسجيل أذكار الصباح (+10 نقاط)."
        : "تقبّل الله منك! تم تسجيل أذكار المساء (+10 نقاط)."
    );
  };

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
      const parsed = JSON.parse(savedTimer) as {
        taskId: string;
        startedAt: number;
        baseSeconds?: number;
        sessionId?: string;
      };
      if (parsed?.taskId && parsed?.startedAt) {
        setActiveTimerTaskId(parsed.taskId);
        if (parsed.sessionId) setActiveLiveSessionId(parsed.sessionId);
        const runSec = Math.min(8 * 3600, Math.max(0, Math.floor((Date.now() - parsed.startedAt) / 1000)));
        const totalSec = (Number(parsed.baseSeconds) || 0) + runSec;
        setTaskSeconds(totalSec);
      }
    } catch (_e) {}
  }, []);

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
      const runSec = Math.min(8 * 3600, Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
      setTaskSeconds(baseSec + runSec);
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
  }, [activeTimerTaskId, taskSecondsById]);

  const persistPomoState = (next: {
    running: boolean;
    mode: "focus" | "break";
    seconds: number;
    endAt: number | null;
  }) => {
    localStorage.setItem("qemma_pomo_state", JSON.stringify(next));
  };

  useEffect(() => {
    const savedPomo = localStorage.getItem("qemma_pomo_state");
    if (!savedPomo) return;
    try {
      const parsed = JSON.parse(savedPomo) as {
        running?: boolean;
        mode?: "focus" | "break";
        seconds?: number;
        endAt?: number | null;
      };
      const modeVal: "focus" | "break" = parsed.mode === "break" ? "break" : "focus";
      if (parsed.running && parsed.endAt) {
        const remainingSec = Math.ceil((parsed.endAt - Date.now()) / 1000);
        if (remainingSec > 0) {
          setPomoMode(modeVal);
          setPomoSeconds(remainingSec);
          setPomoEndAt(parsed.endAt);
          setPomoRunning(true);
          return;
        }
        const nextMode: "focus" | "break" = modeVal === "focus" ? "break" : "focus";
        const nextSecs = nextMode === "focus" ? 60 * 60 : 10 * 60;
        setPomoMode(nextMode);
        setPomoSeconds(nextSecs);
        setPomoEndAt(null);
        setPomoRunning(false);
        persistPomoState({ running: false, mode: nextMode, seconds: nextSecs, endAt: null });
        setMessage(
          modeVal === "focus"
            ? "عاش يا بطل! انتهت ساعة التركيز أثناء غيابك، خذ 10 دقائق استراحة."
            : "انتهت الاستراحة! يلا نكمل ساعة تركيز جديدة."
        );
        return;
      }
      setPomoMode(modeVal);
      if (typeof parsed.seconds === "number" && parsed.seconds > 0) {
        setPomoSeconds(parsed.seconds);
      }
      setPomoRunning(false);
      setPomoEndAt(null);
    } catch (_e) {}
  }, []);

  useEffect(() => {
    if (!pomoRunning) return;

    const targetEnd = pomoEndAt ?? Date.now() + pomoSeconds * 1000;
    if (!pomoEndAt) {
      setPomoEndAt(targetEnd);
      persistPomoState({ running: true, mode: pomoMode, seconds: pomoSeconds, endAt: targetEnd });
    }

    const syncPomo = () => {
      const rem = Math.max(0, Math.ceil((targetEnd - Date.now()) / 1000));
      if (rem > 0) {
        setPomoSeconds(rem);
        persistPomoState({ running: true, mode: pomoMode, seconds: rem, endAt: targetEnd });
        return;
      }

      if (pomoMode === "focus") {
        const breakSecs = 10 * 60;
        const breakEnd = Date.now() + breakSecs * 1000;
        setPomoMode("break");
        setPomoSeconds(breakSecs);
        setPomoEndAt(breakEnd);
        persistPomoState({ running: true, mode: "break", seconds: breakSecs, endAt: breakEnd });
        setMessage("عاش يا بطل! خلصت ساعة كاملة من التركيز، خذ 10 دقائق استراحة لتجديد طاقتك والأذكار.");
      } else {
        const focusSecs = 60 * 60;
        const focusEnd = Date.now() + focusSecs * 1000;
        setPomoMode("focus");
        setPomoSeconds(focusSecs);
        setPomoEndAt(focusEnd);
        persistPomoState({ running: true, mode: "focus", seconds: focusSecs, endAt: focusEnd });
        setMessage("انتهت الاستراحة! يلا بينا نكمل ساعة جديدة في رحلة القمة.");
      }
    };

    syncPomo();
    const id = window.setInterval(syncPomo, 1000);
    const onWake = () => syncPomo();
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);

    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
    };
  }, [pomoRunning, pomoEndAt, pomoMode, pomoSeconds]);

  const handleTogglePomo = async () => {
    if (pomoRunning) {
      const rem = pomoEndAt ? Math.max(0, Math.ceil((pomoEndAt - Date.now()) / 1000)) : pomoSeconds;
      setPomoRunning(false);
      setPomoEndAt(null);
      setPomoSeconds(rem);
      persistPomoState({ running: false, mode: pomoMode, seconds: rem, endAt: null });
    } else {
      const secs = pomoSeconds > 0 ? pomoSeconds : (pomoMode === "focus" ? 60 * 60 : 10 * 60);
      const nextEnd = Date.now() + secs * 1000;
      setPomoSeconds(secs);
      setPomoEndAt(nextEnd);
      setPomoRunning(true);
      persistPomoState({ running: true, mode: pomoMode, seconds: secs, endAt: nextEnd });

      if (supabase && camp?.id && session?.user?.id && pomoMode === "focus" && !activeTimerTaskId) {
        const nowIso = new Date().toISOString();
        const { data: insertedPomo } = await supabase
          .from("study_sessions")
          .insert({
            camp_id: camp.id,
            student_id: session.user.id,
            subject: "جلسة تركيز (ساعة)",
            focus_minutes: 0,
            status: "active",
            started_at: nowIso,
            ended_at: nowIso,
            study_day: getStudyDayKey(nowIso),
            session_note: "بدأت ساعة التركيز الآن"
          })
          .select("id")
          .maybeSingle();
        if (insertedPomo?.id) {
          setActiveLiveSessionId(insertedPomo.id);
        }
      }
    }
  };

  const handleResetPomo = (targetMode: "focus" | "break") => {
    const secs = targetMode === "focus" ? 60 * 60 : 10 * 60;
    setPomoRunning(false);
    setPomoMode(targetMode);
    setPomoSeconds(secs);
    setPomoEndAt(null);
    persistPomoState({ running: false, mode: targetMode, seconds: secs, endAt: null });
  };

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
          if (pr?.id) nameMap[pr.id] = pr.full_name || "طالب";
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
              "طالب",
            rpc_points: rpcPts,
            total_points: combinedPts
          };
        });

        const enrichedDisc = (discRaw.data || []).map((d: any) => ({
          ...d,
          student: { full_name: nameMap[d.student_id] || "مشارِك" }
        }));

        const enrichedLive = allSessionsRows.map((s: any) => ({
          ...s,
          student: { full_name: s.student_name || s.full_name || nameMap[s.student_id] || "طالب" }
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
                  student: { id: row.student_id, full_name: nameMap[row.student_id] || "طالب" }
                }))
              );
            }
          } else {
            setMembers(
              (m.data || []).map((row: any) => ({
                ...row,
                student: row.student || { id: row.student_id, full_name: nameMap[row.student_id] || "طالب" }
              }))
            );
          }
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
    if (!supabase || !session?.user?.id) return;
    const hasActiveTask = Boolean(activeTimerTaskId);
    const hasActivePomo = Boolean(pomoRunning && pomoMode === "focus" && activeLiveSessionId && !activeTimerTaskId);
    if (!hasActiveTask && !hasActivePomo) return;

    const syncHeartbeatToDb = async () => {
      if (!supabase || !session?.user?.id) return;
      if (hasActiveTask && activeTimerTaskId) {
        const savedTimer = localStorage.getItem("qemma_active_task_timer");
        let totalSec = taskSeconds;
        let sessId = activeLiveSessionId;
        if (savedTimer) {
          try {
            const parsed = JSON.parse(savedTimer);
            if (parsed?.taskId === activeTimerTaskId && parsed?.startedAt) {
              const baseSec = typeof parsed.baseSeconds === "number" ? parsed.baseSeconds : 0;
              const runSec = Math.min(8 * 3600, Math.max(0, Math.floor((Date.now() - parsed.startedAt) / 1000)));
              totalSec = baseSec + runSec;
            }
            if (parsed?.sessionId && !sessId) {
              sessId = parsed.sessionId;
            }
          } catch (_e) {}
        }
        const totalMins = Math.min(MAX_SINGLE_SESSION_MINS, Math.max(0, Math.floor(totalSec / 60)));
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
              study_day: getStudyDayKey(nowIso),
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
              study_day: getStudyDayKey(nowIso),
              session_note: `جاري المذاكرة الآن: ${activeTask?.title || "مهمة"}`
            })
            .select("id")
            .maybeSingle();
          if (created?.id) setActiveLiveSessionId(created.id);
        }
      } else if (hasActivePomo && activeLiveSessionId) {
        const curSess = liveSessions.find(s => s.id === activeLiveSessionId);
        const startMs = curSess?.started_at ? new Date(curSess.started_at).getTime() : NaN;
        const elapsedMins = !Number.isNaN(startMs) && Date.now() > startMs
          ? Math.min(MAX_SINGLE_SESSION_MINS, Math.floor((Date.now() - startMs) / 60000))
          : 0;
        const nextMins = Math.max(Number(curSess?.focus_minutes) || 0, elapsedMins);
        const nowIso = new Date().toISOString();
        await supabase
          .from("study_sessions")
          .update({
            focus_minutes: nextMins,
            ended_at: nowIso,
            status: "active",
            study_day: getStudyDayKey(nowIso),
            session_note: `جلسة تركيز نشطة (${formatDurationHoursMins(nextMins)})`
          })
          .eq("id", activeLiveSessionId);
      }
    };

    const intervalId = window.setInterval(() => {
      void syncHeartbeatToDb();
    }, 2 * 60 * 1000);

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
  }, [activeTimerTaskId, pomoRunning, pomoMode, activeLiveSessionId, session?.user?.id, camp?.id, tasks, taskSeconds, liveSessions]);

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
      description: `هل أنت متأكد من حذف المهمة "${taskTitle}"؟`,
      confirmLabel: "حذف المهمة",
      onConfirm: async () => {
        if (!supabase) return;
        if (activeTimerTaskId === taskId) {
          localStorage.removeItem("qemma_active_task_timer");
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

  async function addSuggestedTaskToBoard(item: { subject: string; title: string }) {
    if (!supabase || !camp || !session) return;
    const matchedSubject = availableSubjects.includes(item.subject) ? item.subject : "القرآن الكريم";
    await supabase.from("tasks").insert([{
      camp_id: camp.id,
      student_id: session.user.id,
      title: item.title,
      subject: matchedSubject,
      points: 0,
      is_active: true
    }]);
    setMessage("تمت إضافة المهمة المقترحة إلى جدول مهامك!");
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
      setStudentAiReply("تنبيه: " + (err.message || "حدث خطأ أثناء التواصل مع المساعد الذكي."));
    } finally {
      setStudentAiLoading(false);
    }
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
    setMessage(`تم استيراد ${imported.length} مهام مكتملة إلى قسم [إنجاز اليوم].`);
  }

  // دالة مركزية موحدة لتجميع دقائق الجلسات ضمن أي نطاق أيام (بدءاً من 5:00 فجراً بتوقيت القاهرة) مع منع التكرار والفلترة الكاملة
  const aggregateSessionsByDayRange = useMemo(() => {
    const nowMs = Date.now();
    return (startDayInclusive: string, endDayInclusive: string) => {
      const map: Record<string, { name: string; totalMins: number }> = {};
      const seenIds = new Set<string>();
      const seenFingerprints = new Set<string>();

      liveSessions.forEach((s: any) => {
        if (!isValidSessionRow(s, nowMs)) return;

        const sessDay = resolveSessionStudyDay(s);
        if (!sessDay || sessDay < startDayInclusive || sessDay > endDayInclusive) return;

        const uid = s.student_id;
        if (s.id) {
          const idKey = String(s.id);
          if (seenIds.has(idKey)) return;
          seenIds.add(idKey);
        }

        const isOpen = s.status === "active" && !s.ended_at;
        const minsVal = getSessionMinutesAccurate(
          s,
          nowMs,
          Boolean(isOpen && uid === session?.user?.id && activeTimerTaskId),
          taskSeconds
        );

        const tsBucket = s.started_at ? String(s.started_at).slice(0, 16) : "";
        const fingerprint = `${uid}|${sessDay}|${minsVal}|${tsBucket}|${(s.session_note || "").trim()}`;
        if (seenFingerprints.has(fingerprint)) return;
        seenFingerprints.add(fingerprint);

        const resolveName = () => {
          if (s.student?.full_name && s.student.full_name !== "طالب") return s.student.full_name;
          const fromMembers = members.find(m => m.student_id === uid)?.student?.full_name;
          if (fromMembers) return fromMembers;
          const fromLb = leaderboard.find((l: any) => l.student_id === uid)?.student_name;
          if (fromLb && fromLb !== "طالب") return fromLb;
          if (uid === session?.user?.id) return profile?.full_name || "أنت";
          return "طالب";
        };

        if (!map[uid]) {
          map[uid] = { name: resolveName(), totalMins: 0 };
        }
        map[uid].totalMins += minsVal;
      });

      return Object.entries(map).sort((a, b) => b[1].totalMins - a[1].totalMins);
    };
  }, [liveSessions, session?.user?.id, activeTimerTaskId, taskSeconds, members, leaderboard, profile?.full_name]);

  const todayStats = useMemo(() => {
    return aggregateSessionsByDayRange(currentStudyDayKey, currentStudyDayKey);
  }, [aggregateSessionsByDayRange, currentStudyDayKey]);

  const currentStudentFocusMinsToday = useMemo(() => {
    const uid = session?.user?.id;
    if (!uid) return 0;
    const found = todayStats.find(([id]) => id === uid)?.[1];
    return found ? found.totalMins : 0;
  }, [todayStats, session?.user?.id]);

  const currentStudentCompletedTasksCount = useMemo(() => {
    const uid = session?.user?.id;
    if (!uid) return 0;
    return tasks.filter(t => (t.student_id === uid || !t.student_id) && isTaskCompletedRow(t)).length;
  }, [tasks, session?.user?.id, submissions]);

  const aiCopyPayloadText = useMemo(() => {
    const studentDisplayName = profile?.full_name || "طالب";
    const effectiveFocusMins = currentStudentFocusMinsToday;
    const effectiveCompletedCount = currentStudentCompletedTasksCount;
    const platformSummaryLines = [
      `- اسم الطالب: ${studentDisplayName}`,
      `- يوم المذاكرة (توقيت القاهرة من 5 فجراً): ${currentStudyDayKey}`,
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
        : ["- لم يدوّن الطالب تفاصيل إضافية بعد."];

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
        : ["- لم يدوّن الطالب خطة الغد بعد."];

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
      const studentDisplayName = profile?.full_name || "طالب";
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
        `أرسل ${studentDisplayName} تقرير اليوم وخطة الغد (${currentStudyDayKey}).`
      );
      setMessage("تم إرسال تقرير اليوم وخطة الغد للدكتور بنجاح!");
      await refresh();
    } finally {
      setSendingDailyPayload(false);
    }
  }

  async function handleCopyInboxNoteForAi(noteId: string, noteTitle: string, noteBody: string) {
    const fullText = `${noteTitle}\n\n${noteBody}`;
    try {
      await navigator.clipboard.writeText(fullText);
      setCopiedInboxNoteId(noteId);
      setMessage("تم نسخ رسالة الطالب بالكامل — جاهزة للصق في الـ AI!");
      window.setTimeout(() => setCopiedInboxNoteId(prev => (prev === noteId ? null : prev)), 2500);
    } catch (_e) {
      setMessage("تعذر النسخ التلقائي؛ يرجى تحديد النص ونسخه يدوياً.");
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
        setMessage("تعذر إرسال الطلب: " + error.message);
        return;
      }
      const requesterName = profile?.full_name || "طالب";
      await notifyDoctorAccount(
        "schedule_request",
        `📅 طلب جدول أسبوعي من ${requesterName}`,
        `المواد: ${reqSubjects} — الساعات المتاحة: ${reqHours}`
      );
      setReqSubjects("");
      setReqHours("");
      setReqBacklogs("");
      setReqNotes("");
      setMessage("تم إرسال بياناتك لطلب الجدول الأسبوعي للدكتور بنجاح!");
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
    const studentTasks = tasks.filter(t => t.student_id === studentId && getTaskScheduleBucket(t) === "today");
    const minsToday = todayStats.find(([uid]) => uid === studentId)?.[1]?.totalMins || 0;
    const taskTitles = studentTasks.slice(0, 8).map(t => `${t.title} (${t.subject || "عام"})`).join(" - ");

    setDocSubjects(taskTitles || "مهام اليوم الدراسية");
    setDocHours(`${formatDurationHoursMins(minsToday)} مسجلة اليوم`);
    setDocNotes(studentTasks.length > 0 ? `عدد المهام المسجلة اليوم: ${studentTasks.length}` : "متابعة يومية");
    setDocReportTitle(`تقرير يومي | ${currentStudyDayKey}`);
  }

  async function handleDoctorAiGenerate(e: FormEvent) {
    e.preventDefault();
    setDocAiLoading(true);
    setDocGeneratedText("");
    const targetMember = members.find(m => m.student_id === docTargetStudentId);
    const targetName = targetMember?.student?.full_name || "طالب";
    const minsToday = todayStats.find(([uid]) => uid === docTargetStudentId)?.[1]?.totalMins || 0;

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
        title: docAiAction === "weekly_schedule" ? "تم اعتماد جدولك الأسبوعي الجديد!" : "وصلك تقرير يومي جديد من الدكتور!",
        body: "راجع قسم تقارير الأداء للاطلاع على: " + titleToSave
      }]);

      if (docAiAction === "weekly_schedule" && docSelectedRequestId) {
        await supabase.from("weekly_schedule_requests").update({
          status: "completed",
          generated_plan: docGeneratedText.trim()
        }).eq("id", docSelectedRequestId);
      }

      setMessage("تم إرسال التقرير/الجدول للطالب بنجاح وإشعاره فوراً!");
      await refresh();
    } finally {
      setDocSendingReport(false);
    }
  }

  async function sendStudentAchievementReport(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !achStudentId) {
      setMessage("من فضلك اختر الطالب أولاً.");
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
        title: `📋 وصلك ${report.title}`,
        body: `راجع قسم (تقارير الأداء) للاطلاع على تقرير إنجازك اليوم (${report.pointsVal} نقطة).`
      }]);

      setAchDoctorNote("");
      setAchPointsInput("");
      setMessage(`تم إرسال "${report.title}" بنجاح!`);
      await refresh();
    } finally {
      setAchSending(false);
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
      setMessage("تعذر إرسال الرسالة للدكتور: " + error.message);
      return;
    }
    const senderName = profile?.full_name || "طالب";
    await notifyDoctorAccount(
      "student_question",
      `💬 استفسار جديد من ${senderName}`,
      `${doctorMsgTitle.trim()}: ${doctorMsgBody.trim().slice(0, 120)}`
    );
    setDoctorMsgTitle("");
    setDoctorMsgBody("");
    setMessage("تم إرسال رسالتك للدكتور بنجاح!");
    await refresh();
  }

  async function sendReplyToStudent(studentId: string, studentName: string) {
    if (!supabase || !replyText.trim()) return;
    const { error } = await supabase.from("notifications").insert([{
      user_id: studentId,
      notification_type: "doctor_reply",
      title: "رد جديد من الدكتور على استفسارك",
      body: "رد الدكتور: " + replyText.trim()
    }]);
    if (error) {
      setMessage("تعذر إرسال الرد: " + error.message);
      return;
    }
    setMessage("تم إرسال الرد بنجاح إلى الطالب " + studentName + "!");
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
        reason: reasonVal || "إضافة يدوية من الدكتور",
        created_by: session.user.id
      }]);

      if (error) {
        setMessage("تعذر إضافة النقاط: " + error.message);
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
          title: ptsVal > 0 ? `🎉 تمت إضافة ${ptsVal} نقطة جديدة إلى رصيدك!` : `تنبيه بخصوص تعديل النقاط (${ptsVal})`,
          body: reasonVal
            ? `تمت إضافة ${ptsVal} نقطة من الدكتور بسبب: ${reasonVal}`
            : `تمت إضافة ${ptsVal} نقطة يدوية إلى رصيدك من الدكتور.`
        }]);
      } catch (_notifErr) {}

      setManualBonusReasonMap(prev => ({ ...prev, [studentId]: "" }));
      setMessage(`تم تسجيل ${ptsVal} نقطة إجمالية لمهام اليوم للطالب ${studentName} بنجاح!`);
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
      body: "يا " + studentName + "، إحنا فخورين بمجهودك ومتابعينك خطوة بخطوة.. كمل تركيزك وارفع راسنا، القمة مستنياك!"
    }]);
    if (error) {
      setMessage("تعذر إرسال التشجيع: " + error.message);
      return;
    }
    setMessage("تم إرسال إشعار التشجيع الفوري إلى " + studentName + " بنجاح!");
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

  const [timerActionBusy, setTimerActionBusy] = useState(false);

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
          runSec = Math.min(rawRunSec, 8 * 3600);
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
    const thisSessionMins = Math.min(MAX_SINGLE_SESSION_MINS, Math.max(0, Math.floor(runSec / 60)));

    await supabase.from("tasks").update({ time_spent: exactTaskMins }).eq("id", targetTaskId);

    const activeTask = tasks.find(t => t.id === targetTaskId);
    const nowIso = new Date().toISOString();
    const sessionPayload = {
      camp_id: camp?.id,
      student_id: session.user.id,
      subject: activeTask?.subject || "مهمة شخصية",
      focus_minutes: thisSessionMins,
      accumulated_seconds: Math.min(MAX_SINGLE_SESSION_MINS * 60, runSec),
      status: "paused",
      ended_at: nowIso,
      study_day: getStudyDayKey(new Date(sessionStartMs)),
      last_ping_at: nowIso,
      session_note: `${activeTask?.title || "إنجاز مهمة"} (مدة الجلسة: ${formatDurationHoursMins(thisSessionMins)})`
    };

    if (savedSessionId) {
      await supabase.from("study_sessions").update(sessionPayload).eq("id", savedSessionId);
    } else if (camp?.id && thisSessionMins > 0) {
      await supabase.from("study_sessions").insert({
        ...sessionPayload,
        started_at: new Date(sessionStartMs).toISOString()
      });
    }

    localStorage.removeItem("qemma_active_task_timer");
    setActiveTimerTaskId(null);
    setActiveLiveSessionId(null);
    setTaskSeconds(0);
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
        await supabase
          .from("study_sessions")
          .update({ status: "paused", ended_at: new Date(startedAt).toISOString() })
          .eq("camp_id", camp.id)
          .eq("student_id", session.user.id)
          .eq("status", "active");

        const startIso = new Date(startedAt).toISOString();
        const { data: insertedSession } = await supabase
          .from("study_sessions")
          .insert({
            camp_id: camp.id,
            student_id: session.user.id,
            subject: activeTask?.subject || "مهمة شخصية",
            focus_minutes: 0,
            accumulated_seconds: 0,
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

      localStorage.setItem(
        "qemma_active_task_timer",
        JSON.stringify({ taskId, startedAt, baseSeconds, sessionId: createdSessionId })
      );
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
      setMessage("من فضلك اختر ملف صورة صحيح (JPG أو PNG أو WEBP).");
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
      setMessage("إثبات الإنجاز إجباري: لازم ترفع صورة للي ذاكرته قبل الإرسال للدكتور.");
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

      setMessage("تم رفع صورة إثبات الإنجاز وإرسال المهمة للدكتور بنجاح!");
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
    const { error } = await supabase
      .from("task_submissions")
      .update({ status, reviewed_by: session.user.id })
      .eq("id", id);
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
      setMessage("تعذر تحديث عضوية الطالب: " + error.message);
      return;
    }
    setMessage(status === "active" ? "تم قبول العضوية وتفعيل الحساب." : "تم رفض طلب الانضمام.");
    await refresh();
  }

  const isDoctor = profile?.role === "doctor";
  const activeMember = isDoctor || membership?.status === "active";
  const pending = membership?.status === "pending";
  const mySub = (id: string) => submissions.find(s => s.task_id === id);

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

  function buildAutomaticStudentAchievementReport(studentId: string, customPoints?: number, customNote?: string) {
    const memberRow = members.find(m => m.student_id === studentId);
    const lbRow = leaderboard.find((l: any) => l.student_id === studentId);
    const studentName = memberRow?.student?.full_name || lbRow?.student_name || "الطالب";

    const stTasks = tasks.filter(t => t.student_id === studentId && getTaskScheduleBucket(t) !== "expired");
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
      completionSummary = `ما شاء الله! تم إنهاء المهام بالكامل (${doneCount} من أصل ${totalCount}).`;
    } else {
      completionSummary = `أُنجزت ${doneCount} ${doneCount === 1 ? "مهمة" : "مهام"} من أصل ${totalCount} ${totalCount === 1 ? "مهمة" : "مهام"}.`;
    }

    const autoEncouragement =
      totalCount > 0 && doneCount === totalCount
        ? `فخور جداً بالتزامك وإنهاء مهامك بالكامل اليوم يا ${studentName}، استمر بنفس الروح العالية نحو القمة!`
        : doneCount > 0
        ? `خطوة ممتازة يا ${studentName} على اللي أنجزته اليوم، واللي فاضل نكمله بهدوء وثبات من غير ضغط.`
        : `بداية جديدة يا ${studentName}، كل دقيقة تركيز بتفرق؛ ابدأ بأول مهمة وربنا يفتح عليك.`;

    const finalMessage = (customNote || "").trim() || autoEncouragement;

    const doneListText =
      doneTasks.length > 0
        ? doneTasks.map(t => `• ${t.title}${t.subject ? ` (${t.subject})` : ""}`).join("\n")
        : "• لا توجد مهام منجزة مسجلة بعد.";

    const pendingListText =
      pendingTasks.length > 0
        ? pendingTasks.map(t => `• ${t.title}${t.subject ? ` (${t.subject})` : ""}`).join("\n")
        : "• لا توجد مهام متأجلة — كل المهام منجزة!";

    const title = `تقرير إنجاز ${studentName} (${currentStudyDayKey})`;
    const body = [
      `تقرير إنجاز ${studentName} — يوم ${currentStudyDayKey}`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `📌 ملخص الإنجاز: ${completionSummary}`,
      `⏱️ ساعات التركيز اليوم: ${focusText}`,
      `⭐ النقاط: ${pointsVal} نقطة`,
      ``,
      `✅ المهام المنجزة (${doneTasks.length}):`,
      doneListText,
      ``,
      `⏳ المهام المتأجلة / المتبقية (${pendingTasks.length}):`,
      pendingListText,
      ``,
      `💬 رسالة لك:`,
      finalMessage
    ].join("\n");

    return { studentName, title, body, pointsVal };
  }

  const currentlyStudying = useMemo(() => {
    const activeMap = new Map<string, { id: string; name: string; totalDayMins: number; currentSessionMins: number }>();
    const nowMs = Date.now();

    const getDayTotalForUid = (uid: string, fallbackMins: number) => {
      const fromTodayStats = todayStats.find(([id]) => id === uid)?.[1]?.totalMins;
      return Math.max(Number(fromTodayStats) || 0, Number(fallbackMins) || 0);
    };

    if (activeTimerTaskId && session?.user?.id) {
      const uid = session.user.id;
      const curMins = Math.min(MAX_SINGLE_SESSION_MINS, Math.floor(taskSeconds / 60));
      activeMap.set(uid, {
        id: uid,
        name: profile?.full_name || "أنت",
        currentSessionMins: curMins,
        totalDayMins: getDayTotalForUid(uid, curMins)
      });
    }

    liveSessions.forEach(s => {
      const uid = s.student_id;
      if (!uid || activeMap.has(uid)) return;
      if (!isValidSessionRow(s, nowMs)) return;

      const sessDay = resolveSessionStudyDay(s);
      if (sessDay && sessDay !== currentStudyDayKey) return;

      const hasExplicitEnded = Boolean(s.ended_at) || s.status === "completed" || s.status === "paused";
      if (hasExplicitEnded || s.status !== "active") return;

      const startedAtMs = s.started_at ? new Date(s.started_at).getTime() : 0;
      if (!startedAtMs || Number.isNaN(startedAtMs)) return;

      const ageMs = nowMs - startedAtMs;
      if (ageMs < 0 || ageMs > MAX_LIVE_STUDYING_AGE_MS) return;

      const baseMins = Number(s.focus_minutes) || 0;
      const runMins = Math.floor(ageMs / 60000);
      const curMins = Math.min(MAX_SINGLE_SESSION_MINS, Math.max(baseMins, runMins));

      activeMap.set(uid, {
        id: uid,
        name: s.student?.full_name || "طالب",
        currentSessionMins: curMins,
        totalDayMins: getDayTotalForUid(uid, curMins)
      });
    });

    return Array.from(activeMap.values());
  }, [liveSessions, activeTimerTaskId, session, profile, taskSeconds, todayStats, currentStudyDayKey]);

  const smartAnalytics = useMemo(() => {
    const seenStudentIds = new Set<string>();
    const uniqueMembers = members.filter(m => {
      if (!m?.student_id || seenStudentIds.has(m.student_id)) return false;
      seenStudentIds.add(m.student_id);
      return true;
    });

    return uniqueMembers.map(m => {
      const membershipId = m.id;
      const membershipStatus = m.status;
      const studentId = m.student_id;
      const studentName = m.student?.full_name || "طالب";
      const approvedCount = submissions.filter(s => s.student_id === studentId && s.status === "approved").length;
      const lbRow = leaderboard.find((r: any) => r.student_id === studentId);
      const lbPts = Number(lbRow?.total_points) || 0;
      const bonusPts = bonusPointsByStudent[studentId] || 0;
      const studentPoints = lbPts > 0 ? lbPts : bonusPts;
      const activeSession = liveSessions.find(s => s.student_id === studentId && resolveSessionStudyDay(s) === currentStudyDayKey);

      let statusBadge = "ممتاز ومنتظم";
      if (approvedCount < 2) statusBadge = "يحتاج للمتابعة والتشجيع";
      if (studentPoints > 100) statusBadge = "متفوق ونشط جداً";

      return { membershipId, membershipStatus, studentId, studentName, approvedCount, studentPoints, activeSession, statusBadge };
    }).sort((a, b) => b.studentPoints - a.studentPoints);
  }, [members, submissions, leaderboard, liveSessions, bonusPointsByStudent, currentStudyDayKey]);

  const subjectProgress = useMemo(() => {
    const myTasks = tasks.filter(t => (t.student_id === session?.user?.id || !t.student_id) && getTaskScheduleBucket(t) !== "expired");
    const map: Record<string, { total: number; completed: number; totalMins: number }> = {};

    availableSubjects.forEach(sub => {
      map[sub] = { total: 0, completed: 0, totalMins: 0 };
    });

    myTasks.forEach(t => {
      const sub = t.subject || "القرآن الكريم";
      if (!map[sub]) map[sub] = { total: 0, completed: 0, totalMins: 0 };
      map[sub].total += 1;
      map[sub].totalMins += Math.min(MAX_SINGLE_SESSION_MINS, Math.max(0, Number(t.time_spent) || 0));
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
  }, [tasks, submissions, session, currentStudyDayKey]);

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
    return todayStats;
  }, [todayStats]);

  const weeklyHonorStats = useMemo(() => {
    const startParts = currentStudyDayKey.split("-").map(Number);
    const startWeekDate = new Date(Date.UTC(startParts[0], (startParts[1] || 1) - 1, (startParts[2] || 1) - 6));
    const weekStartKey = `${startWeekDate.getUTCFullYear()}-${String(startWeekDate.getUTCMonth() + 1).padStart(2, "0")}-${String(startWeekDate.getUTCDate()).padStart(2, "0")}`;
    return aggregateSessionsByDayRange(weekStartKey, currentStudyDayKey);
  }, [aggregateSessionsByDayRange, currentStudyDayKey]);

  const monthlyHonorStats = useMemo(() => {
    const monthStartKey = `${currentStudyDayKey.slice(0, 7)}-01`;
    return aggregateSessionsByDayRange(monthStartKey, currentStudyDayKey);
  }, [aggregateSessionsByDayRange, currentStudyDayKey]);

  // حساب تحدي الـ 100 ساعة بدءاً من challenge100StartKey (الساعة 5:00 فجراً) وبنفس فلترة ومنع التكرار
  const challenge100Stats = useMemo(() => {
    const TARGET_MINUTES = 100 * 60; // 6000 دقيقة = 100 ساعة
    const TOTAL_DAYS = 12;

    const effectiveStartKey = challenge100StartKey > currentStudyDayKey ? currentStudyDayKey : challenge100StartKey;
    const startParts = effectiveStartKey.split("-").map(Number);
    const curParts = currentStudyDayKey.split("-").map(Number);
    let elapsedDays = 1;
    if (startParts.length === 3 && curParts.length === 3) {
      const dStart = Date.UTC(startParts[0], (startParts[1] || 1) - 1, startParts[2] || 1);
      const dCur = Date.UTC(curParts[0], (curParts[1] || 1) - 1, curParts[2] || 1);
      elapsedDays = Math.min(TOTAL_DAYS, Math.max(1, Math.floor((dCur - dStart) / 86400000) + 1));
    }

    const challengeRows = aggregateSessionsByDayRange(effectiveStartKey, currentStudyDayKey);
    const minutesByStudent: Record<string, { name: string; totalMins: number }> = {};

    challengeRows.forEach(([uid, info]) => {
      minutesByStudent[uid] = { name: info.name, totalMins: info.totalMins };
    });

    if (session?.user?.id && !minutesByStudent[session.user.id]) {
      minutesByStudent[session.user.id] = {
        name: profile?.full_name || "أنت",
        totalMins: 0
      };
    }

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
      startDayKey: effectiveStartKey,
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
  }, [challenge100StartKey, currentStudyDayKey, aggregateSessionsByDayRange, session?.user?.id, profile?.full_name, firstBreakerStudentId]);

  const unlockedBadges = useMemo(() => {
    const badges: { id: string; title: string; subtitle: string; icon: string; earned: boolean }[] = [
      {
        id: "early_start",
        title: "البداية المبكرة",
        subtitle: "الالتزام ببداية اليوم الدراسي منذ ساعات الصباح الأولى",
        icon: "🌅",
        earned: currentStudentFocusMinsToday >= 60 || ibadah.fajr
      },
      {
        id: "weekly_hero",
        title: "بطل الأسبوع",
        subtitle: "تحقيق حضور قوي ومستمر خلال أيام الأسبوع",
        icon: "🏆",
        earned: weeklyHonorStats[0]?.[0] === session?.user?.id || currentStudentFocusMinsToday >= 180
      },
      {
        id: "hundred_hour_club",
        title: "نادي الـ 100 ساعة",
        subtitle: "الوصول إلى حاجز 100 ساعة تركيز خلال التحدي",
        icon: "⚡",
        earned: challenge100Stats.myMins >= challenge100Stats.targetMinutes
      },
      {
        id: "first_breaker",
        title: "كاسر حاجز الـ 100 ساعة الأول",
        subtitle: "الوسام الذهبي لأول طالب يكسر 100 ساعة في المعسكر",
        icon: "👑",
        earned: Boolean(session?.user?.id && challenge100Stats.breakerStudentId === session.user.id)
      },
      {
        id: "ibadah_star",
        title: "نجم العبادات والورد",
        subtitle: "الحفاظ على الصلوات والأذكار وورد القرآن يومياً",
        icon: "🌙",
        earned: Object.values(ibadah).filter(Boolean).length >= 6
      },
      {
        id: "mission_finisher",
        title: "منجز المهمة اليومية",
        subtitle: "إتمام المهمة اليومية المحددة بثبات",
        icon: "🎯",
        earned: dailyMissionDone
      }
    ];
    return badges;
  }, [currentStudentFocusMinsToday, ibadah, weeklyHonorStats, session?.user?.id, challenge100Stats, dailyMissionDone]);

  const dailyMissionInfo = useMemo(() => {
    const missions = [
      "إنجاز جلستي تركيز متصلتين + إتمام ورد القرآن وأذكار اليوم.",
      "حل مجموعة أسئلة تطبيقية دون فتح أي مشتتات + مراجعة نقاط اليوم.",
      "إنهاء أصعب مهمة مؤجلة أولاً وتسجيل وقتها الفعلي على المنصة.",
      "الالتزام بالبداية المبكرة وإتمام 3 ساعات تركيز فعلي على الأقل."
    ];
    const dayNum = Number(currentStudyDayKey.replace(/-/g, "")) || 1;
    return missions[dayNum % missions.length];
  }, [currentStudyDayKey]);

  const handleSelectBadge = (badgeTitle: string) => {
    setSelectedBadgeTitle(badgeTitle);
    try {
      localStorage.setItem("qemma_selected_badge", badgeTitle);
    } catch (_e) {}
    setMessage(`تم تفعيل لقب التميز: "${badgeTitle}" في ملفك!`);
  };

  const handleSetFirstBreaker = (studentId: string) => {
    setFirstBreakerStudentId(studentId);
    try {
      localStorage.setItem("qemma_100h_first_breaker", studentId);
    } catch (_e) {}
    const stName = members.find(m => m.student_id === studentId)?.student?.full_name || "الطالب";
    setMessage(`تم اعتماد "${stName}" كأول كاسر لحاجز الـ 100 ساعة ومنحه الوسام الخاص!`);
  };

  const handleReset100ChallengeWindow = () => {
    const startNow = getStudyDayKey(getAuthoritativeNow());
    setChallenge100StartKey(startNow);
    setFirstBreakerStudentId("");
    try {
      localStorage.setItem("qemma_100h_start_day", startNow);
      localStorage.removeItem("qemma_100h_first_breaker");
    } catch (_e) {}
    setMessage("تم بدء دورة جديدة لتحدي الـ 100 ساعة خلال 12 يوماً اعتباراً من 5:00 فجر اليوم.");
  };

  const handleAddConfession = (e: FormEvent) => {
    e.preventDefault();
    if (!confessionInput.trim() && !confessionBlocked.trim()) return;
    const composedParts = [
      confessionInput.trim() ? `✅ ما أنجزته اليوم: ${confessionInput.trim()}` : "",
      confessionBlocked.trim() ? `⚠️ ما عطّلني اليوم: ${confessionBlocked.trim()}` : "",
      confessionHelpSubject ? `📚 مادة تحتاج مساعدة: ${confessionHelpSubject}` : "",
      confessionTomorrowGoal.trim() ? `🎯 هدف الغد: ${confessionTomorrowGoal.trim()}` : ""
    ].filter(Boolean);

    const item = {
      id: `conf-${Date.now()}`,
      author: confessionAnon ? "طالب في كرسي الاعتراف" : (profile?.full_name || "طالب"),
      text: composedParts.join("\n"),
      dayKey: currentStudyDayKey
    };
    const next = [item, ...confessionsList].slice(0, 30);
    setConfessionsList(next);
    try {
      localStorage.setItem("qemma_study_confessions", JSON.stringify(next));
    } catch (_e) {}
    setConfessionInput("");
    setConfessionBlocked("");
    setConfessionTomorrowGoal("");
    setMessage("تم تسجيل اعترافك الدراسي بنجاح — خطوة الصراحة هي أول طريق التصحيح!");
  };

  const pinnedHonoreeName = useMemo(() => {
    if (!pinnedDayHonoreeId) return "";
    const fromMember = members.find(m => m.student_id === pinnedDayHonoreeId)?.student?.full_name;
    if (fromMember) return fromMember;
    const fromDaily = dailyHonorStats.find(([uid]) => uid === pinnedDayHonoreeId)?.[1]?.name;
    return fromDaily || "بطل اليوم";
  }, [pinnedDayHonoreeId, members, dailyHonorStats]);

  async function pinDailyMedal(studentId: string) {
    if (!studentId) return;
    setHonoringStudentId(studentId);
    try {
      setPinnedDayHonoreeId(studentId);
      localStorage.setItem(
        "qemma_pinned_day_honoree",
        JSON.stringify({ dayKey: currentStudyDayKey, studentId })
      );
      const studentName =
        members.find(m => m.student_id === studentId)?.student?.full_name ||
        dailyHonorStats.find(([uid]) => uid === studentId)?.[1]?.name ||
        "بطل اليوم";

      if (supabase) {
        await supabase.from("notifications").insert([{
          user_id: studentId,
          notification_type: "daily_medal",
          title: "🏅 وسام تكريم بطل اليوم من الدكتور!",
          body: `مبروك يا ${studentName}، تم تثبيت وسام تكريم اليوم باسمك تقديراً لالتزامك وإنجازك اليوم (${currentStudyDayKey}).`
        }]);
      }
      setMessage(`تم تثبيت وسام تكريم اليوم باسم ${studentName}!`);
    } finally {
      setHonoringStudentId(null);
    }
  }

  const quranSurahs = [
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
        quranSurahs.length - 1,
        Math.floor((quarterNum - 1) / 4)
      );
      return `الربع ${quarterInHizb} من الحزب ${hizbNum} (قرب ${quranSurahs[approxSurahIdx]})`;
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
    localStorage.setItem(`qemma_quran_wird_${uid}`, JSON.stringify(nextState));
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
      localStorage.setItem(`qemma_ibadah_${currentStudyDayKey}`, JSON.stringify(updatedIbadah));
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
  return (
    <main className="appShell">
      {!supabase ? (
        <section className="auth card"><h1>ربط المنصة مطلوب</h1></section>
      ) : !session ? (
        <section className="auth card">
          <div className="eyebrow">منصة تيم متابعة دكتور عمر جمال</div>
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
          {message && <Notice onDismiss={() => setMessage("")}>{message}</Notice>}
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
                ["daily_report", "إرسال تقرير اليوم للطالب 📋"],
                ["smart_analytics", "لوحة إحصائيات الطلاب والرسوم البيانية 📊"],
                ["challenge_100", "تحدي 100 ساعة (12 يوم) ⚡"],
                ["badges_hall", "الشارات والألقاب والاعتراف 🏅"],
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
                ["challenge_100", "تحدي 100 ساعة (12 يوم) ⚡"],
                ["badges_hall", "الشارات والألقاب والاعتراف 🏅"],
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
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "8px 14px", marginBottom: "14px", fontSize: "0.84rem", color: "#334155" }}>
              <span>🕒 التوقيت المعتمد: <b>توقيت مصر (Africa/Cairo)</b></span>
              <span>📅 يوم المذاكرة يبدأ ويتجدد كل يوم الساعة <b>5:00 فجراً</b> ({currentStudyDayKey})</span>
            </div>

            {!isDoctor && currentAzkarBanner && (
              <div
                onClick={() => setAzkarModalType(currentAzkarBanner.type)}
                style={{
                  background: currentAzkarBanner.type === "sabah"
                    ? "linear-gradient(90deg, #f59e0b, #d97706)"
                    : "linear-gradient(90deg, #1e3a8a, #312e81)",
                  color: "#ffffff",
                  padding: "12px 18px",
                  borderRadius: "12px",
                  marginBottom: "16px",
                  cursor: "pointer",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "10px",
                  fontWeight: "bold",
                  boxShadow: "0 4px 12px rgba(0,0,0,0.15)"
                }}
              >
                <span>{currentAzkarBanner.text}</span>
                <span style={{ background: "rgba(255,255,255,0.2)", padding: "4px 12px", borderRadius: "20px", fontSize: "0.85rem" }}>
                  {currentAzkarBanner.done ? "تم التسجيل ✅ (قراءة)" : "اقرأ وسجّل الآن"}
                </span>
              </div>
            )}

            {message && <Notice onDismiss={() => setMessage("")}>{message}</Notice>}

            {!activeMember ? (
              <section className="card">
                <h2>حالة العضوية</h2>
                {pending ? <p>طلبك قيد المراجعة.</p> : (
                  <>
                    <p>يمكنك إرسال طلب للانضمام إلى منصة التتبع.</p>
                    <button className="primary" onClick={applyToCamp} disabled={busy}>إرسال طلب الانضمام</button>
                  </>
                )}
              </section>
            ) : (
              <>
                {tab === "home" && (
                  <>
                    {pinnedHonoreeName && (
                      <div style={{ background: "linear-gradient(135deg, #fef3c7, #fde68a)", border: "2px solid #f59e0b", borderRadius: "14px", padding: "14px 18px", marginBottom: "16px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", color: "#78350f" }}>
                        <div style={{ fontWeight: "bold", fontSize: "1.02rem" }}>
                          🏅 وسام تكريم اليوم: <b>{pinnedHonoreeName}</b> — ألف مبروك التميز والالتزام اليوم ({currentStudyDayKey})!
                        </div>
                        <span style={{ background: "#f59e0b", color: "#ffffff", padding: "4px 12px", borderRadius: "999px", fontSize: "0.82rem", fontWeight: "bold" }}>
                          بطل اليوم
                        </span>
                      </div>
                    )}

                    <div className="hero">
                      <div>
                        <div className="eyebrow">المساحة الدراسية · من 5:00 فجراً ({currentStudyDayKey})</div>
                        <h1>أهلاً بك، {profile.full_name}</h1>
                        <p>{isDoctor ? "لوحة تحكم وإدارة المتابعة" : "تابع مهامك وساعات تركيزك وعباداتك بدقة"}</p>
                        {!isDoctor && (
                          <div style={{ marginTop: "8px", fontSize: "0.86rem", color: "#475569", fontWeight: "bold" }}>
                            🎖️ اللقب المفعّل: <span style={{ color: "#1d4ed8" }}>{selectedBadgeTitle}</span> | ⚡ تحدي 100 ساعة: <span style={{ color: "#0f766e" }}>{challenge100Stats.myHours} / 100 ساعة</span>
                          </div>
                        )}
                      </div>
                      {!isDoctor && (
                        <div style={{ background: "rgba(255, 255, 255, 0.05)", border: "1px solid rgba(255, 255, 255, 0.1)", borderRadius: "16px", padding: "15px", marginTop: "10px", maxWidth: "460px" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                            <span style={{ fontSize: "0.85rem", fontWeight: "bold", color: "#10b981" }}>⚡ سجل إنجازات وجلسات اليوم (من 5 الفجر)</span>
                            <span style={{ fontSize: "0.75rem", color: "#94a3b8" }}>ساعة التركيز 60د + 10د راحة</span>
                          </div>
                          {todayStats.length === 0 ? (
                            <p style={{ fontSize: "0.8rem", color: "#94a3b8", margin: 0 }}>لا توجد جلسات مذاكرة مسجلة اليوم حتى الآن. ابدأ مؤقت مهمة الآن!</p>
                          ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                              {todayStats.slice(0, 5).map(([uid, info], idx) => {
                                const isMe = uid === session?.user?.id;
                                return (
                                  <div key={uid} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: isMe ? "rgba(16, 185, 129, 0.15)" : "rgba(255,255,255,0.03)", padding: "6px 10px", borderRadius: "8px", fontSize: "0.85rem" }}>
                                    <span><b>#{idx + 1}</b> {info.name} {isMe ? "(أنت)" : ""}</span>
                                    <span style={{ fontWeight: "bold", color: "#10b981" }}>{formatDurationHoursMins(info.totalMins)}</span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {isDoctor && (
                      <section className="card" style={{ marginBottom: "16px", background: "linear-gradient(135deg, #eff6ff, #f0fdf4)", border: "1px solid #bfdbfe" }}>
                        <h3 style={{ marginTop: 0 }}>📢 رسالة يومية سريعة للطلاب</h3>
                        <p style={{ fontSize: "0.9rem", color: "#1e293b", margin: "6px 0 10px" }}>
                          <b>الرسالة الحالية:</b> {doctorDailyMessage}
                        </p>
                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                          <input
                            placeholder="اكتب رسالة تحفيزية أو تنبيه لليوم..."
                            value={doctorDailyMsgDraft}
                            onChange={e => setDoctorDailyMsgDraft(e.target.value)}
                            style={{ flex: 1, minWidth: "240px", padding: "8px 12px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                          />
                          <button
                            type="button"
                            className="primary"
                            onClick={() => {
                              if (!doctorDailyMsgDraft.trim()) return;
                              setDoctorDailyMessage(doctorDailyMsgDraft.trim());
                              try {
                                localStorage.setItem("qemma_doctor_daily_msg", doctorDailyMsgDraft.trim());
                              } catch (_e) {}
                              setDoctorDailyMsgDraft("");
                              setMessage("تم تحديث الرسالة اليومية للطلاب بنجاح!");
                            }}
                          >
                            حفظ الرسالة اليومية
                          </button>
                        </div>
                      </section>
                    )}

                    {!isDoctor && (
                      <section className="card" style={{ marginBottom: "16px", border: "1px solid #bae6fd", background: "#f8fafc" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                          <div>
                            <h3 style={{ margin: 0 }}>🎯 مهمة اليوم السريعة</h3>
                            <p style={{ margin: "4px 0 0", fontSize: "0.9rem", color: "#334155" }}>{dailyMissionInfo}</p>
                          </div>
                          <button
                            type="button"
                            className={dailyMissionDone ? "secondary" : "primary"}
                            onClick={() => {
                              setDailyMissionDone(prev => !prev);
                              setMessage(!dailyMissionDone ? "أحسنت! تم تسجيل إتمام مهمة اليوم." : "تم إلغاء تحديد مهمة اليوم.");
                            }}
                          >
                            {dailyMissionDone ? "مكتملة اليوم ✅" : "تأكيد إتمام مهمة اليوم"}
                          </button>
                        </div>
                        <div style={{ marginTop: "10px", paddingTop: "10px", borderTop: "1px dashed #cbd5e1", fontSize: "0.86rem", color: "#475569" }}>
                          💬 <b>كلمة اليوم:</b> {doctorDailyMessage}
                        </div>
                      </section>
                    )}

                    {isDoctor && (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "15px", marginBottom: "20px" }}>
                        <div className="card" style={{ borderRight: "4px solid #10b981" }}>
                          <small style={{ color: "#94a3b8" }}>إجمالي الطلاب المسجلين</small>
                          <div style={{ fontSize: "1.8rem", fontWeight: "bold", color: "#10b981", marginTop: "5px" }}>{smartAnalytics.length} طالب</div>
                        </div>
                        <div className="card" style={{ borderRight: "4px solid #3b82f6" }}>
                          <small style={{ color: "#94a3b8" }}>المهام المنجزة والمعتمدة</small>
                          <div style={{ fontSize: "1.8rem", fontWeight: "bold", color: "#3b82f6", marginTop: "5px" }}>{submissions.filter(s => s.status === "approved").length} مهمة</div>
                        </div>
                        <div className="card" style={{ borderRight: "4px solid #f59e0b" }}>
                          <small style={{ color: "#94a3b8" }}>الطلاب النشطون الآن</small>
                          <div style={{ fontSize: "1.8rem", fontWeight: "bold", color: "#f59e0b", marginTop: "5px" }}>{currentlyStudying.length} يذاكرون الآن</div>
                        </div>
                      </div>
                    )}

                    <div className="stats">
                      <Stat label="المهام" value={tasks.filter(t => t.student_id === session?.user?.id || !t.student_id).length} />
                      <Stat label="النقاط" value={totalPoints} />
                      <Stat label="الإشعارات غير المقروءة" value={notifications.filter(n => !n.is_read).length} />
                    </div>
                  </>
                )}
                {tab === "challenge_100" && (
                  <section className="card">
                    <div className="eyebrow">تحدي 100 ساعة خلال 12 يوماً · يبدأ يومياً 5:00 فجراً</div>
                    <h2>⚡ سباق تحدي الـ 100 ساعة</h2>
                    <p className="muted">
                      الهدف: <b>100 ساعة تركيز فعلي (6,000 دقيقة)</b> خلال <b>12 يوماً</b> من تاريخ بدء التحدي ({challenge100Stats.startDayKey} · اليوم {challenge100Stats.elapsedDays} من {challenge100Stats.totalDays}، والمتبقي {challenge100Stats.remainingDays} أيام).
                    </p>

                    <div className="stats" style={{ marginBottom: "16px" }}>
                      <Stat label="ساعاتك في التحدي" value={`${challenge100Stats.myHours} س`} />
                      <Stat label="نسبة الإنجاز" value={`${challenge100Stats.myPct}%`} />
                      <Stat label="المتبقي لك" value={`${challenge100Stats.myRemainingHours} س`} />
                      <Stat label="المستهدف حتى اليوم" value={`${challenge100Stats.expectedHoursByToday} س`} />
                    </div>

                    <div style={{ background: "#f1f5f9", borderRadius: "999px", height: "14px", overflow: "hidden", marginBottom: "14px" }}>
                      <div style={{ width: `${challenge100Stats.myPct}%`, background: "linear-gradient(90deg, #0ea5e9, #10b981)", height: "100%", transition: "width 0.3s ease" }} />
                    </div>

                    <div style={{ padding: "12px 14px", borderRadius: "10px", background: challenge100Stats.onTrack ? "#ecfdf5" : "#fffbeb", border: `1px solid ${challenge100Stats.onTrack ? "#6ee7b7" : "#fcd34d"}`, marginBottom: "16px", fontSize: "0.9rem" }}>
                      {challenge100Stats.onTrack
                        ? "✅ ممتاز! أنت متقدم أو متوافق مع المعدل المطلوب للوصول إلى 100 ساعة في 12 يوماً."
                        : "⚠️ أنت خلف المعدل اليومي قليلاً؛ زد جلسات التركيز اليومية لتعويض الفارق والوصول إلى 100 ساعة في موعدك."}
                    </div>

                    {challenge100Stats.breakerName && (
                      <div style={{ padding: "12px 14px", borderRadius: "10px", background: "#fef3c7", border: "1px solid #f59e0b", marginBottom: "16px", fontWeight: "bold", color: "#78350f" }}>
                        👑 كاسر حاجز الـ 100 ساعة الأول: <b>{challenge100Stats.breakerName}</b> — ألف مبروك!
                      </div>
                    )}

                    {isDoctor && (
                      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center", background: "#f8fafc", padding: "12px", borderRadius: "10px", border: "1px solid #e2e8f0", marginBottom: "16px" }}>
                        <span style={{ fontSize: "0.86rem", fontWeight: "bold" }}>إدارة التحدي:</span>
                        <button type="button" className="secondary" onClick={handleReset100ChallengeWindow}>
                          بدء دورة 12 يوماً جديدة من 5 فجر اليوم
                        </button>
                        <select
                          value={firstBreakerStudentId}
                          onChange={e => handleSetFirstBreaker(e.target.value)}
                          style={{ padding: "7px 10px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                        >
                          <option value="">تحديد أول كاسر لحاجز 100 ساعة...</option>
                          {smartAnalytics.map(st => (
                            <option key={st.studentId} value={st.studentId}>{st.studentName}</option>
                          ))}
                        </select>
                      </div>
                    )}

                    <h3>ترتيب المتنافسين في تحدي الـ 100 ساعة (مفلتر ومنقّى بدون تكرار)</h3>
                    {challenge100Stats.ranked.length === 0 ? (
                      <p className="muted">لا توجد جلسات مسجلة ضمن نافذة التحدي حتى الآن.</p>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        {challenge100Stats.ranked.map((row, idx) => (
                          <div key={row.studentId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", borderRadius: "10px", border: "1px solid #e2e8f0", background: row.studentId === session?.user?.id ? "#f0fdf4" : "#ffffff", flexWrap: "wrap", gap: "8px" }}>
                            <div>
                              <b>#{idx + 1}</b> — <b>{row.name}</b>{" "}
                              {row.studentId === challenge100Stats.breakerStudentId && (
                                <span style={{ background: "#fef08a", color: "#854d0e", padding: "2px 8px", borderRadius: "999px", fontSize: "0.78rem", fontWeight: "bold", marginRight: "6px" }}>
                                  👑 كاسر 100 ساعة الأول
                                </span>
                              )}
                              {row.reached100 && (
                                <span style={{ background: "#dcfce7", color: "#166534", padding: "2px 8px", borderRadius: "999px", fontSize: "0.78rem", fontWeight: "bold", marginRight: "6px" }}>
                                  ⚡ أتم 100 ساعة
                                </span>
                              )}
                            </div>
                            <div style={{ fontWeight: "bold", color: "#0f766e" }}>
                              {formatDurationHoursMins(row.totalMins)} ({row.hoursDecimal} س · {row.pct}%)
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {tab === "badges_hall" && (
                  <section className="card">
                    <div className="eyebrow">الشارات والألقاب وكرسي الاعتراف الدراسي</div>
                    <h2>🏅 قاعة الشارات والألقاب</h2>
                    <p className="muted">اختر اللقب الذي يظهر في ملفك، وتابع شارات التميز، وشارك في كرسي الاعتراف الدراسي اليومي.</p>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "12px", marginBottom: "20px" }}>
                      {unlockedBadges.map(badge => {
                        const isSelected = selectedBadgeTitle === badge.title;
                        return (
                          <div
                            key={badge.id}
                            style={{
                              border: isSelected ? "2px solid #2563eb" : "1px solid #e2e8f0",
                              borderRadius: "12px",
                              padding: "14px",
                              background: badge.earned ? "#ffffff" : "#f8fafc",
                              opacity: badge.earned ? 1 : 0.75
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                              <span style={{ fontSize: "1.5rem" }}>{badge.icon}</span>
                              <span style={{ fontSize: "0.78rem", fontWeight: "bold", padding: "2px 8px", borderRadius: "999px", background: badge.earned ? "#dcfce7" : "#e2e8f0", color: badge.earned ? "#166534" : "#475569" }}>
                                {badge.earned ? "مفتوحة ✅" : "قيد التحقيق"}
                              </span>
                            </div>
                            <div style={{ fontWeight: "bold", marginBottom: "4px" }}>{badge.title}</div>
                            <p style={{ fontSize: "0.84rem", color: "#64748b", margin: "0 0 10px" }}>{badge.subtitle}</p>
                            <button
                              type="button"
                              className={isSelected ? "primary" : "secondary"}
                              onClick={() => handleSelectBadge(badge.title)}
                            >
                              {isSelected ? "اللقب مفعّل حالياً" : "تفعيل هذا اللقب"}
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    <hr style={{ border: "none", borderTop: "1px solid #e2e8f0", margin: "20px 0" }} />

                    <h3>🪑 كرسي الاعتراف الدراسي</h3>
                    <p className="muted">اكتب بصراحة ما أنجزته وما عطّلك اليوم لكي نصحح المسار غداً من 5:00 فجراً.</p>
                    <form onSubmit={handleAddConfession} className="form" style={{ marginBottom: "18px" }}>
                      <label>ما الذي أنجزته اليوم؟
                        <input value={confessionInput} onChange={e => setConfessionInput(e.target.value)} placeholder="مثال: أنهيت باب الكهرباء وحليت تدريباته..." />
                      </label>
                      <label>ما الذي عطّلك أو شتتك اليوم؟
                        <input value={confessionBlocked} onChange={e => setConfessionBlocked(e.target.value)} placeholder="مثال: تأخرت في بدء أول جلسة أو طال وقت الراحة..." />
                      </label>
                      <label>مادة تحتاج فيها دعماً أو تركيزاً أكبر
                        <select value={confessionHelpSubject} onChange={e => setConfessionHelpSubject(e.target.value)}>
                          {availableSubjects.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                        </select>
                      </label>
                      <label>هدفك الأساسي لليوم التالي
                        <input value={confessionTomorrowGoal} onChange={e => setConfessionTomorrowGoal(e.target.value)} placeholder="مثال: بدء أول جلسة 5:00 فجراً وإتمام ورد القرآن..." />
                      </label>
                      <label style={{ display: "flex", alignItems: "center", gap: "8px", flexDirection: "row" }}>
                        <input type="checkbox" checked={confessionAnon} onChange={e => setConfessionAnon(e.target.checked)} style={{ width: "auto" }} />
                        <span>نشر الاعتراف بدون إظهار اسمي</span>
                      </label>
                      <button type="submit" className="primary">تسجيل الاعتراف الدراسي</button>
                    </form>

                    {confessionsList.length === 0 ? (
                      <p className="muted">لا توجد اعترافات مسجلة بعد.</p>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                        {confessionsList.map(c => (
                          <div key={c.id} style={{ padding: "12px", borderRadius: "10px", background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", color: "#64748b", marginBottom: "6px" }}>
                              <b>{c.author}</b>
                              <span>يوم {c.dayKey}</span>
                            </div>
                            <div style={{ whiteSpace: "pre-line", fontSize: "0.9rem", color: "#1e293b" }}>{c.text}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {tab === "tasks" && (
                  <section className="card">
                    <div className="eyebrow">جدول المهام</div>
                    <h2>إدارة المهام ومؤقت التركيز</h2>
                    <form onSubmit={createMyTask} className="form" style={{ marginBottom: "18px" }}>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px" }}>
                        <label>المادة
                          <select value={myTaskSubject} onChange={e => setMyTaskSubject(e.target.value)}>
                            {availableSubjects.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                          </select>
                        </label>
                        <label>موعد المهمة
                          <select value={myTaskSchedule} onChange={e => setMyTaskSchedule(e.target.value as "today" | "tomorrow")}>
                            <option value="today">اليوم ({currentStudyDayKey})</option>
                            <option value="tomorrow">غداً (تنتقل تلقائياً 5 فجراً)</option>
                          </select>
                        </label>
                      </div>
                      <label>عنوان المهمة
                        <input value={myTaskTitle} onChange={e => setMyTaskTitle(e.target.value)} placeholder="مثال: حل 40 سؤال على الدرس الأول..." required />
                      </label>
                      <button type="submit" className="primary">إضافة المهمة</button>
                    </form>

                    <div className="switch" style={{ marginBottom: "14px" }}>
                      <button type="button" className={taskFilterTab === "today" ? "chosen" : ""} onClick={() => setTaskFilterTab("today")}>مهام اليوم</button>
                      <button type="button" className={taskFilterTab === "tomorrow" ? "chosen" : ""} onClick={() => setTaskFilterTab("tomorrow")}>مهام الغد</button>
                      <button type="button" className={taskFilterTab === "completed" ? "chosen" : ""} onClick={() => setTaskFilterTab("completed")}>المكتملة</button>
                    </div>

                    {(() => {
                      const mine = tasks.filter(t => t.student_id === session?.user?.id || !t.student_id);
                      const filtered = mine.filter(t => {
                        const bucket = getTaskScheduleBucket(t);
                        if (bucket === "expired") return false;
                        if (taskFilterTab === "completed") return bucket === "completed";
                        if (taskFilterTab === "tomorrow") return bucket === "tomorrow";
                        return bucket === "today";
                      });

                      if (filtered.length === 0) {
                        return <p className="muted">لا توجد مهام في هذا القسم حالياً.</p>;
                      }

                      return (
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          {filtered.map(t => {
                            const isRunning = activeTimerTaskId === t.id;
                            const spentMins = isRunning
                              ? Math.floor(taskSeconds / 60)
                              : Math.max(Number(t.time_spent) || 0, Math.floor((taskSecondsById[t.id] || 0) / 60));
                            const done = isTaskCompletedRow(t);
                            const subInfo = mySub(t.id);

                            return (
                              <div key={t.id} style={{ padding: "12px 14px", borderRadius: "12px", border: "1px solid #e2e8f0", background: done ? "#f0fdf4" : "#ffffff" }}>
                                {editingTaskId === t.id ? (
                                  <div className="form">
                                    <select value={editTaskSubject} onChange={e => setEditTaskSubject(e.target.value)}>
                                      {availableSubjects.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                                    </select>
                                    <input value={editTaskTitle} onChange={e => setEditTaskTitle(e.target.value)} />
                                    <div style={{ display: "flex", gap: "8px" }}>
                                      <button type="button" className="primary" onClick={() => void saveTaskEdit(t.id)}>حفظ</button>
                                      <button type="button" className="secondary" onClick={cancelEditingTask}>إلغاء</button>
                                    </div>
                                  </div>
                                ) : (
                                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                                    <div>
                                      <div style={{ fontWeight: "bold", fontSize: "0.98rem" }}>{t.title}</div>
                                      <div style={{ fontSize: "0.82rem", color: "#64748b", marginTop: "3px" }}>
                                        المادة: <b>{t.subject || "عام"}</b> • الوقت المسجل: <b>{isRunning ? formatClockFromSeconds(taskSeconds) : formatDurationHoursMins(spentMins)}</b>
                                        {subInfo?.status && <span> • الحالة: <b>{subInfo.status === "approved" ? "معتمد ✅" : subInfo.status === "submitted" ? "بانتظار المراجعة ⏳" : subInfo.status}</b></span>}
                                      </div>
                                    </div>
                                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                                      {!done && (
                                        <>
                                          <button type="button" className={isRunning ? "primary" : "secondary"} disabled={timerActionBusy} onClick={() => void toggleTaskTimer(t.id, Number(t.time_spent) || 0)}>
                                            {isRunning ? "إيقاف وحفظ المؤقت" : "بدء المؤقت"}
                                          </button>
                                          <button type="button" className="primary" onClick={() => openProofModal(t)}>
                                            إرسال إثبات الإنجاز
                                          </button>
                                        </>
                                      )}
                                      <button type="button" className="secondary" onClick={() => startEditingTask(t)}>تعديل</button>
                                      <button type="button" className="logout" onClick={() => requestDeleteMyTask(t.id, t.title)}>حذف</button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </section>
                )}

                {tab === "submission" && (
                  <section className="card">
                    <h2>إثبات الإنجاز</h2>
                    <p className="muted">اختر المهمة المراد إرسال صورة إثبات إنجازها من جدول المهام، أو راجع حالة إرسالاتك السابقة.</p>
                    {submissions.length === 0 ? (
                      <p className="muted">لا توجد إرسالات مسجلة بعد.</p>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        {submissions.map(s => (
                          <div key={s.id} style={{ padding: "10px 12px", borderRadius: "10px", border: "1px solid #e2e8f0", background: "#f8fafc" }}>
                            <b>مهمة #{String(s.task_id || "").slice(0, 6)}</b> — الحالة: <b>{s.status}</b>
                            {s.proof_image_url && (
                              <div style={{ marginTop: "6px" }}>
                                <a href={s.proof_image_url} target="_blank" rel="noreferrer">عرض صورة الإثبات</a>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {tab === "subject_progress" && (
                  <section className="card">
                    <h2>📚 لوحة إنجاز المواد الدراسية</h2>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" }}>
                      {subjectProgress.map(sp => (
                        <div key={sp.subject} style={{ padding: "12px", borderRadius: "10px", border: "1px solid #e2e8f0", background: "#ffffff" }}>
                          <div style={{ fontWeight: "bold" }}>{sp.subject}</div>
                          <div style={{ fontSize: "0.84rem", color: "#64748b", margin: "4px 0" }}>
                            المهام: {sp.completed} / {sp.total} • الوقت: {formatDurationHoursMins(sp.totalMins)}
                          </div>
                          <div style={{ background: "#f1f5f9", height: "8px", borderRadius: "999px", overflow: "hidden" }}>
                            <div style={{ width: `${sp.percent}%`, height: "100%", background: "#10b981" }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {tab === "analytics_dashboard" && (
                  <section className="card">
                    <h2>📊 تقرير الأداء وإحصائيات الإنجاز</h2>
                    <div className="stats">
                      <Stat label="تركيز اليوم (من 5 فجر)" value={formatDurationHoursMins(currentStudentFocusMinsToday)} />
                      <Stat label="المهام المكتملة" value={currentStudentCompletedTasksCount} />
                      <Stat label="نقاط العبادات التراكمية" value={ibadahBonus} />
                      <Stat label="إجمالي النقاط" value={totalPoints} />
                    </div>
                  </section>
                )}

                {tab === "backlog_plan" && (
                  <section className="card">
                    <h2>خطة إنقاذ التراكمات</h2>
                    <form onSubmit={calculateBacklog} className="form">
                      <label>المادة<input value={backlogSubject} onChange={e => setBacklogSubject(e.target.value)} placeholder="مثال: الفيزياء" /></label>
                      <label>عدد الدروس أو الفصول المتراكمة<input type="number" min={1} value={backlogLessons} onChange={e => setBacklogLessons(e.target.value)} required /></label>
                      <label>عدد الأيام المتاحة للإنهاء<input type="number" min={1} value={backlogDays} onChange={e => setBacklogDays(e.target.value)} required /></label>
                      <button type="submit" className="primary">حساب الخطة اليومية</button>
                    </form>
                    {backlogPlan && (
                      <div style={{ marginTop: "14px", padding: "12px", borderRadius: "10px", background: "#ecfdf5", border: "1px solid #6ee7b7" }}>
                        المطلوب في <b>{backlogPlan.subject}</b>: إنجاز <b>{backlogPlan.daily}</b> درس/جزء يومياً لمدة <b>{backlogPlan.days}</b> أيام لإنهاء <b>{backlogPlan.lessons}</b>.
                      </div>
                    )}
                  </section>
                )}

                {tab === "ibadah" && (
                  <section className="card">
                    <h2>جدول العبادات وورد القرآن</h2>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "10px", marginBottom: "16px" }}>
                      {(
                        [
                          ["fajr", "صلاة الفجر"],
                          ["dhuhr", "صلاة الظهر"],
                          ["asr", "صلاة العصر"],
                          ["maghrib", "صلاة المغرب"],
                          ["isha", "صلاة العشاء"],
                          ["azkarSabah", "أذكار الصباح"],
                          ["azkarMasaa", "أذكار المساء"],
                          ["quran", "ورد القرآن اليومي"]
                        ] as [keyof typeof ibadah, string][]
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          className={ibadah[k] ? "primary" : "secondary"}
                          onClick={() => toggleIbadahKey(k)}
                        >
                          {lbl}: {ibadah[k] ? "تم ✅" : "لم يتم"}
                        </button>
                      ))}
                    </div>

                    <div style={{ padding: "14px", borderRadius: "12px", background: "#f8fafc", border: "1px solid #e2e8f0", marginBottom: "14px" }}>
                      <h3 style={{ marginTop: 0 }}>📖 متتبع الورد القرآني التلقائي</h3>
                      <p style={{ margin: "4px 0" }}><b>ورد اليوم:</b> {todayWirdLabel}</p>
                      <p style={{ margin: "4px 0 10px", color: "#475569" }}><b>الورد التالي:</b> {nextDayWirdLabel}</p>
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                        <button type="button" className="primary" disabled={isTodayWirdCompleted} onClick={completeTodayQuranWird}>
                          {isTodayWirdCompleted ? "تم إتمام ورد اليوم ✅" : "إتمام ورد اليوم والانتقال للتالي"}
                        </button>
                        <button type="button" className="secondary" onClick={() => void resetTodayIbadah()}>
                          تصفير عبادات اليوم فقط
                        </button>
                      </div>
                    </div>
                  </section>
                )}

                {tab === "live_room" && (
                  <section className="card">
                    <h2>غرفة المذاكرة وساعة التركيز</h2>
                    <div className="stats" style={{ marginBottom: "14px" }}>
                      <Stat label="وضع المؤقت" value={pomoMode === "focus" ? "تركيز (60د)" : "راحة (10د)"} />
                      <Stat label="العد التنازلي" value={formatClockFromSeconds(pomoSeconds)} />
                      <Stat label="المذاكرون الآن" value={currentlyStudying.length} />
                    </div>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "18px" }}>
                      <button type="button" className="primary" onClick={() => void handleTogglePomo()}>
                        {pomoRunning ? "إيقاف مؤقت" : "بدء ساعة التركيز"}
                      </button>
                      <button type="button" className="secondary" onClick={() => handleResetPomo("focus")}>إعادة ضبط التركيز</button>
                      <button type="button" className="secondary" onClick={() => handleResetPomo("break")}>بدء راحة 10 دقائق</button>
                    </div>

                    <h3>المذاكرون الآن</h3>
                    {currentlyStudying.length === 0 ? (
                      <p className="muted">لا يوجد طلاب يذاكرون الآن.</p>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "18px" }}>
                        {currentlyStudying.map(st => (
                          <div key={st.id} style={{ padding: "10px 12px", borderRadius: "10px", border: "1px solid #e2e8f0", background: "#f0fdf4", display: "flex", justifyContent: "space-between" }}>
                            <b>{st.name}</b>
                            <span>الجلسة: {formatDurationHoursMins(st.currentSessionMins)} • إجمالي اليوم: {formatDurationHoursMins(st.totalDayMins)}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <h3>سجل جلسات اليوم (من 5:00 فجراً)</h3>
                    {todayStats.length === 0 ? (
                      <p className="muted">لا توجد جلسات مسجلة اليوم بعد.</p>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        {todayStats.map(([uid, info], idx) => (
                          <div key={uid} style={{ padding: "10px 12px", borderRadius: "10px", border: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between" }}>
                            <span><b>#{idx + 1}</b> {info.name}</span>
                            <b>{formatDurationHoursMins(info.totalMins)}</b>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {tab === "student_ai" && (
                  <section className="card">
                    <h2>مساعد المذاكرة الذكي (AI)</h2>
                    <form onSubmit={handleStudentAiSubmit} className="form">
                      <label>الوضع
                        <select value={studentAiMode} onChange={e => setStudentAiMode(e.target.value as "explain" | "organize")}>
                          <option value="explain">شرح وتبسيط مفهوم</option>
                          <option value="organize">تنظيم وتقسيم مهام</option>
                        </select>
                      </label>
                      <label>اكتب سؤالك أو خطتك
                        <textarea rows={4} value={studentAiPrompt} onChange={e => setStudentAiPrompt(e.target.value)} placeholder="اكتب ما تريد شرحه أو تنظيمه..." required />
                      </label>
                      <button type="submit" className="primary" disabled={studentAiLoading}>
                        {studentAiLoading ? "جارٍ التفكير..." : "إرسال للمساعد الذكي"}
                      </button>
                    </form>
                    {studentAiReply && (
                      <div style={{ marginTop: "14px", padding: "12px", borderRadius: "10px", background: "#f8fafc", border: "1px solid #cbd5e1", whiteSpace: "pre-line" }}>
                        {studentAiReply}
                      </div>
                    )}
                    {studentAiTasks.length > 0 && (
                      <div style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "8px" }}>
                        {studentAiTasks.map((item, idx) => (
                          <div key={idx} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 12px", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                            <span><b>{item.subject}:</b> {item.title}</span>
                            <button type="button" className="secondary" onClick={() => void addSuggestedTaskToBoard(item)}>إضافة للمهام</button>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {tab === "weekly_req" && (
                  <section className="card">
                    <h2>طلب جدول أسبوعي من الدكتور</h2>
                    <form onSubmit={submitWeeklyScheduleRequest} className="form" style={{ marginBottom: "16px" }}>
                      <label>المواد المطلوبة<input value={reqSubjects} onChange={e => setReqSubjects(e.target.value)} required /></label>
                      <label>الساعات المتاحة يومياً<input value={reqHours} onChange={e => setReqHours(e.target.value)} required /></label>
                      <label>التراكمات (اختياري)<input value={reqBacklogs} onChange={e => setReqBacklogs(e.target.value)} /></label>
                      <label>ملاحظات إضافية<textarea rows={3} value={reqNotes} onChange={e => setReqNotes(e.target.value)} /></label>
                      <button type="submit" className="primary" disabled={reqSending}>{reqSending ? "جارٍ الإرسال..." : "إرسال الطلب"}</button>
                    </form>

                    <h3>تقرير اليوم وخطة الغد</h3>
                    <div style={{ marginBottom: "10px", display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      <button type="button" className="secondary" onClick={importCompletedTasksIntoAchievement}>استيراد المهام المكتملة</button>
                      <button type="button" className="secondary" onClick={addAchievementRow}>+ سطر إنجاز</button>
                      <button type="button" className="secondary" onClick={addTomorrowPlanRow}>+ سطر خطة الغد</button>
                    </div>
                    {todayAchievementRows.map(r => (
                      <div key={r.id} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: "6px", marginBottom: "8px" }}>
                        <select value={r.subject} onChange={e => updateAchievementRow(r.id, "subject", e.target.value)}>
                          {availableSubjects.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                        <select value={r.activityType} onChange={e => updateAchievementRow(r.id, "activityType", e.target.value)}>
                          {activityTypes.map(a => <option key={a} value={a}>{a}</option>)}
                        </select>
                        <input value={r.sourceBook} onChange={e => updateAchievementRow(r.id, "sourceBook", e.target.value)} placeholder="الكتاب / المصدر" />
                        <input value={r.completedCount} onChange={e => updateAchievementRow(r.id, "completedCount", e.target.value)} placeholder="الكمية / عدد الأسئلة" />
                        <button type="button" className="logout" onClick={() => removeAchievementRow(r.id)}>حذف</button>
                      </div>
                    ))}
                    {tomorrowPlanRows.map(r => (
                      <div key={r.id} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "6px", marginBottom: "8px" }}>
                        <select value={r.subject} onChange={e => updateTomorrowPlanRow(r.id, "subject", e.target.value)}>
                          {availableSubjects.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                        <input value={r.sourceBook} onChange={e => updateTomorrowPlanRow(r.id, "sourceBook", e.target.value)} placeholder="الكتاب / المصدر للغد" />
                        <input value={r.planDetails} onChange={e => updateTomorrowPlanRow(r.id, "planDetails", e.target.value)} placeholder="تفاصيل خطة الغد" />
                        <button type="button" className="logout" onClick={() => removeTomorrowPlanRow(r.id)}>حذف</button>
                      </div>
                    ))}
                    <input value={platformSyncNotes} onChange={e => setPlatformSyncNotes(e.target.value)} placeholder="ملاحظات إضافية..." style={{ width: "100%", padding: "8px", borderRadius: "8px", border: "1px solid #cbd5e1", marginBottom: "10px" }} />
                    <pre style={{ background: "#f8fafc", padding: "12px", borderRadius: "10px", border: "1px solid #e2e8f0", whiteSpace: "pre-wrap", fontSize: "0.84rem" }}>{aiCopyPayloadText}</pre>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "10px" }}>
                      <button
                        type="button"
                        className="secondary"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(aiCopyPayloadText);
                            setCopiedAiPayload(true);
                            setMessage("تم نسخ التقرير الكامل!");
                            window.setTimeout(() => setCopiedAiPayload(false), 2000);
                          } catch (_e) {}
                        }}
                      >
                        {copiedAiPayload ? "تم النسخ ✅" : "نسخ التقرير"}
                      </button>
                      <button type="button" className="primary" disabled={sendingDailyPayload} onClick={() => void sendStructuredDailyReportToDoctor()}>
                        {sendingDailyPayload ? "جارٍ الإرسال..." : "إرسال تقرير اليوم للدكتور"}
                      </button>
                    </div>
                  </section>
                )}

                {tab === "discussions" && (
                  <section className="card">
                    <h2>منتدى المناقشات</h2>
                    <form onSubmit={addDiscussion} className="form" style={{ marginBottom: "16px" }}>
                      <label>عنوان الموضوع<input value={newDiscTitle} onChange={e => setNewDiscTitle(e.target.value)} required /></label>
                      <label>تفاصيل النقاش<textarea rows={3} value={newDiscBody} onChange={e => setNewDiscBody(e.target.value)} /></label>
                      <button type="submit" className="primary">نشر الموضوع</button>
                    </form>
                    {discussions.length === 0 ? (
                      <p className="muted">لا توجد مناقشات بعد.</p>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                        {discussions.map(d => (
                          <div key={d.id} style={{ padding: "12px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
                            <b>{d.title}</b> <small className="muted">({d.student?.full_name || "مشارِك"})</small>
                            {d.body && <p style={{ margin: "6px 0 0", whiteSpace: "pre-line" }}>{d.body}</p>}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {tab === "reports" && (
                  <section className="card">
                    <h2>تقارير الأداء</h2>
                    {studentReports.length === 0 ? (
                      <p className="muted">لا توجد تقارير مرسلة لك حتى الآن.</p>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                        {studentReports.map(r => (
                          <div key={r.id} style={{ padding: "12px", borderRadius: "10px", border: "1px solid #e2e8f0", background: "#f8fafc" }}>
                            <b>{r.title || "تقرير"}</b>
                            <pre style={{ margin: "6px 0 0", whiteSpace: "pre-wrap", fontFamily: "inherit" }}>{r.summary}</pre>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {tab === "doctor_chat" && (
                  <section className="card">
                    <h2>تواصل مع الدكتور</h2>
                    <form onSubmit={sendDoctorMessage} className="form">
                      <label>عنوان الرسالة<input value={doctorMsgTitle} onChange={e => setDoctorMsgTitle(e.target.value)} required /></label>
                      <label>نص الرسالة<textarea rows={4} value={doctorMsgBody} onChange={e => setDoctorMsgBody(e.target.value)} required /></label>
                      <button type="submit" className="primary">إرسال للدكتور</button>
                    </form>
                  </section>
                )}

                {tab === "competitions" && (
                  <section className="card">
                    <h2>المنافسات وأبطال الأسبوع</h2>
                    <h3>أبطال اليوم (من 5:00 فجراً)</h3>
                    {dailyHonorStats.length === 0 ? (
                      <p className="muted">لا توجد ساعات تركيز مسجلة اليوم بعد.</p>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "16px" }}>
                        {dailyHonorStats.map(([uid, info], idx) => (
                          <div key={uid} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 12px", borderRadius: "10px", border: "1px solid #e2e8f0", flexWrap: "wrap", gap: "8px" }}>
                            <span><b>#{idx + 1}</b> {info.name} — <b>{formatDurationHoursMins(info.totalMins)}</b></span>
                            {isDoctor && (
                              <button type="button" className="secondary" disabled={honoringStudentId === uid} onClick={() => void pinDailyMedal(uid)}>
                                {pinnedDayHonoreeId === uid ? "وسام اليوم مثبّت 🏅" : "تثبيت وسام اليوم"}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    <h3>أبطال الأسبوع (آخر 7 أيام)</h3>
                    {weeklyHonorStats.length === 0 ? (
                      <p className="muted">لا توجد بيانات أسبوعية بعد.</p>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "16px" }}>
                        {weeklyHonorStats.map(([uid, info], idx) => (
                          <div key={uid} style={{ display: "flex", justifyContent: "space-between", padding: "8px 12px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
                            <span><b>#{idx + 1}</b> {info.name}</span>
                            <b>{formatDurationHoursMins(info.totalMins)}</b>
                          </div>
                        ))}
                      </div>
                    )}

                    <h3>أبطال الشهر الحالي</h3>
                    {monthlyHonorStats.length === 0 ? (
                      <p className="muted">لا توجد بيانات شهرية بعد.</p>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        {monthlyHonorStats.map(([uid, info], idx) => (
                          <div key={uid} style={{ display: "flex", justifyContent: "space-between", padding: "8px 12px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
                            <span><b>#{idx + 1}</b> {info.name}</span>
                            <b>{formatDurationHoursMins(info.totalMins)}</b>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {tab === "notifications" && (
                  <section className="card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                      <h2 style={{ margin: 0 }}>الإشعارات</h2>
                      <button type="button" className="secondary" onClick={() => void markAllNotificationsRead()}>تحديد الكل كمقروء</button>
                    </div>
                    {notifications.length === 0 ? (
                      <p className="muted">لا توجد إشعارات.</p>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        {notifications.map(n => (
                          <div key={n.id} style={{ padding: "10px 12px", borderRadius: "10px", border: "1px solid #e2e8f0", background: n.is_read ? "#ffffff" : "#eff6ff" }}>
                            <b>{n.title}</b>
                            {n.body && <p style={{ margin: "4px 0 0" }}>{n.body}</p>}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {tab === "profile" && (
                  <section className="card">
                    <h2>ملفي الشخصي</h2>
                    <p><b>الاسم:</b> {profile.full_name}</p>
                    <p><b>اللقب المفعّل:</b> {selectedBadgeTitle}</p>
                    <p><b>المستوى:</b> {levelInfo.title} ({levelInfo.stage})</p>
                    <p><b>مجموع النقاط:</b> {totalPoints}</p>
                  </section>
                )}

                {tab === "doctor_ai" && isDoctor && (
                  <section className="card">
                    <h2>لوحة الـ AI (جداول وتقارير)</h2>
                    {scheduleRequests.length > 0 && (
                      <label style={{ display: "block", marginBottom: "12px" }}>
                        اختيار طلب جدول أسبوعي وارد
                        <select value={docSelectedRequestId} onChange={e => handleSelectScheduleRequest(e.target.value)}>
                          <option value="">— اختر طلباً —</option>
                          {scheduleRequests.map(r => (
                            <option key={r.id} value={r.id}>{r.student?.full_name || "طالب"} — {r.subjects}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    <form onSubmit={handleDoctorAiGenerate} className="form">
                      <label>النوع
                        <select value={docAiAction} onChange={e => setDocAiAction(e.target.value as "weekly_schedule" | "daily_report")}>
                          <option value="daily_report">تقرير يومي</option>
                          <option value="weekly_schedule">جدول أسبوعي</option>
                        </select>
                      </label>
                      <label>الطالب
                        <select value={docTargetStudentId} onChange={e => autofillStudentDayData(e.target.value)}>
                          <option value="">— اختر الطالب —</option>
                          {smartAnalytics.map(st => (
                            <option key={st.studentId} value={st.studentId}>{st.studentName}</option>
                          ))}
                        </select>
                      </label>
                      <label>عنوان التقرير أو الجدول<input value={docReportTitle} onChange={e => setDocReportTitle(e.target.value)} /></label>
                      <label>المواد / المهام<textarea rows={2} value={docSubjects} onChange={e => setDocSubjects(e.target.value)} /></label>
                      <label>الساعات / الوقت<input value={docHours} onChange={e => setDocHours(e.target.value)} /></label>
                      <label>التراكمات<input value={docBacklogs} onChange={e => setDocBacklogs(e.target.value)} /></label>
                      <label>ملاحظات<textarea rows={2} value={docNotes} onChange={e => setDocNotes(e.target.value)} /></label>
                      <button type="submit" className="primary" disabled={docAiLoading}>{docAiLoading ? "جارٍ التوليد..." : "توليد النص"}</button>
                    </form>
                    {docGeneratedText && (
                      <div style={{ marginTop: "14px" }}>
                        <textarea rows={8} value={docGeneratedText} onChange={e => setDocGeneratedText(e.target.value)} style={{ width: "100%", padding: "10px", borderRadius: "10px", border: "1px solid #cbd5e1" }} />
                        <button type="button" className="primary" style={{ marginTop: "8px" }} disabled={docSendingReport || !docTargetStudentId} onClick={() => void sendGeneratedToStudent()}>
                          {docSendingReport ? "جارٍ الإرسال..." : "إرسال للطالب"}
                        </button>
                      </div>
                    )}
                  </section>
                )}

                {tab === "daily_report" && isDoctor && (
                  <section className="card">
                    <h2>📋 إرسال تقرير اليوم للطالب</h2>
                    <form onSubmit={sendStudentAchievementReport} className="form">
                      <label>اختر الطالب
                        <select value={achStudentId} onChange={e => setAchStudentId(e.target.value)} required>
                          <option value="">— اختر الطالب —</option>
                          {smartAnalytics.map(st => (
                            <option key={st.studentId} value={st.studentId}>{st.studentName}</option>
                          ))}
                        </select>
                      </label>
                      <label>نقاط إضافية/معتمدة (اختياري)<input type="number" value={achPointsInput} onChange={e => setAchPointsInput(e.target.value)} /></label>
                      <label>رسالة أو ملاحظة للدكتور (اختياري)<textarea rows={3} value={achDoctorNote} onChange={e => setAchDoctorNote(e.target.value)} /></label>
                      <button type="submit" className="primary" disabled={achSending}>{achSending ? "جارٍ الإرسال..." : "إرسال تقرير الإنجاز"}</button>
                    </form>
                  </section>
                )}

                {tab === "smart_analytics" && isDoctor && (
                  <section className="card">
                    <h2>📊 لوحة إحصائيات الطلاب</h2>
                    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                      {smartAnalytics.map(st => {
                        const dayMins = todayStats.find(([uid]) => uid === st.studentId)?.[1]?.totalMins || 0;
                        return (
                          <div key={st.studentId} style={{ padding: "12px", borderRadius: "10px", border: "1px solid #e2e8f0", background: "#ffffff" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                              <div>
                                <b>{st.studentName}</b> — <span style={{ color: "#64748b" }}>{st.statusBadge}</span>
                                <div style={{ fontSize: "0.84rem", marginTop: "4px" }}>
                                  تركيز اليوم: <b>{formatDurationHoursMins(dayMins)}</b> • النقاط: <b>{st.studentPoints}</b> • المهام المعتمدة: <b>{st.approvedCount}</b>
                                </div>
                              </div>
                              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                                <input
                                  type="number"
                                  value={manualBonusPointsMap[st.studentId] ?? "10"}
                                  onChange={e => setManualBonusPointsMap(prev => ({ ...prev, [st.studentId]: e.target.value }))}
                                  style={{ width: "76px", padding: "6px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                                />
                                <input
                                  placeholder="السبب..."
                                  value={manualBonusReasonMap[st.studentId] ?? ""}
                                  onChange={e => setManualBonusReasonMap(prev => ({ ...prev, [st.studentId]: e.target.value }))}
                                  style={{ width: "130px", padding: "6px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                                />
                                <button type="button" className="primary" disabled={manualBonusBusyId === st.studentId} onClick={() => void addManualPointsToStudent(st.studentId, st.studentName)}>
                                  إضافة نقاط
                                </button>
                                <button type="button" className="secondary" onClick={() => void sendEncouragementNudge(st.studentId, st.studentName)}>
                                  تشجيع
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {tab === "doctor_inbox" && isDoctor && (
                  <section className="card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
                      <h2 style={{ margin: 0 }}>صندوق رسائل الطلاب</h2>
                      <button type="button" className="secondary" onClick={() => setShowArchivedNotes(prev => !prev)}>
                        {showArchivedNotes ? "عرض الرسائل النشطة" : `عرض المؤرشف (${archivedNoteIds.length})`}
                      </button>
                    </div>
                    {(() => {
                      const visibleNotes = studentNotes.filter(n =>
                        showArchivedNotes ? archivedNoteIds.includes(n.id) : !archivedNoteIds.includes(n.id)
                      );
                      if (visibleNotes.length === 0) return <p className="muted">لا توجد رسائل في هذا القسم.</p>;
                      return (
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          {visibleNotes.map(n => (
                            <div key={n.id} style={{ padding: "12px", borderRadius: "10px", border: "1px solid #e2e8f0", background: "#f8fafc" }}>
                              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                                <b>{n.note_title || "رسالة طالب"} — <span style={{ color: "#2563eb" }}>{n.student?.full_name || "طالب"}</span></b>
                                <div style={{ display: "flex", gap: "6px" }}>
                                  <button type="button" className="secondary" onClick={() => void handleCopyInboxNoteForAi(n.id, n.note_title || "", n.note_body || "")}>
                                    {copiedInboxNoteId === n.id ? "تم النسخ ✅" : "نسخ للـ AI"}
                                  </button>
                                  <button type="button" className="secondary" onClick={() => setReplyingToStudentId(n.student_id)}>رد</button>
                                  <button type="button" className="secondary" onClick={() => toggleArchiveDoctorNote(n.id)}>
                                    {archivedNoteIds.includes(n.id) ? "استعادة" : "أرشفة"}
                                  </button>
                                </div>
                              </div>
                              {n.note_body && <pre style={{ margin: "8px 0 0", whiteSpace: "pre-wrap", fontFamily: "inherit" }}>{n.note_body}</pre>}
                              {replyingToStudentId === n.student_id && (
                                <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
                                  <input value={replyText} onChange={e => setReplyText(e.target.value)} placeholder="اكتب ردك للطالب..." style={{ flex: 1, padding: "8px", borderRadius: "8px", border: "1px solid #cbd5e1" }} />
                                  <button type="button" className="primary" onClick={() => void sendReplyToStudent(n.student_id, n.student?.full_name || "طالب")}>إرسال الرد</button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </section>
                )}

                {tab === "requests" && isDoctor && (
                  <section className="card">
                    <h2>طلبات الانضمام</h2>
                    {members.length === 0 ? (
                      <p className="muted">لا توجد طلبات انضمام.</p>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                        {members.map(m => (
                          <div key={m.id} style={{ padding: "12px", borderRadius: "10px", border: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                            <div>
                              <b>{m.student?.full_name || "طالب"}</b> — الحالة: <b>{m.status}</b>
                            </div>
                            <div style={{ display: "flex", gap: "8px" }}>
                              {m.status !== "active" && (
                                <button type="button" className="primary" onClick={() => void reviewMember(m.id, "active")}>قبول</button>
                              )}
                              {m.status !== "rejected" && (
                                <button type="button" className="secondary" onClick={() => void reviewMember(m.id, "rejected")}>رفض</button>
                              )}
                              <button type="button" className="logout" onClick={() => requestRemoveStudentFromCamp(m.id, m.student_id, m.student?.full_name || "طالب")}>إزالة</button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {tab === "reviews" && isDoctor && (
                  <section className="card">
                    <h2>مراجعة إنجازات الطلاب</h2>
                    {submissions.length === 0 ? (
                      <p className="muted">لا توجد إرسالات للمراجعة.</p>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                        {submissions.map(s => (
                          <div key={s.id} style={{ padding: "12px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
                            <b>{s.student?.full_name || "طالب"}</b> — <b>{s.task?.title || "مهمة"}</b> ({s.status})
                            {s.proof_image_url && (
                              <div style={{ margin: "6px 0" }}>
                                <a href={s.proof_image_url} target="_blank" rel="noreferrer">فتح صورة الإثبات</a>
                              </div>
                            )}
                            <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
                              <button type="button" className="primary" onClick={() => void reviewSubmission(s.id, "approved")}>اعتماد</button>
                              <button type="button" className="logout" onClick={() => void reviewSubmission(s.id, "rejected")}>رفض</button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {tab === "announcements" && isDoctor && (
                  <section className="card">
                    <h2>الإعلانات</h2>
                    {announcements.length === 0 ? (
                      <p className="muted">لا توجد إعلانات منشورة.</p>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                        {announcements.map(a => (
                          <div key={a.id} style={{ padding: "12px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
                            <b>{a.title}</b>
                            {a.body && <p style={{ margin: "4px 0 0" }}>{a.body}</p>}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}
              </>
            )}
          </section>

          {proofTask && (
            <div style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.65)", display: "flex", alignItems: "center", justifyContent: "center", padding: "16px", zIndex: 1000 }}>
              <div className="card" style={{ maxWidth: "460px", width: "100%" }}>
                <h3 style={{ marginTop: 0 }}>إثبات إنجاز: {proofTask.title}</h3>
                <p className="muted">ارفع صورة واضحة لإنجازك أو حلك قبل إرسال المهمة.</p>
                <input type="file" accept="image/*" onChange={handleProofFileSelect} style={{ marginBottom: "12px" }} />
                {proofPreview && (
                  <div style={{ marginBottom: "12px", textAlign: "center" }}>
                    <img src={proofPreview} alt="معاينة الإثبات" style={{ maxWidth: "100%", maxHeight: "220px", borderRadius: "10px" }} />
                  </div>
                )}
                <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
                  <button type="button" className="secondary" disabled={proofSubmitting} onClick={closeProofModal}>إلغاء</button>
                  <button type="button" className="primary" disabled={proofSubmitting || !proofFile} onClick={() => void confirmProofAndSubmitTask()}>
                    {proofSubmitting ? "جارٍ الرفع..." : "تأكيد وإرسال الإثبات"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {azkarModalType && (
            <div style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.65)", display: "flex", alignItems: "center", justifyContent: "center", padding: "16px", zIndex: 1000 }}>
              <div className="card" style={{ maxWidth: "500px", width: "100%" }}>
                <h3 style={{ marginTop: 0 }}>{azkarModalType === "sabah" ? "☀️ أذكار الصباح" : "🌙 أذكار المساء"}</h3>
                <p style={{ lineHeight: 1.8, color: "#1e293b" }}>
                  • آية الكرسي، وسورة الإخلاص، والمعوذتين (3 مرات).<br />
                  • «اللهم بك أصبحنا وبك أمسينا وبك نحيا وبك نموت وإليك النشور» (أو «وبك نموت وإليك المصير» مساءً).<br />
                  • «سيد الاستغفار» و«رضيت بالله رباً وبالإسلام ديناً وبمحمد صلى الله عليه وسلم نبياً» (3 مرات).
                </p>
                <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end", marginTop: "14px" }}>
                  <button type="button" className="secondary" onClick={() => setAzkarModalType(null)}>إغلاق</button>
                  <button type="button" className="primary" onClick={() => completeAzkarFromModal(azkarModalType)}>
                    تأكيد القراءة وتسجيل (+10 نقاط)
                  </button>
                </div>
              </div>
            </div>
          )}

          {confirmState && (
            <div style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.65)", display: "flex", alignItems: "center", justifyContent: "center", padding: "16px", zIndex: 1000 }}>
              <div className="card" style={{ maxWidth: "420px", width: "100%" }}>
                <h3 style={{ marginTop: 0 }}>{confirmState.title}</h3>
                <p style={{ color: "#334155" }}>{confirmState.description}</p>
                <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end", marginTop: "14px" }}>
                  <button type="button" className="secondary" disabled={confirmBusy} onClick={() => setConfirmState(null)}>إلغاء</button>
                  <button type="button" className="logout" disabled={confirmBusy} onClick={() => void executeConfirmedAction()}>
                    {confirmBusy ? "جارٍ التنفيذ..." : confirmState.confirmLabel}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </main>
  );
}

function Brand() {
  return (
    <div style={{ padding: "8px 4px 12px", borderBottom: "1px solid rgba(148, 163, 184, 0.2)", marginBottom: "10px" }}>
      <div style={{ fontWeight: 800, fontSize: "1.02rem" }}>منصة تيم متابعة</div>
      <small style={{ color: "#94a3b8" }}>دكتور عمر جمال</small>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "12px 14px" }}>
      <small style={{ color: "#64748b", display: "block" }}>{label}</small>
      <b style={{ fontSize: "1.25rem", color: "#0f172a" }}>{value}</b>
    </div>
  );
}

function Notice({ children, onDismiss }: { children: ReactNode; onDismiss?: () => void }) {
  return (
    <div style={{ background: "#eff6ff", border: "1px solid #93c5fd", color: "#1e3a8a", padding: "10px 14px", borderRadius: "10px", marginBottom: "14px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
      <span>{children}</span>
      {onDismiss && (
        <button type="button" onClick={onDismiss} style={{ background: "transparent", border: "none", color: "inherit", fontWeight: "bold", cursor: "pointer" }}>
          ✕
        </button>
      )}
    </div>
  );
}
