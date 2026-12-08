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
  // Study day starts at 05:00 AM Cairo time; 00:00 - 04:59 Cairo belongs to previous day.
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

const MAX_SINGLE_SESSION_SECONDS = 120 * 60; // حد أقصى 120 دقيقة للجلسة الواحدة
const MAX_SINGLE_SESSION_MINUTES = 120;

const SECTION_GUIDES: Record<string, {
  title: string;
  whatYouDo: string;
  howToUseRight: string;
  howToReachDoctor: string;
}> = {
  home: {
    title: "الرئيسية ومساحة التشجيع",
    whatYouDo: "هنا بتشوفي ملخص يومك، المهمة اليومية، رسالة الدكتور، وتنبيهات العبادات والخطوة الجاية من غير تشتت.",
    howToUseRight: "ابدئي بمهمتك اليومية، راجعي تذكير الصلاة أو الأذكار لو ظهر، وادخلي مهامي وخطتي تشغلي المؤقت على مهمة محددة.",
    howToReachDoctor: "لو عندك سؤال خاص أو محتاجه توجيه سريع، ادخلي على (كلمي الدكتور) أو (اطلبي جدول من الدكتور)."
  },
  tasks: {
    title: "مهامي وخطتي والمؤقت المرتبط بالمهمة",
    whatYouDo: "هنا بتضيفي مهامك حسب المادة والموعد، وتشغلي المؤقت الخاص بكل مهمة بعينها عشان وقتك يتحسب بدقة.",
    howToUseRight: "سجلي المهمة والمادة الأول، وبعدين شغلي المؤقت من جوه المهمة نفسها. المؤقت بيمنع تشغيل جلستين مع بعض وبيقفل تلقائي بعد 120 دقيقة عشان محدش يسيبه مفتوح بالغلط.",
    howToReachDoctor: "بعد ما تخلصي المهمة، روحي لـ (ابعت إثبات إنجازك) وارفعي صورة اللي ذاكرتيه عشان الدكتور يراجع ويعتمد الساعات."
  },
  submission: {
    title: "ابعت إثبات إنجازك واعتماد الساعات",
    whatYouDo: "هنا بتبعتي إثبات مذاكرتك لكل مهمة خلصتيها عشان الدكتور يعتمد الإنجاز والساعات وتدخل في الترتيب والأوسمة.",
    howToUseRight: "صوّري صفحة حل أو ملخص أو ملاحظات واضحة للي ذاكرتيه فعلاً، وارفعيه على المهمة الصحيحة عشان الاعتماد يمشي بسرعة.",
    howToReachDoctor: "بمجرد إرسال الإثبات بيوصل للدكتور في المراجعة، ولو في توضيح مهم تقدري تبعتي له رسالة في (كلمي الدكتور)."
  },
  subject_progress: {
    title: "لوحة إنجاز المواد الدراسية",
    whatYouDo: "هنا بتتابعي نسبة إنجازك وعدد المهام المنجزة ووقت التركيز في كل مادة لوحدها.",
    howToUseRight: "وزعي مهامك على المواد الأساسية والشرعية والقرآن، وركزي على المواد اللي نسبتها أقل عشان تمشي في المنهج بتوازن.",
    howToReachDoctor: "لو مادة واقعة منك أو محتاجة خطة تعويض، استخدمي (خطة التراكمات) أو اطلبي جدول من الدكتور."
  },
  analytics_dashboard: {
    title: "تقرير الأداء وإحصائيات الإنجاز",
    whatYouDo: "هنا بتشوفي مؤشرات أدائك، نقاطك، وساعاتك المعتمدة، وبتجهزي تقرير إنجاز اليوم وخطة الغد للدكتور.",
    howToUseRight: "اكتبي الكتب وعدد الأسئلة أو الأجزاء بدقة في [إنجاز اليوم] و[خطة الغد]، وبعدين اضغطي إرسال تقرير اليوم للدكتور.",
    howToReachDoctor: "زر (إرسال تقرير اليوم للدكتور) بيبعت التقرير مباشرة لصندوق الدكتور عشان يراجعه ويعتمد ساعاتك وإنجازك."
  },
  backlog_plan: {
    title: "خطة التراكمات",
    whatYouDo: "هنا بتقسمي أي دروس أو محاضرات متراكمة على عدد الأيام المتاحة بشكل واقعي من غير توتر.",
    howToUseRight: "اكتبي المادة وعدد الدروس المتراكمة والأيام المتاحة، وخدي الناتج اليومي وحوليه لمهام صغيرة في مهامي وخطتي.",
    howToReachDoctor: "لو التراكمات كبيرة ومحتاجة ترتيب مع باقي الجدول، ابعتي طلب جدول أسبوعي للدكتور بالتفاصيل."
  },
  ibadah: {
    title: "وردي وعبادتي وورد القرآن",
    whatYouDo: "هنا بتتابعي صلواتك الخمس، أذكار الصباح والمساء، وورد القرآن اليومي وتجمعي نقاط البركة.",
    howToUseRight: "سجلي العبادة أول بأول في وقتها عشان تستفيدي من التذكيرات اليومية وتكملي وردك خطوة بخطوة.",
    howToReachDoctor: "العبادات للمتابعة الشخصية والبركة، ولو عندك استفسار عام أو مشكلة ضغط تقدري توصلي للدكتور من (كلمي الدكتور)."
  },
  live_room: {
    title: "وقت المذاكرة وغرفتها",
    whatYouDo: "هنا بتشوفي مين بيذاكر دلوقتي وسجل جلسات اليوم المعتمدة بعد مراجعة الدكتور.",
    howToUseRight: "تشغيل المذاكرة الأساسي بيكون من جوه المهمة نفسها (وبحد أقصى 120 دقيقة للجلسة)، والترتيب بيعتمد على الساعات المعتمدة.",
    howToReachDoctor: "لو لاحظتي أي خطأ في حساب الوقت أو محتاجة مراجعة جلسة، تواصلي مع الدكتور مباشرة."
  },
  discussions: {
    title: "المناقشات",
    whatYouDo: "هنا بتسألي وتناقشي مسائل أو نقاط دراسية وتتبادلي الأفكار مع زميلاتك والدكتور.",
    howToUseRight: "اكتبي عنوان واضح وسؤالك محدد بدل سؤال عام مبهم عشان الإجابة تكون سريعة ومفيدة للكل.",
    howToReachDoctor: "الأسئلة العامة بتظهر في المنتدى، أما الاستفسارات الخاصة فابعتيها من (كلمي الدكتور)."
  },
  doctor_chat: {
    title: "كلمي الدكتور",
    whatYouDo: "هنا بتبعتي رسالة أو استفسار خاص للدكتور في أي حاجة تخص مذاكرتك أو متابعتك.",
    howToUseRight: "وضحي في العنوان والمحتوى سؤالك أو مشكلتك باختصار ووضوح عشان يوصلك رد دقيق.",
    howToReachDoctor: "إرسال الرسالة هنا بيوصل مباشرة لصندوق رسائل الدكتور والرد بيظهر لك في التنبيهات."
  },
  competitions: {
    title: "المنافسات وأوسمة التكريم",
    whatYouDo: "هنا بتشوفي أبطال اليوم والأسبوع والشهر ولوحة الشرف بناءً على الساعات والإنجازات المعتمدة.",
    howToUseRight: "ركزي على الاستمرارية والالتزام بالوقت الحقيقي من داخل المهام واعتماد ابعت إثبات إنجازك.",
    howToReachDoctor: "الدكتور بيراجع الإنجازات ويعتمد الساعات وبيقدر يثبت وسام تكريم اليوم للأكثر التزاماً."
  }
};

export default function Home() {
  const [session, setSession] = useState<any>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [camp, setCamp] = useState<Camp | null>(null);
  const [membership, setMembership] = useState<Row | null>(null);
  const [tab, setTab] = useState("home");
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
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
  const [proofSignedUrls, setProofSignedUrls] = useState<Record<string, string>>({});
  const [members, setMembers] = useState<Row[]>([]);
  const [leaderboard, setLeaderboard] = useState<Row[]>([]);
  const [liveSessions, setLiveSessions] = useState<Row[]>([]);
  const [announcements, setAnnouncements] = useState<Row[]>([]);
  const [notifications, setNotifications] = useState<Row[]>([]);
  const [studentReports, setStudentReports] = useState<Row[]>([]);
  const [dailyReports, setDailyReports] = useState<Row[]>([]);
  const [supportTickets, setSupportTickets] = useState<Row[]>([]);
  const [auditLogs, setAuditLogs] = useState<Row[]>([]);
  const [pointsHistory, setPointsHistory] = useState<Row[]>([]);
  const [dailyReportNotes, setDailyReportNotes] = useState("");
  const [dailyReportBlockers, setDailyReportBlockers] = useState("");
  const [dailyReportSubjects, setDailyReportSubjects] = useState("");
  const [dailyReportScreenTime, setDailyReportScreenTime] = useState<File | null>(null);
  const [dailyReportBusy, setDailyReportBusy] = useState(false);
  const [supportTitle, setSupportTitle] = useState("");
  const [supportBody, setSupportBody] = useState("");
  const [supportCategory, setSupportCategory] = useState("technical");
  const [supportBusy, setSupportBusy] = useState(false);
  const [supportReplyDrafts, setSupportReplyDrafts] = useState<Record<string, string>>({});
  const [studentSearch, setStudentSearch] = useState("");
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
  const [quoteIndex, setQuoteIndex] = useState(0);

  const [backlogSubject, setBacklogSubject] = useState("");
  const [backlogLessons, setBacklogLessons] = useState("");
  const [backlogDays, setBacklogDays] = useState("");
  const [backlogPlan, setBacklogPlan] = useState<{ subject: string; daily: number; lessons: number; days: number } | null>(null);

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

  // Task schedule tabs & creation schedule bucket ("today" | "tomorrow" | "completed")
  const [taskFilterTab, setTaskFilterTab] = useState<"today" | "tomorrow" | "completed">("today");
  const [myTaskSchedule, setMyTaskSchedule] = useState<"today" | "tomorrow">("today");

  // Structured Today Achievement & Tomorrow Plan Builder + Payload
  const [todayAchievementRows, setTodayAchievementRows] = useState<TodayAchievementRow[]>([
    { id: "ach-row-1", subject: "القرآن الكريم", activityType: "حفظ ومراجعة", sourceBook: "", completedCount: "" }
  ]);
  const [tomorrowPlanRows, setTomorrowPlanRows] = useState<TomorrowPlanRow[]>([
    { id: "plan-row-1", subject: "الفيزياء", sourceBook: "", planDetails: "" }
  ]);
  const [platformSyncNotes, setPlatformSyncNotes] = useState<string>("");
  const [sendingDailyPayload, setSendingDailyPayload] = useState<boolean>(false);
  const [copiedInboxNoteId, setCopiedInboxNoteId] = useState<string | null>(null);

  const [archivedNoteIds, setArchivedNoteIds] = useState<string[]>(() => {
    try {
      const saved = typeof window !== "undefined" ? localStorage.getItem("qemma_doctor_archived_notes") : null;
      return saved ? JSON.parse(saved) : [];
    } catch (_e) {
      return [];
    }
  });
  const [showArchivedNotes, setShowArchivedNotes] = useState<boolean>(false);

  // Challenge 100h / 12 days, badges, titles, daily mission, confession seat & cumulative ibadah points
  const [challenge100StartKey, setChallenge100StartKey] = useState<string>(() => {
    try {
      return (typeof window !== "undefined" && localStorage.getItem("qemma_100h_start_day")) || "2026-12-05";
    } catch (_e) {
      return "2026-12-05";
    }
  });
  const [firstBreakerStudentId, setFirstBreakerStudentId] = useState<string>(() => {
    try {
      return (typeof window !== "undefined" && localStorage.getItem("qemma_100h_first_breaker")) || "";
    } catch (_e) {
      return "";
    }
  });
  const [selectedBadgeTitle, setSelectedBadgeTitle] = useState<string>(() => {
    try {
      return (typeof window !== "undefined" && localStorage.getItem("qemma_selected_badge")) || "بطل الاستمرارية";
    } catch (_e) {
      return "بطل الاستمرارية";
    }
  });
  const [dailyMissionDone, setDailyMissionDone] = useState<boolean>(false);
  const [doctorDailyMessage, setDoctorDailyMessage] = useState<string>(() => {
    try {
      return (typeof window !== "undefined" && localStorage.getItem("qemma_doctor_daily_msg")) || "بطلات القمة، ابدأوا اليوم بتركيز وثبات وربنا يفتح عليكم ويكرمكم بأعلى الدرجات!";
    } catch (_e) {
      return "بطلات القمة، ابدأوا اليوم بتركيز وثبات وربنا يفتح عليكم ويكرمكم بأعلى الدرجات!";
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
      const raw = typeof window !== "undefined" ? localStorage.getItem("qemma_study_confessions") : null;
      return raw ? JSON.parse(raw) : [];
    } catch (_e) {
      return [];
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
      setMessage("تم نسخ رسالة الطالب بالكامل — جاهزة للصق في الـ AI!");
      window.setTimeout(() => setCopiedInboxNoteId(prev => (prev === noteId ? null : prev)), 2500);
    } catch (_e) {
      setMessage("تعذر النسخ التلقائي؛ يرجى تحديد النص ونسخه يدوياً.");
    }
  }

  const quotes = [
    "يا بطل، افتكر إن حلم الطب وأوائل الجمهورية يستاهل كل دقيقة تعب!",
    "مفيش حاجة اسمها متراكمات مستحيلة، قسمها أجزاء صغيرة وابدأ بأول درس.",
    "الوقت اللي بتقضيه على مكتبك دلوقتي هو اللي هيرفع راسك وراس أهلك يوم النتيجة!",
    "القمة استمرار في السعي لحد آخر لحظة."
  ];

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

  // Auto-save draft for Today Achievement + Tomorrow Plan per study day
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
      const values = {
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
      };
      const { data: existing } = await supabase.from("ibadah_logs").select("id")
        .eq("student_id", session.user.id).eq("study_day", targetDayKey)
        .order("updated_at", { ascending: false }).limit(1).maybeSingle();
      if (existing?.id) await supabase.from("ibadah_logs").update(values).eq("id", existing.id);
      else await supabase.from("ibadah_logs").insert(values);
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
          .order("updated_at", { ascending: false })
          .limit(1)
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
    try {
      localStorage.setItem(`qemma_ibadah_${currentStudyDayKey}`, JSON.stringify(updated));
    } catch (_e) {}
    void syncIbadahToSupabase(updated, currentStudyDayKey);
  };

  const resetTodayIbadah = async () => {
    const emptyIbadah = {
      fajr: false, dhuhr: false, asr: false, maghrib: false, isha: false, azkarSabah: false, azkarMasaa: false, quran: false
    };
    setIbadah(emptyIbadah);
    try {
      localStorage.setItem(`qemma_ibadah_${currentStudyDayKey}`, JSON.stringify(emptyIbadah));
    } catch (_e) {}
    await syncIbadahToSupabase(emptyIbadah, currentStudyDayKey);
    setMessage("تم تحديث وردي وعبادتي لبدء يوم جديد مع الحفاظ على رصيد نقاطك التراكمي!");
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
      try {
        localStorage.setItem(`qemma_ibadah_${currentStudyDayKey}`, JSON.stringify(updated));
      } catch (_e) {}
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
        const runSec = Math.max(0, Math.floor((Date.now() - parsed.startedAt) / 1000));
        const totalSec = (Number(parsed.baseSeconds) || 0) + runSec;
        setTaskSeconds(totalSec);
      }
    } catch (_e) {}
  }, []);

  const [timerActionBusy, setTimerActionBusy] = useState(false);
  const [tourModalOpen, setTourModalOpen] = useState(false);
  const [tourStepIdx, setTourStepIdx] = useState(0);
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
      task_id: targetTaskId,
      subject: activeTask?.subject || "مهمة شخصية",
      focus_minutes: thisSessionMins,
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
        void finalizeExistingTimer(activeTimerTaskId, Number(currentTaskObj?.time_spent) || 0, activeLiveSessionId).then(() => {
          setMessage("تم إغلاق الجلسة تلقائياً بعد 120 دقيقة وحفظ وقتك الفعلي بدقة — يلا خدي نفس وابدأي مهمة جديدة أو ابعتي ابعت إثبات إنجازك للدكتور!");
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
          if (pr?.id) nameMap[pr.id] = pr.full_name || "طالب";
        });

        const bonusTotals: Record<string, number> = {};
        let bonusRows: any[] = [];
        let bonusFetchOk = false;
        try {
          const bonusRes = await supabase
            .from("bonus_points")
            .select("*")
            .eq("camp_id", selectedCamp.id);
          if (!bonusRes.error && Array.isArray(bonusRes.data)) {
            bonusFetchOk = true;
            bonusRows = bonusRes.data;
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
          const combinedPts = rpcPts + extraBonus;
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
        const [dailyRepRes, supportRes, confRes, auditRes, pointsRes] = await Promise.all([
          p.data?.role === "doctor"
            ? supabase.from("student_daily_reports").select("*, student:profiles!student_daily_reports_student_id_fkey(full_name)").eq("camp_id", selectedCamp.id).order("submitted_at", { ascending: false })
            : supabase.from("student_daily_reports").select("*").eq("camp_id", selectedCamp.id).eq("student_id", userId).order("submitted_at", { ascending: false }),
          p.data?.role === "doctor"
            ? supabase.from("support_tickets").select("*, student:profiles!support_tickets_student_id_fkey(full_name)").order("created_at", { ascending: false })
            : supabase.from("support_tickets").select("*").eq("student_id", userId).order("created_at", { ascending: false }),
          supabase.from("study_confessions").select("*").eq("camp_id", selectedCamp.id).order("created_at", { ascending: false }).limit(50),
          p.data?.role === "doctor" ? supabase.from("platform_audit_logs").select("*").order("created_at", { ascending: false }).limit(100) : Promise.resolve({ data: [] } as any),
          p.data?.role === "doctor"
            ? supabase.from("points_ledger").select("*").eq("camp_id", selectedCamp.id).order("created_at", { ascending: false }).limit(300)
            : supabase.from("points_ledger").select("*").eq("camp_id", selectedCamp.id).eq("student_id", userId).order("created_at", { ascending: false }).limit(100)
        ]);
        setDailyReports(dailyRepRes.data || []);
        setSupportTickets(supportRes.data || []);
        setAuditLogs(auditRes.data || []);
        setPointsHistory([
          ...(pointsRes.data || []),
          ...bonusRows.filter((b: any) => p.data?.role === "doctor" || b.student_id === userId).map((b: any) => ({ ...b, source_type: "legacy_bonus" }))
        ].sort((a: any, b: any) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()));
        if (Array.isArray(confRes.data)) setConfessionsList(confRes.data.map((c: any) => ({ id: c.id, author: c.display_name, text: c.body, dayKey: c.study_day || String(c.created_at || "").slice(0,10) })));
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
    if (!supabase || submissions.length === 0) return;
    let cancelled = false;
    const loadProofLinks = async () => {
      const next: Record<string, string> = {};
      for (const item of submissions) {
        const raw = String(item.proof_image_url || item.task?.proof_image_url || "");
        if (!raw) continue;
        const marker = "/storage/v1/object/public/task-proofs/";
        const signedMarker = "/storage/v1/object/sign/task-proofs/";
        let objectPath = raw;
        if (raw.includes(marker)) objectPath = raw.split(marker)[1].split("?")[0];
        else if (raw.includes(signedMarker)) objectPath = raw.split(signedMarker)[1].split("?")[0];
        try { objectPath = decodeURIComponent(objectPath); } catch (_e) {}
        const { data } = await supabase!.storage.from("task-proofs").createSignedUrl(objectPath, 300);
        if (data?.signedUrl) next[item.id] = data.signedUrl;
      }
      if (!cancelled) setProofSignedUrls(next);
    };
    void loadProofLinks();
    return () => { cancelled = true; };
  }, [submissions]);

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
            ended_at: null,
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
            task_id: activeTimerTaskId,
            subject: activeTask?.subject || "مهمة شخصية",
            focus_minutes: totalMins,
            status: "active",
            started_at: nowIso,
            ended_at: null,
            study_day: getStudyDayKey(new Date()),
            last_ping_at: nowIso,
            session_note: `جاري المذاكرة الآن: ${activeTask?.title || "مهمة"}`
          })
          .select("id")
          .maybeSingle();
        if (created?.id) setActiveLiveSessionId(created.id);
      }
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
      setMessage("جميع التنبيهات مقروءة بالفعل.");
      return;
    }
    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", session.user.id)
      .eq("is_read", false);

    if (error) {
      setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
      setMessage("تم تمييز التنبيهات كمقروءة في الجلسة الحالية.");
      return;
    }
    setMessage("تم تحديد جميع التنبيهات كمقروءة.");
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
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token || ""}` },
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

  // Helpers for Today Achievement & Tomorrow Plan rows + Payload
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

  function isTaskCompletedForStudent(t: Row, studentId: string): boolean {
    const sub = submissions.find(s => s.task_id === t.id && s.student_id === studentId);
    return (Boolean(t.completed) && t.student_id === studentId) || sub?.status === "approved" || sub?.status === "submitted";
  }

  function isTaskCompletedRow(t: Row): boolean {
    const targetStudentId = t.student_id || session?.user?.id;
    if (!targetStudentId) return Boolean(t.completed);
    return isTaskCompletedForStudent(t, targetStudentId);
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
    if (sessionRow?.approval_status === "approved") {
      const approved = Number(sessionRow?.approved_minutes);
      return Math.min(MAX_SINGLE_SESSION_MINUTES, Math.max(0, Number.isFinite(approved) ? approved : rawMins));
    }
    if (sessionRow?.approval_status === "rejected" || sessionRow?.approval_status === "pending") return 0;
    if (sid && approvedSessionMinsMap[sid] !== undefined) {
      return Math.min(MAX_SINGLE_SESSION_MINUTES, Math.max(0, Number(approvedSessionMinsMap[sid]) || 0));
    }
    return 0;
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
    if (taskRow?.hours_approved === true) {
      const approved = Number(taskRow?.approved_minutes);
      return Math.min(MAX_SINGLE_SESSION_MINUTES, Math.max(0, Math.floor(Number.isFinite(approved) ? approved : Number(taskRow?.time_spent) || 0)));
    }
    if (taskRow?.hours_approved === false) return 0;
    if (approvedTaskHoursMap[tid] !== undefined && taskRow?.hours_approved === undefined) {
      return Math.min(MAX_SINGLE_SESSION_MINUTES, Math.max(0, Math.floor(Number(approvedTaskHoursMap[tid].minutes) || 0)));
    }
    return 0;
  }

  async function handleDoctorApproveTaskHours(taskRow: Row, customMins?: number, customNote?: string) {
    if (!taskRow?.id || !supabase || !isDoctor) return;
    if (!taskRow.student_id) {
      setMessage("المهمة دي عامة لكل الطلاب؛ اعتمدي وقت كل طالب من جلساته في مراجعة الجلسات.");
      return;
    }
    const recordedMins = getTaskRecordedMinutes(taskRow);
    const chosenMins = typeof customMins === "number" && Number.isFinite(customMins)
      ? Math.min(MAX_SINGLE_SESSION_MINUTES, Math.max(0, Math.floor(customMins)))
      : recordedMins;
    const noteTrimmed = (customNote ?? taskApprovalDraftNote[taskRow.id] ?? "").trim();
    setApprovingTaskId(taskRow.id);
    try {
      const { error: approvalError } = await supabase.rpc("doctor_approve_task_hours", {
        p_task_id: taskRow.id,
        p_minutes_override: chosenMins
      });
      if (approvalError) {
        setMessage("ما قدرناش نعتمد الساعات في قاعدة البيانات: " + approvalError.message);
        return;
      }
      if (noteTrimmed) {
        const { error: noteError } = await supabase.from("tasks").update({ doctor_hours_note: noteTrimmed }).eq("id", taskRow.id);
        if (noteError) { setMessage("الساعات اتعمدت، لكن الملاحظة ما اتحفظتش: " + noteError.message); return; }
      }
      const nextMap = {
        ...approvedTaskHoursMap,
        [taskRow.id]: { minutes: chosenMins, note: noteTrimmed || undefined, approvedAt: new Date().toISOString() }
      };
      setApprovedTaskHoursMap(nextMap);
      try { localStorage.setItem("qemma_doctor_approved_task_hours", JSON.stringify(nextMap)); } catch (_e) {}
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
      const stName = members.find(m => m.student_id === taskRow.student_id)?.student?.full_name || "الطالب";
      setMessage(`تم اعتماد ${formatDurationHoursMins(chosenMins)} لمهمة "${taskRow.title}" الخاصة بـ ${stName}.`);
      await refresh();
    } catch (err: any) {
      setMessage("حصلت مشكلة أثناء اعتماد الساعات: " + (err?.message || "حاولي تاني."));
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
      if (supabase && isDoctor) {
        const { error: sessionApprovalError } = await supabase.rpc("doctor_approve_study_session", {
          p_session_id: sessionRow.id,
          p_minutes_override: finalApprovedMins
        });
        if (sessionApprovalError) {
          setMessage("ما قدرناش نعتمد الجلسة في قاعدة البيانات: " + sessionApprovalError.message);
          return;
        }
      }
      const nextMap = { ...approvedSessionMinsMap, [sessionRow.id]: finalApprovedMins };
      setApprovedSessionMinsMap(nextMap);
      try { localStorage.setItem("qemma_doctor_approved_session_mins", JSON.stringify(nextMap)); } catch (_e) {}
      setMessage(`تم اعتماد ${formatDurationHoursMins(finalApprovedMins)} للطالبة ${sessionRow.student?.full_name || "الطالبة"} واحتسابها في الترتيب.`);
      await refresh();
    } finally {
      setApprovingSessionId(null);
    }
  }

  const resolveStudentDisplayName = (uid: string, fallbackName?: string) => {
    if (fallbackName && fallbackName.trim() && fallbackName.trim() !== "طالب") {
      return fallbackName.trim();
    }
    const fromMembers = members.find(m => m.student_id === uid)?.student?.full_name;
    if (fromMembers && fromMembers.trim()) return fromMembers.trim();
    const lbRow = leaderboard.find((l: any) => l.student_id === uid);
    const fromLb = lbRow?.full_name || lbRow?.student_name;
    if (fromLb && fromLb.trim() && fromLb.trim() !== "طالب") return fromLb.trim();
    if (uid === session?.user?.id && profile?.full_name) return profile.full_name;
    return "طالب";
  };

  function getApprovedTimeTotals(startDay: string, endDay: string): Record<string, { totalMins: number }> {
    const byStudent: Record<string, Record<string, number>> = {};
    const seenSessions = new Set<string>();
    liveSessions.forEach(row => {
      if (!row?.student_id || !row.id || seenSessions.has(row.id)) return;
      seenSessions.add(row.id);
      const refTime = row.started_at || row.ended_at || row.created_at;
      const day = row.study_day || (refTime ? getStudyDayKey(refTime) : "");
      if (!day || day < startDay || day > endDay) return;
      const minutes = getSessionApprovedMinutes(row);
      if (minutes <= 0) return;
      const key = row.task_id ? `task:${row.task_id}` : `session:${row.id}`;
      byStudent[row.student_id] ||= {};
      byStudent[row.student_id][key] = (byStudent[row.student_id][key] || 0) + Math.min(MAX_SINGLE_SESSION_MINUTES, Math.floor(minutes));
    });
    tasks.forEach(task => {
      if (!task?.student_id || !task.hours_approved || !task.id) return;
      const hasLinkedSessions = liveSessions.some(row => row.task_id === task.id && row.ended_at);
      if (hasLinkedSessions) return;
      const ref = task.created_at;
      const day = (task.due_date || task.scheduled_day || (ref ? getStudyDayKey(ref) : "")).toString().slice(0,10);
      if (!day || day < startDay || day > endDay) return;
      const minutes = getTaskApprovedMinutes(task);
      if (minutes <= 0) return;
      const key = `task:${task.id}`;
      byStudent[task.student_id] ||= {};
      byStudent[task.student_id][key] = Math.max(byStudent[task.student_id][key] || 0, minutes);
    });
    return Object.fromEntries(Object.entries(byStudent).map(([uid, values]) => [uid, { totalMins: Object.values(values).reduce((sum, value) => sum + value, 0) }]));
  }

  const todayStats = useMemo(() => {
    const totals = getApprovedTimeTotals(currentStudyDayKey, currentStudyDayKey);
    return Object.entries(totals).map(([uid, info]) => [uid, {
      name: members.find(m => m.student_id === uid)?.student?.full_name || leaderboard.find(r => r.student_id === uid)?.full_name || (uid === session?.user?.id ? profile?.full_name : "") || "طالب",
      totalMins: info.totalMins
    }] as [string, { name: string; totalMins: number }]).sort((a,b) => b[1].totalMins-a[1].totalMins);
  }, [liveSessions, tasks, currentStudyDayKey, approvedSessionMinsMap, approvedTaskHoursMap, members, leaderboard, profile, session?.user?.id]);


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
        `أرسلت ${studentDisplayName} تقرير اليوم وخطة الغد (${currentStudyDayKey}).`
      );
      setMessage("تم إرسال تقرير اليوم وخطة الغد للدكتور بنجاح! سيظهر عند الدكتور مع زر النسخ للـ AI.");
      await refresh();
    } finally {
      setSendingDailyPayload(false);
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
      const requesterName = profile?.full_name || "طالبة";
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
    const targetName = targetMember?.student?.full_name || "طالب";
    const minsToday = liveSessions
      .filter(s => s.student_id === docTargetStudentId && s.started_at && getStudyDayKey(s.started_at) === currentStudyDayKey)
      .reduce((acc, s) => acc + (Number(s.focus_minutes) || 0), 0);

    try {
      const res = await fetch("/api/doctor-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token || ""}` },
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
        title: docAiAction === "weekly_schedule" ? "تم اعتماد جدولك الأسبوعي الجديد!" : "وصلتك تقرير يومي جديد من الدكتور!",
        body: "راجع قسم تقاريري للاطلاع على: " + titleToSave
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
      setMessage("من فضلك اختاري الطالبة أولاً.");
      return;
    }
    setAchSending(true);
    try {
      const parsedPts = achPointsInput.trim() !== "" ? Number(achPointsInput) : undefined;
      const report = buildAutomaticStudentAchievementReport(achStudentId, parsedPts, achDoctorNote);

      if (typeof parsedPts === "number" && Number.isFinite(parsedPts) && parsedPts !== 0 && camp?.id && session?.user?.id) {
        const { error: pointsError } = await supabase.rpc("doctor_adjust_student_points", {
          p_camp_id: camp.id,
          p_student_id: achStudentId,
          p_points: Math.trunc(parsedPts),
          p_reason: `نقاط تقرير إنجاز ${report.studentName} (${currentStudyDayKey})`
        });
        if (pointsError) { setMessage("تعذر تسجيل النقاط: " + pointsError.message); return; }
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
        body: `راجعي قسم (تقاريري) للاطلاع على تقرير إنجازك اليوم (${report.pointsVal} نقطة).`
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
    const senderName = profile?.full_name || "طالبة";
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

  function printAchievementCertificate(achievementTitle: string) {
    const escapeHtml = (value: string) => value.replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[ch] || ch));
    const certificateWindow = window.open("", "_blank", "width=900,height=700");
    if (!certificateWindow) { setMessage("اسمحي بفتح نافذة الشهادة من المتصفح وجربي تاني."); return; }
    const studentName = escapeHtml(profile?.full_name || "الطالب");
    const achievement = escapeHtml(achievementTitle);
    const dateLabel = new Date().toLocaleDateString("ar-EG", { timeZone: "Africa/Cairo", year: "numeric", month: "long", day: "numeric" });
    certificateWindow.document.open();
    certificateWindow.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>شهادة إنجاز - منصة دكتور عمر جمال</title><style>body{margin:0;background:#f4f1e8;font-family:Tahoma,Arial,sans-serif;color:#14213d;display:grid;place-items:center;min-height:100vh}.sheet{width:82%;max-width:900px;min-height:540px;background:#fffdf7;border:12px double #c69b45;outline:2px solid #14213d;outline-offset:-24px;padding:55px 45px;text-align:center;box-sizing:border-box}.brand{font-size:20px;color:#52617b}.title{font-size:42px;margin:28px 0;color:#14213d}.name{font-size:34px;color:#9b742d;margin:24px 0}.achievement{font-size:24px;line-height:1.8;margin:22px auto;max-width:680px}.date{margin-top:38px;color:#64748b}.sign{margin-top:48px;font-weight:bold}@media print{body{background:white}.sheet{width:100%;max-width:none;min-height:90vh}}</style></head><body><main class="sheet"><div class="brand">منصة دكتور عمر جمال</div><h1 class="title">شهادة تقدير وإنجاز</h1><div>تُمنح هذه الشهادة إلى</div><div class="name">${studentName}</div><div class="achievement">تقديرًا لإنجاز: <b>${achievement}</b><br>مع تمنياتنا بدوام التوفيق والنجاح</div><div class="date">${dateLabel}</div><div class="sign">دكتور عمر جمال · فريق المتابعة</div></main><script>window.onload=()=>setTimeout(()=>window.print(),350)</script></body></html>`);
    certificateWindow.document.close();
    certificateWindow.focus();
  }

  async function submitDailyReport(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !session || !camp || dailyReportBusy) return;
    setDailyReportBusy(true);
    try {
      const myTasks = tasks.filter(t => {
        if (!(t.student_id === session.user.id || !t.student_id)) return false;
        const taskDay = (t.due_date || t.scheduled_day || (t.created_at ? getStudyDayKey(t.created_at) : "")).toString().slice(0, 10);
        return !taskDay || taskDay === currentStudyDayKey;
      });
      const done = myTasks.filter(t => isTaskCompletedRow(t));
      const pending = myTasks.filter(t => !isTaskCompletedRow(t));
      let screenTimePath: string | null = null;
      if (dailyReportScreenTime) {
        if (!dailyReportScreenTime.type.startsWith("image/") || dailyReportScreenTime.size > 5 * 1024 * 1024) {
          setMessage("صورة وقت الشاشة لازم تكون صورة وأقل من 5 ميجا.");
          return;
        }
        const ext = (dailyReportScreenTime.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        screenTimePath = `${session.user.id}/${currentStudyDayKey}-${Date.now()}.${ext}`;
        const { error: uploadError } = await supabase.storage.from("student-report-files").upload(screenTimePath, dailyReportScreenTime, { upsert: false });
        if (uploadError) throw uploadError;
      }
      const { error } = await supabase.from("student_daily_reports").upsert({
        camp_id: camp.id,
        student_id: session.user.id,
        study_day: currentStudyDayKey,
        tasks_done: done.map(t => ({ id: t.id, title: t.title, subject: t.subject || "عام", status: "done" })),
        tasks_pending: pending.map(t => ({ id: t.id, title: t.title, subject: t.subject || "عام", status: "pending" })),
        focus_minutes: currentStudentFocusMinsToday,
        subjects_summary: dailyReportSubjects.trim() || [...new Set(done.map(t => t.subject).filter(Boolean))].join("، "),
        student_notes: dailyReportNotes.trim() || null,
        blockers: dailyReportBlockers.trim() || null,
        screen_time_path: screenTimePath,
        status: "submitted",
        submitted_at: new Date().toISOString()
      }, { onConflict: "camp_id,student_id,study_day" });
      if (error) throw error;
      await notifyDoctorAccount(
        "daily_report_submitted",
        `تقرير يوم جديد من ${profile?.full_name || "طالب"}`,
        `تم تسليم تقرير يوم ${currentStudyDayKey} ويحتاج مراجعة.`
      );
      setMessage("تقرير يومك اتبعت للدكتور بنجاح. هتلاقي حالته هنا بعد المراجعة.");
      setDailyReportScreenTime(null);
      await refresh();
    } catch (err: any) {
      setMessage("ما قدرناش نبعت التقرير: " + (err?.message || "حصل خطأ غير متوقع."));
    } finally {
      setDailyReportBusy(false);
    }
  }

  async function reviewDailyReport(reportId: string, status: "reviewed" | "needs_followup") {
    if (!supabase || !isDoctor || !session) return;
    const feedback = (supportReplyDrafts[`report:${reportId}`] || "").trim();
    const { error } = await supabase.from("student_daily_reports").update({
      status,
      doctor_feedback: feedback || null,
      reviewed_by: session.user.id,
      reviewed_at: new Date().toISOString()
    }).eq("id", reportId);
    if (error) { setMessage("تعذر تحديث التقرير: " + error.message); return; }
    setMessage(status === "reviewed" ? "تم اعتماد مراجعة التقرير." : "تم طلب متابعة إضافية من الطالب.");
    await refresh();
  }

  async function submitSupportTicket(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !session || !supportTitle.trim() || !supportBody.trim() || supportBusy) return;
    setSupportBusy(true);
    try {
      const { error } = await supabase.from("support_tickets").insert({
        camp_id: camp?.id || null,
        student_id: session.user.id,
        title: supportTitle.trim(),
        body: supportBody.trim(),
        category: supportCategory
      });
      if (error) throw error;
      await notifyDoctorAccount("support_ticket", `بلاغ دعم جديد من ${profile?.full_name || "طالب"}`, supportTitle.trim());
      setSupportTitle(""); setSupportBody("");
      setMessage("وصل بلاغك للدعم، وهيظهر هنا أول ما يتم الرد عليه.");
      await refresh();
    } catch (err: any) {
      setMessage("تعذر إرسال البلاغ: " + (err?.message || "حصل خطأ."));
    } finally { setSupportBusy(false); }
  }

  async function replySupportTicket(ticketId: string) {
    if (!supabase || !isDoctor || !session) return;
    const reply = (supportReplyDrafts[ticketId] || "").trim();
    if (!reply) { setMessage("اكتبي الرد الأول."); return; }
    const { error } = await supabase.from("support_tickets").update({ doctor_reply: reply, status: "answered", assigned_to: session.user.id }).eq("id", ticketId);
    if (error) { setMessage("تعذر إرسال الرد: " + error.message); return; }
    setSupportReplyDrafts(prev => ({ ...prev, [ticketId]: "" }));
    setMessage("تم إرسال الرد لصاحب البلاغ.");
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
    setMessage("تم نشر موضوعك في المناقشات.");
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
      if (!reasonVal) {
        setMessage("اكتبي سبب إضافة أو خصم النقاط عشان يفضل كل تعديل موثق.");
        return;
      }
      const { error } = await supabase.rpc("doctor_adjust_student_points", {
        p_camp_id: camp.id,
        p_student_id: studentId,
        p_points: Math.trunc(ptsVal),
        p_reason: reasonVal
      });
      if (error) {
        setMessage("تعذر تسجيل النقاط: " + error.message + " — تأكدي إن ملف ترقية قاعدة البيانات اتنفّذ.");
        return;
      }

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
          title: ptsVal > 0 ? `🎉 الدكتور أضاف ${ptsVal} نقطة لرصيدك!` : `تم خصم ${Math.abs(ptsVal)} نقطة من رصيدك`,
          body: `سبب التعديل: ${reasonVal}`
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
            session_note: `${cleanNote} (مغلقة تلقائياً عند بدء جلسة جديدة · ${formatDurationHoursMins(finalMins)})`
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
        const { data: insertedSession, error: insertSessionError } = await supabase
          .from("study_sessions")
          .insert({
            camp_id: camp.id,
            student_id: session.user.id,
            task_id: taskId,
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
        if (insertSessionError || !insertedSession?.id) {
          setMessage("ما قدرناش نفتح جلسة المذاكرة على السيرفر: " + (insertSessionError?.message || "حاولي تاني."));
          return;
        }
        createdSessionId = insertedSession.id;
      }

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
    } catch (err: any) {
      setMessage("تعذر تنفيذ خطوة المؤقت: " + (err?.message || "حصل خطأ غير متوقع."));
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
      setMessage("ابعت إثبات إنجازك إجباري: لازم ترفعي صورة للي ذاكرتيه قبل الإرسال للدكتور.");
      return;
    }

    if (!proofFile.type.startsWith("image/") || proofFile.size > 10 * 1024 * 1024) {
      setMessage("صورة الإثبات لازم تكون صورة واضحة وحجمها أقل من 10 ميجا.");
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

      const proofUrl = filePath;
      const nowIso = new Date().toISOString();

      const { error: subError } = await supabase
        .from("task_submissions")
        .upsert({
          task_id: proofTask.id,
          student_id: session.user.id,
          status: "submitted",
          student_note: "تم إرفاق صورة ابعت إثبات إنجازك",
          proof_image_url: proofUrl,
          proof_submitted_at: nowIso
        });

      if (subError) {
        setMessage("تعذر حفظ ابعت إثبات إنجازك: " + subError.message);
        return;
      }

      setMessage("تم رفع صورة ابعت إثبات إنجازك وإرسال المهمة للدكتور بنجاح!");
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
  const mobilePrimaryNav = isDoctor
    ? [{ id: "home", label: "الرئيسية" }, { id: "students", label: "الطلاب" }, { id: "daily_reports", label: "التقارير" }, { id: "smart_analytics", label: "الإحصائيات" }]
    : [{ id: "home", label: "الرئيسية" }, { id: "tasks", label: "مهامي" }, { id: "live_room", label: "المذاكرة" }, { id: "competitions", label: "التحديات" }];
  const mobileMoreNav = isDoctor
    ? [{id:"doctor_ai",label:"مساعد الدكتور"},{id:"doctor_inbox",label:"رسائل الطلاب"},{id:"followup",label:"حالات محتاجة متابعة"},{id:"requests",label:"طلبات الانضمام"},{id:"reviews",label:"مراجعة الإثباتات"},{id:"discussions",label:"المناقشات"},{id:"competitions",label:"المنافسات"},{id:"challenge_100",label:"تحدي 100 ساعة"},{id:"announcements",label:"الإعلانات"},{id:"support",label:"الدعم الفني"},{id:"audit",label:"سجل العمليات"}]
    : [{id:"student_ai",label:"مساعد المذاكرة"},{id:"weekly_req",label:"طلب جدول أسبوعي"},{id:"subject_progress",label:"موادي ومستوايا"},{id:"submission",label:"ابعت إثبات إنجازك"},{id:"analytics_dashboard",label:"تقرير الأداء"},{id:"daily_report",label:"تقرير نهاية اليوم"},{id:"backlog_plan",label:"خطة التراكمات"},{id:"ibadah",label:"وردي وعبادتي"},{id:"discussions",label:"المناقشات"},{id:"reports",label:"تقاريري"},{id:"doctor_chat",label:"كلمي الدكتور"},{id:"notifications",label:"التنبيهات"},{id:"support",label:"الدعم الفني"},{id:"profile",label:"حسابي"}];
  const activeMember = isDoctor || membership?.status === "active";
  const pending = membership?.status === "pending";
  const mySub = (id: string) => submissions.find(s => s.task_id === id);

  function buildAutomaticStudentAchievementReport(studentId: string, customPoints?: number, customNote?: string) {
    const memberRow = members.find(m => m.student_id === studentId);
    const lbRow = leaderboard.find((l: any) => l.student_id === studentId);
    const studentName = memberRow?.student?.full_name || lbRow?.student_name || "الطالب";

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
      completionSummary = `لم يتم تسجيل مهام بعد اليوم، لكن سجلتِ وقت تركيز قدره ${focusText}.`;
    } else if (doneCount === totalCount) {
      completionSummary = `ما شاء الله! خلصتِ المهام بتاعتك كلها (${doneCount} من أصل ${totalCount}).`;
    } else {
      completionSummary = `أنجزتِ ${doneCount} ${doneCount === 1 ? "مهمة" : "مهام"} من أصل ${totalCount} ${totalCount === 1 ? "مهمة" : "مهام"}.`;
    }

    const autoEncouragement =
      totalCount > 0 && doneCount === totalCount
        ? `فخور جداً بالتزامك وإنهاء مهامك بالكامل اليوم يا ${studentName}، استمري بنفس الروح العالية نحو القمة!`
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
        name: profile?.full_name || "أنت",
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
        name: s.student?.full_name || "طالب",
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
      const studentName = m.student?.full_name || "طالب";
      const approvedCount = submissions.filter(s => s.student_id === studentId && s.status === "approved").length;
      const lbRow = leaderboard.find((r: any) => r.student_id === studentId);
      const lbPts = Number(lbRow?.total_points) || 0;
      const bonusPts = bonusPointsByStudent[studentId] || 0;
      const studentPoints = lbPts > 0 ? lbPts : bonusPts;
      const activeSession = liveSessions.find(s => s.student_id === studentId);

      let statusBadge = "ممتاز ومنتظم";
      if (approvedCount < 2) statusBadge = "يحتاج للمتابعة والتشجيع";
      if (studentPoints > 100) statusBadge = "متفوق ونشط جداً";

      return { membershipId, membershipStatus, studentId, studentName, approvedCount, studentPoints, activeSession, statusBadge };
    }).sort((a, b) => b.studentPoints - a.studentPoints);
  }, [members, submissions, leaderboard, liveSessions, bonusPointsByStudent]);

  const subjectProgress = useMemo(() => {
    const myTasks = tasks.filter(t => t.student_id === session?.user?.id || !t.student_id);
    const map: Record<string, { total: number; completed: number; totalMins: number }> = {};

    availableSubjects.forEach(sub => {
      map[sub] = { total: 0, completed: 0, totalMins: 0 };
    });

    myTasks.forEach(t => {
      const sub = t.subject || "القرآن الكريم";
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
    const totals = getApprovedTimeTotals(minWeekStudyDay, currentStudyDayKey);
    return Object.entries(totals).map(([uid, info]) => [uid, {
      name: resolveStudentDisplayName(uid), totalMins: info.totalMins
    }] as [string, { name: string; totalMins: number }]).sort((a,b) => b[1].totalMins-a[1].totalMins);
  }, [liveSessions, tasks, currentStudyDayKey, members, leaderboard, session?.user?.id, profile?.full_name, approvedSessionMinsMap, approvedTaskHoursMap]);

  const monthlyHonorStats = useMemo(() => {
    const currentStudyMonth = currentStudyDayKey.slice(0, 7);
    const totals = getApprovedTimeTotals(`${currentStudyMonth}-01`, currentStudyDayKey);
    return Object.entries(totals).map(([uid, info]) => [uid, {
      name: resolveStudentDisplayName(uid), totalMins: info.totalMins
    }] as [string, { name: string; totalMins: number }]).sort((a,b) => b[1].totalMins-a[1].totalMins);
  }, [liveSessions, tasks, currentStudyDayKey, members, leaderboard, session?.user?.id, profile?.full_name, approvedSessionMinsMap, approvedTaskHoursMap]);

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
    const challengeTotals = getApprovedTimeTotals(challenge100StartKey, currentStudyDayKey);
    members.filter(m => m.status === "active").forEach(m => {
      minutesByStudent[m.student_id] = {
        name: m.student?.full_name || resolveStudentDisplayName(m.student_id),
        totalMins: challengeTotals[m.student_id]?.totalMins || 0
      };
    });
    leaderboard.forEach(row => {
      if (row.student_id && !minutesByStudent[row.student_id]) {
        minutesByStudent[row.student_id] = { name: row.full_name || resolveStudentDisplayName(row.student_id), totalMins: challengeTotals[row.student_id]?.totalMins || 0 };
      }
    });
    Object.entries(challengeTotals).forEach(([uid, info]) => {
      if (!minutesByStudent[uid]) minutesByStudent[uid] = { name: resolveStudentDisplayName(uid), totalMins: info.totalMins };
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
    setMessage("تم بدء دورة جديدة لتحدي الـ 100 ساعة خلال 12 يوماً اعتباراً من اليوم ومزامنتها مع قاعدة البيانات.");
  };

  const handleAddConfession = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !session || !camp || (!confessionInput.trim() && !confessionBlocked.trim())) return;
    const composedParts = [
      confessionInput.trim() ? `✅ ما أنجزته اليوم: ${confessionInput.trim()}` : "",
      confessionBlocked.trim() ? `⚠️ ما عطّلني اليوم: ${confessionBlocked.trim()}` : "",
      confessionHelpSubject ? `📚 مادة تحتاج مساعدة: ${confessionHelpSubject}` : "",
      confessionTomorrowGoal.trim() ? `🎯 هدف الغد: ${confessionTomorrowGoal.trim()}` : ""
    ].filter(Boolean);

    const body = composedParts.join("\n");
    const displayName = confessionAnon ? "طالب في كرسي الاعتراف" : (profile?.full_name || "طالب");
    const { data: savedConfession, error: confessionError } = await supabase.from("study_confessions").insert({
      camp_id: camp.id,
      student_id: session.user.id,
      display_name: displayName,
      body,
      is_anonymous: confessionAnon,
      is_public: true,
      study_day: currentStudyDayKey
    }).select("id,display_name,body,study_day").single();
    if (confessionError) { setMessage("تعذر حفظ الاعتراف الدراسي: " + confessionError.message); return; }
    const item = { id: savedConfession.id, author: savedConfession.display_name, text: savedConfession.body, dayKey: savedConfession.study_day };
    const next = [item, ...confessionsList].slice(0, 50);
    setConfessionsList(next);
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
      try {
        localStorage.setItem(
          "qemma_pinned_day_honoree",
          JSON.stringify({ dayKey: currentStudyDayKey, studentId })
        );
      } catch (_e) {}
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
                ["smart_analytics", "إحصائيات الطلاب 📊"],
                ["students", "كل الطلاب وملفاتهم"],
                ["followup", "مين محتاج متابعة؟ 🚨"],
                ["daily_reports", "تقارير نهاية اليوم 📋"],
                ["support", "الدعم الفني والبلاغات"],
                ["audit", "سجل العمليات والتعديلات"],
                ["challenge_100", "تحدي 100 ساعة (12 يوم) ⚡"],
                ["badges_hall", "الشارات والألقاب والاعتراف 🏅"],
                ["doctor_inbox", "رسائل الطلاب"],
                ["requests", "طلبات الانضمام"],
                ["reviews", "مراجعة الإثباتات والإنجازات"],
                ["live_room", "غرفة المذاكرة"],
                ["discussions", "المناقشات"],
                ["competitions", "أبطال التيم ولوحة الشرف"],
                ["announcements", "الإعلانات"]
              ] : [
                ["home", "الرئيسية"],
                ["student_ai", "مساعد المذاكرة الذكي"],
                ["weekly_req", "اطلبي جدول من الدكتور"],
                ["tasks", "مهامي وخطتي"],
                ["subject_progress", "موادي ومستوايا 📚"],
                ["submission", "ابعت إثبات إنجازك"],
                ["analytics_dashboard", "تقدمي وإحصائياتي 📊"],
                ["daily_report", "تقرير نهاية يومك 📋"],
                ["backlog_plan", "خطة التراكمات"],
                ["ibadah", "وردي وعبادتي"],
                ["live_room", "وقت المذاكرة وغرفتها"],
                ["discussions", "المناقشات"],
                ["reports", "تقاريري"],
                ["doctor_chat", "كلمي الدكتور"],
                ["challenge_100", "تحدي 100 ساعة (12 يوم) ⚡"],
                ["badges_hall", "الشارات والألقاب والاعتراف 🏅"],
                ["competitions", "التحديات وأبطال التيم"],
                ["notifications", "التنبيهات"],
                ["support", "الدعم الفني"],
                ["profile", "حسابي"]
              ]).map(([id, label]) => <button key={id} type="button" className={tab === id ? "navActive" : ""} onClick={() => { setTab(id); setMobileMoreOpen(false); }}>{label}</button>)}
            </nav>
            <div style={{ display: "flex", flexDirection: "column", gap: "5px", marginTop: "auto" }}>
              <button type="button" className="logout" onClick={logout}>تسجيل الخروج</button>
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
                <span style={{ background: "rgba(255,255,255,0.2)", padding: "4px 12px", borderRadius: "20px", fontSize: "0.82rem" }}>
                  {currentAzkarBanner.done ? "✅ تم التسجيل اليوم" : "اضغط للقراءة والتسجيل"}
                </span>
              </div>
            )}

            <header className="pageHead" style={{ borderBottom: "2px solid #e2e8f0", paddingBottom: "15px", marginBottom: "20px" }}>
              <div>
                <div className="eyebrow" style={{ color: "#2563eb", fontWeight: "bold" }}>منصة تيم متابعة دكتور عمر جمال</div>
                <h1>{isDoctor ? "لوحة متابعة وإدارة المنصة الاحترافية" : "مساحتك للدراسة والتشجيع اليومي"}</h1>
                <p className="muted">{camp?.name || "المنصة"} · {today()}</p>
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                <button
                  type="button"
                  className="primary small"
                  style={{ background: "#0284c7", color: "#ffffff", fontWeight: "bold" }}
                  onClick={() => { setTourStepIdx(0); setTourModalOpen(true); }}
                >
                  تعالى أعرفك على المنصة
                </button>
                <button type="button" className="soft" onClick={refresh}>تحديث</button>
              </div>
            </header>

            <div style={{ background: "linear-gradient(135deg, #0f172a, #1e293b)", border: "1px solid #334155", borderRight: "4px solid #38bdf8", padding: "18px 22px", borderRadius: "14px", marginBottom: "20px", display: "flex", alignItems: "center", gap: "15px" }}>
              <div>
                <h3 style={{ color: "#38bdf8", margin: "0 0 4px 0", fontSize: "1.15rem" }}>أهلاً بك يا {profile.full_name} في منصة تيم متابعة دكتور عمر جمال!</h3>
                <p style={{ margin: 0, color: "#94a3b8", fontSize: "0.9rem" }}>خطوة بخطوة نحو القمة وطب 2027.. تابع إنجازاتك اليومية، نظم مهامك بلا حدود، وكن دائماً في صدارة أوائل الجمهورية.</p>
              </div>
            </div>

            {message && <Notice onDismiss={() => setMessage("")}>{message}</Notice>}

            {!camp ? (
              <section className="card"><h2>لم يتم إنشاء المنصة بعد</h2></section>
            ) : !isDoctor && !activeMember ? (
              <section className="card pendingCard">
                <div className="bigIcon">⌛</div>
                <h2>{pending ? "طلبك قيد المراجعة من الإدارة" : "أهلاً بك في منصة متابعة الدكتور عمر جمال"}</h2>
                {!pending && <button type="button" className="primary" onClick={applyToCamp}>إرسال طلب الانضمام للمنصة</button>}
              </section>
            ) : (
              <>
                {tab === "home" && (
                  <>
                    <SectionGuideCard tabKey="home" onOpenTour={() => { setTourStepIdx(0); setTourModalOpen(true); }} />
                    {!isDoctor && (() => {
                      const cairoNow = getCairoDateParts(getAuthoritativeNow());
                      const hr = cairoNow.hour;
                      const myTasksToday = tasks.filter(
                        t => (t.student_id === session.user.id || !t.student_id) && getTaskScheduleBucket(t) === "today"
                      );
                      const hasAnyTimeToday = myTasksToday.some(t => (Number(t.time_spent) || 0) > 0 || (taskSecondsById[t.id] || 0) > 0);
                      const hasApprovedOrSubmitted = submissions.some((s: any) => s.student_id === session.user.id);

                      let prayerPrompt: { key: keyof typeof ibadah; label: string } | null = null;
                      if (hr >= 5 && hr < 11 && !ibadah.fajr) prayerPrompt = { key: "fajr", label: "صلاة الفجر" };
                      else if (hr >= 12 && hr < 15 && !ibadah.dhuhr) prayerPrompt = { key: "dhuhr", label: "صلاة الظهر" };
                      else if (hr >= 15 && hr < 17 && !ibadah.asr) prayerPrompt = { key: "asr", label: "صلاة العصر" };
                      else if (hr >= 17 && hr < 19 && !ibadah.maghrib) prayerPrompt = { key: "maghrib", label: "صلاة المغرب" };
                      else if (hr >= 19 && hr <= 23 && !ibadah.isha) prayerPrompt = { key: "isha", label: "صلاة العشاء" };

                      let stepText = "يلا يا بطل سجل مهمتك الأول في مهامي وخطتي، شغل المؤقت بتاعها، واتكل على الله وشد حيلك!";
                      let stepActionLabel = "افتح مهامي وخطتي";
                      let stepTargetTab = "tasks";
                      if (myTasksToday.length > 0 && !hasAnyTimeToday) {
                        stepText = "مهمتك جاهزة يا بطل! ادخل المهمة وشغل المؤقت بتاعها عشان وقتك يتحسب صح، ومتنساش تبعت ابعت إثبات إنجازك للدكتور بعد ما تخلص.";
                        stepActionLabel = "شغل مؤقت المهمة";
                        stepTargetTab = "tasks";
                      } else if (hasAnyTimeToday && !hasApprovedOrSubmitted) {
                        stepText = "عاش جداً على شغلك! ما تنساش تبعت ابعت إثبات إنجازك للدكتور عشان يراجع ويعتمد ساعاتك وتظهر في الترتيب.";
                        stepActionLabel = "إرسال ابعت إثبات إنجازك";
                        stepTargetTab = "submission";
                      }

                      return (
                        <div className="card" style={{ background: "#fffbeb", border: "2px solid #f59e0b", borderRadius: "16px", padding: "18px", color: "#1e293b", marginBottom: "16px" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                            <b style={{ color: "#92400e", fontSize: "1rem" }}>خطوتك الجاية وتذكير يومك</b>
                            <button type="button" className="soft small" onClick={() => { setTourStepIdx(0); setTourModalOpen(true); }}>
                              تعالى أعرفك على المنصة
                            </button>
                          </div>
                          <p style={{ margin: "0 0 12px", fontSize: "0.95rem", fontWeight: "600", color: "#0f172a", lineHeight: "1.7" }}>
                            {stepText}
                          </p>
                          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
                            <button type="button" className="primary small" onClick={() => setTab(stepTargetTab)}>
                              {stepActionLabel}
                            </button>
                            <button type="button" className="soft small" onClick={() => setTab("ibadah")}>
                              وردي وعبادتي
                            </button>
                          </div>

                          {prayerPrompt && (
                            <div style={{ marginTop: "12px", paddingTop: "12px", borderTop: "1px dashed #d97706", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                              <span style={{ fontSize: "0.9rem", fontWeight: "bold", color: "#78350f" }}>
                                جه ميعاد {prayerPrompt.label} — صليتها ولا لسه؟
                              </span>
                              <div style={{ display: "flex", gap: "8px" }}>
                                <button
                                  type="button"
                                  className="primary small"
                                  style={{ background: "#10b981", color: "#fff" }}
                                  onClick={() => {
                                    toggleIbadahKey(prayerPrompt!.key);
                                    setMessage(`تقبّل الله! تم تسجيل ${prayerPrompt!.label} (+10 نقاط).`);
                                  }}
                                >
                                  أه صليت
                                </button>
                                <button
                                  type="button"
                                  className="soft small"
                                  onClick={() => setTab("ibadah")}
                                >
                                  هصلي وأسجلها
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    <div className="stats">
                      <Stat label="مهامي المتاحة (بلا حدود)" value={tasks.filter(t => (t.student_id === session.user.id || !t.student_id) && getTaskScheduleBucket(t) !== "expired").length} />
                      <Stat label="الإنجازات المعتمدة" value={submissions.filter(s => s.status === "approved").length} />
                      <Stat label="مجموع النقاط" value={totalPoints} />
                      <Stat label="أيام المعسكر" value="∞" />
                    </div>

                    {!isDoctor && (
                      <div className="card" style={{ background: "linear-gradient(135deg, #0f172a, #1e293b)", border: "1px solid #38bdf8", borderRadius: "16px", padding: "18px", color: "#f8fafc", marginTop: "16px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "10px" }}>
                          <div>
                            <span style={{ background: "rgba(56, 189, 248, 0.16)", color: "#38bdf8", padding: "3px 10px", borderRadius: "20px", fontSize: "0.78rem", fontWeight: "bold" }}>
                              🎯 المهمة اليومية ({currentStudyDayKey})
                            </span>
                            <h3 style={{ margin: "6px 0 2px", color: "#ffffff", fontSize: "1.05rem" }}>{dailyMissionInfo}</h3>
                          </div>
                          <button
                            type="button"
                            className={dailyMissionDone ? "soft small" : "primary small"}
                            onClick={() => {
                              const nextVal = !dailyMissionDone;
                              setDailyMissionDone(nextVal);
                              setMessage(nextVal ? "كفو! تم إنجاز المهمة اليومية بنجاح." : "تم إلغاء تحديد المهمة اليومية.");
                            }}
                          >
                            {dailyMissionDone ? "✅ تم إنجاز المهمة اليومية" : "تأكيد إنجاز المهمة اليومية"}
                          </button>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", paddingTop: "10px", borderTop: "1px solid #334155", fontSize: "0.84rem", color: "#cbd5e1" }}>
                          <span>اللقب المفعّل: <b style={{ color: "#fbbf24" }}>{selectedBadgeTitle}</b></span>
                          <span>تحدي الـ 100 ساعة: <b style={{ color: "#34d399" }}>{challenge100Stats.myHours} / 100 ساعة ({challenge100Stats.myPct}%)</b> · اليوم {challenge100Stats.elapsedDays} من {challenge100Stats.totalDays}</span>
                          <button type="button" className="soft small" onClick={() => setTab("challenge_100")}>فتح التحدي</button>
                        </div>
                      </div>
                    )}

                    <div className="card" style={{ background: "linear-gradient(135deg, #172554, #0f172a)", border: "1px solid #60a5fa", borderRadius: "16px", padding: "18px", color: "#f8fafc", marginTop: "16px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                        <span style={{ background: "rgba(96, 165, 250, 0.18)", color: "#93c5fd", padding: "3px 10px", borderRadius: "20px", fontSize: "0.78rem", fontWeight: "bold" }}>
                          📢 رسالة اليوم من الدكتور ({currentStudyDayKey})
                        </span>
                      </div>
                      <p style={{ margin: 0, fontSize: "1rem", fontWeight: "600", color: "#ffffff", lineHeight: "1.7" }}>
                        {doctorDailyMessage}
                      </p>
                      {isDoctor && (
                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "12px", paddingTop: "10px", borderTop: "1px solid #334155" }}>
                          <input
                            value={doctorDailyMsgDraft}
                            onChange={e => setDoctorDailyMsgDraft(e.target.value)}
                            placeholder="اكتب رسالة اليوم الجديدة للطلاب..."
                            style={{ flex: 1, minWidth: "220px", background: "#0f172a", color: "#fff", border: "1px solid #475569", borderRadius: "8px", padding: "8px 10px" }}
                          />
                          <button
                            type="button"
                            className="primary small"
                            style={{ background: "#2563eb", color: "#fff" }}
                            onClick={() => {
                              if (!doctorDailyMsgDraft.trim()) return;
                              const nextMsg = doctorDailyMsgDraft.trim();
                              setDoctorDailyMessage(nextMsg);
                              setDoctorDailyMsgDraft("");
                              try { localStorage.setItem("qemma_doctor_daily_msg", nextMsg); } catch (_e) {}
                              setMessage("تم نشر رسالة اليوم من الدكتور للطلاب في الرئيسية!");
                            }}
                          >
                            نشر رسالة اليوم
                          </button>
                        </div>
                      )}
                    </div>

                    {!isDoctor && (
                      <div className="card" style={{ background: "linear-gradient(135deg, #1e293b, #0f172a)", borderRight: "4px solid #f59e0b", marginTop: "16px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                          <h3 style={{ color: "#f59e0b", margin: 0 }}>حائط التحفيز والرسائل الصباحية</h3>
                          <button type="button" className="soft small" onClick={() => setQuoteIndex((prev) => (prev + 1) % quotes.length)}>رسالة أخرى</button>
                        </div>
                        <p style={{ fontSize: "1.05rem", fontWeight: "600", color: "#ffffff" }}>{quotes[quoteIndex]}</p>
                      </div>
                    )}

                    {isDoctor && (
                      <div className="grid2" style={{ marginTop: "16px" }}>
                        <section className="card">
                          <h3>طلبات الانضمام المعلقة</h3>
                          <b className="number">{members.filter(m => m.status === "pending").length}</b>
                          <button type="button" className="textBtn" onClick={() => setTab("requests")}>مراجعة الطلبات</button>
                        </section>
                        <section className="card">
                          <h3>رسائل الطلاب</h3>
                          <b className="number">{studentNotes.filter(n => !archivedNoteIds.includes(n.id)).length}</b>
                          <button type="button" className="textBtn" onClick={() => setTab("doctor_inbox")}>مراجعة الردود والرسائل</button>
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
                          <input value={myTaskTitle} onChange={e => setMyTaskTitle(e.target.value)} required placeholder="مثال: ورد القرآن / الباب الأول جولوجيا / فقه" style={{ marginTop: "4px" }} />
                        </label>
                      </div>
                      <button type="submit" className="primary" style={{ marginTop: "12px", background: "#0284c7" }}>إضافة المهمة لجدول المادة</button>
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
                            <span style={{ float: "left" }}>وقت التركيز: <b>{formatDurationHoursMins(item.totalMins)}</b></span>
                          </div>
                          <div style={{ width: "100%", background: "#0f172a", height: "10px", borderRadius: "5px", overflow: "hidden", marginBottom: "12px" }}>
                            <div style={{ width: `${item.percent}%`, background: "linear-gradient(90deg, #38bdf8, #34d399)", height: "100%", borderRadius: "5px", transition: "width 0.6s ease" }}></div>
                          </div>
                          <button type="button" className="soft small" style={{ width: "100%", background: "#334155", color: "#fff", border: "none" }} onClick={() => setTab("tasks")}>
                            إدارة مهام {item.subject}
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {tab === "students" && isDoctor && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <h2 style={{ color: "#38bdf8", marginTop: 0 }}>كل الطلاب والملف الشامل لكل طالب</h2>
                    <p style={{ color: "#94a3b8" }}>اختاري أي طالب عشان تشوفي مهامه وتقاريره وإثباتاته وجلساته ونقاطه في مكان واحد.</p>
                    <input value={studentSearch} onChange={e => setStudentSearch(e.target.value)} placeholder="ابحثي باسم الطالب..." style={{ width: "100%", padding: "12px", borderRadius: "10px", marginBottom: "16px" }} />
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(230px,1fr))", gap: "12px" }}>
                      {members.filter(m => m.status === "active" && (m.student?.full_name || "").toLowerCase().includes(studentSearch.toLowerCase())).map(m => {
                        const sid = m.student_id;
                        const studentSubs = submissions.filter(x => x.student_id === sid);
                        const stTasks = tasks.filter(t => t.student_id === sid || (!t.student_id && studentSubs.some(x => x.task_id === t.id)));
                        const doneTasks = stTasks.filter(t => isTaskCompletedForStudent(t, sid));
                        const stReports = dailyReports.filter(r => r.student_id === sid);
                        const stSessions = liveSessions.filter(r => r.student_id === sid);
                        const approvedMins = getApprovedTimeTotals("0001-01-01", currentStudyDayKey)[sid]?.totalMins || 0;
                        const stPoints = Number(leaderboard.find(r => r.student_id === sid)?.total_points || 0);
                        return <button key={sid} type="button" onClick={() => setInspectingStudentId(sid)} style={{ textAlign: "right", background: "#1e293b", border: inspectingStudentId === sid ? "2px solid #38bdf8" : "1px solid #334155", borderRadius: "14px", padding: "15px", color: "white" }}>
                          <b>{m.student?.full_name || "طالب"}</b>
                          <div style={{ color: "#94a3b8", fontSize: ".82rem", marginTop: "8px" }}>{doneTasks.length}/{stTasks.length} مهام · {stReports.length} تقارير</div>
                          <div style={{ color: "#34d399", fontSize: ".82rem", marginTop: "4px" }}>{formatDurationHoursMins(approvedMins)} معتمدة · {stPoints} نقطة</div>
                        </button>;
                      })}
                    </div>
                    {inspectingStudentId && (() => {
                      const st = members.find(m => m.student_id === inspectingStudentId);
                      const stSubs = submissions.filter(x => x.student_id === inspectingStudentId);
                      const stTasks = tasks.filter(t => t.student_id === inspectingStudentId || (!t.student_id && stSubs.some(x => x.task_id === t.id)));
                      const stReports = dailyReports.filter(x => x.student_id === inspectingStudentId);
                      const stSessions = liveSessions.filter(x => x.student_id === inspectingStudentId);
                      const stNotes = studentNotes.filter(x => x.student_id === inspectingStudentId);
                      const stPointRows = pointsHistory.filter(x => x.student_id === inspectingStudentId);
                      const stPoints = leaderboard.find(x => x.student_id === inspectingStudentId)?.total_points || 0;
                      const timeline = [
                        ...stSessions.map(x => ({ id: `session-${x.id}`, at: x.started_at || x.created_at, title: `جلسة مذاكرة · ${x.subject || "مادة غير محددة"}`, detail: `${formatDurationHoursMins(x.focus_minutes || 0)} · ${x.approval_status === "approved" ? "معتمدة" : "مستنية المراجعة"}` })),
                        ...stSubs.map(x => ({ id: `proof-${x.id}`, at: x.submitted_at || x.created_at, title: `إثبات مهمة · ${x.task?.title || "مهمة"}`, detail: x.status === "approved" ? "اتعتمد" : x.status === "rejected" ? "مرفوض" : "مستني المراجعة" })),
                        ...stReports.map(x => ({ id: `report-${x.id}`, at: x.submitted_at || x.created_at, title: "تقرير نهاية اليوم", detail: x.status === "reviewed" ? "اتراجع" : x.status === "needs_followup" ? "محتاج متابعة" : "مستني المراجعة" })),
                        ...stPointRows.map(x => ({ id: `points-${x.id}`, at: x.created_at, title: `تعديل نقاط (${x.points > 0 ? "+" : ""}${x.points})`, detail: x.reason || "تعديل نقاط" }))
                      ].filter(x => x.at).sort((a,b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0,40);
                      return <div style={{ marginTop: "20px", padding: "18px", borderRadius: "16px", background: "#17243d", border: "1px solid #38bdf8" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}><h3 style={{ margin: 0, color: "#38bdf8" }}>ملف {st?.student?.full_name || "الطالب"}</h3><button className="soft small" type="button" onClick={() => setInspectingStudentId(null)}>إغلاق</button></div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: "10px", margin: "14px 0" }}>
                          <Stat label="النقاط" value={stPoints} /><Stat label="المهام المنجزة" value={`${stTasks.filter(t => isTaskCompletedForStudent(t, inspectingStudentId)).length}/${stTasks.length}`} /><Stat label="التقارير" value={stReports.length} /><Stat label="جلسات المذاكرة" value={stSessions.length} />
                        </div>
                        <h4>المهام وحالتها</h4>
                        {stTasks.map(t => <div key={t.id} style={{ padding: "9px 0", borderBottom: "1px solid #334155" }}>{t.title} · {t.subject || "عام"} · {isTaskCompletedForStudent(t, inspectingStudentId) ? "منجزة" : "لسه متبقية"} · {formatDurationHoursMins(getTaskApprovedMinutes(t))} معتمدة</div>)}
                        <h4>التقارير اليومية</h4>
                        {stReports.length ? stReports.map(r => <div key={r.id} style={{ padding: "9px 0", borderBottom: "1px solid #334155" }}>{r.study_day} · {r.status === "reviewed" ? "اتراجع" : r.status === "needs_followup" ? "محتاج متابعة" : "مستني المراجعة"} · {formatDurationHoursMins(r.focus_minutes || 0)}</div>) : <p style={{ color: "#94a3b8" }}>مفيش تقارير يومية لسه.</p>}
                        <h4>الإثباتات</h4>
                        {stSubs.length ? stSubs.map(x => <div key={x.id} style={{ padding: "8px 0" }}>{x.task?.title || "مهمة"} · {x.status === "approved" ? "معتمد" : x.status === "rejected" ? "مرفوض" : "مستني المراجعة"}</div>) : <p style={{ color: "#94a3b8" }}>مفيش إثباتات مسجلة.</p>}
                        <h4>سجل النقاط</h4>
                        {stPointRows.length ? stPointRows.map(x => <div key={x.id} style={{ padding: "7px 0", borderBottom: "1px solid #334155" }}>{x.points > 0 ? "+" : ""}{x.points} نقطة · {x.reason || "بدون سبب مسجل"}</div>) : <p style={{ color: "#94a3b8" }}>مفيش تعديلات نقاط مسجلة.</p>}
                        <h4>الخط الزمني للطالب</h4>
                        {timeline.map(x => <div key={x.id} style={{ padding: "8px 0", borderBottom: "1px solid #334155" }}><b>{x.title}</b><div style={{ color: "#94a3b8", fontSize: ".8rem" }}>{new Date(x.at).toLocaleString("ar-EG", { timeZone: "Africa/Cairo" })} · {x.detail}</div></div>)}
                        <h4>ملاحظات المتابعة</h4>
                        {stNotes.map(n => <div key={n.id} style={{ padding: "8px 0" }}>{n.note_body || n.note || n.note_title}</div>)}
                      </div>;
                    })()}
                  </section>
                )}

                {tab === "followup" && isDoctor && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <h2 style={{ color: "#fbbf24", marginTop: 0 }}>مركز الحالات اللي محتاجة متابعة</h2>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: "12px" }}>
                      <Stat label="تقارير مستنية المراجعة" value={dailyReports.filter(r => r.status === "submitted").length} />
                      <Stat label="إثباتات مستنية المراجعة" value={submissions.filter(r => r.status === "submitted").length} />
                      <Stat label="مهام متأخرة أو غير مكتملة" value={tasks.filter(t => t.student_id && !isTaskCompletedRow(t) && getTaskScheduleBucket(t) === "expired").length} />
                      <Stat label="بلاغات مفتوحة" value={supportTickets.filter(t => t.status === "open" || t.status === "in_progress").length} />
                    </div>
                    <h3>التقارير اللي مستنية مراجعة</h3>
                    {dailyReports.filter(r => r.status === "submitted").map(r => <div key={r.id} style={{ background: "#1e293b", borderRadius: "12px", padding: "12px", marginBottom: "8px" }}>{r.student?.full_name || members.find(m => m.student_id === r.student_id)?.student?.full_name || "طالب"} · {r.study_day} · <button className="soft small" type="button" onClick={() => setTab("daily_reports")}>افتح التقارير</button></div>)}
                    <h3>إثباتات مستنية المراجعة</h3>
                    {submissions.filter(r => r.status === "submitted").slice(0, 12).map(r => <div key={r.id} style={{ background: "#1e293b", borderRadius: "12px", padding: "10px", marginBottom: "7px" }}>{r.student?.full_name || "طالب"} · {r.task?.title || "مهمة"} · <button className="soft small" type="button" onClick={() => setTab("reviews")}>راجع الإثبات</button></div>)}
                  </section>
                )}

                {tab === "daily_reports" && isDoctor && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <h2 style={{ color: "#38bdf8", marginTop: 0 }}>تقارير نهاية اليوم</h2>
                    {dailyReports.length === 0 ? <Empty>لسه مفيش تقارير يومية وصلت.</Empty> : dailyReports.map(r => <div key={r.id} style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "14px", padding: "16px", marginBottom: "12px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}><b>{r.student?.full_name || members.find(m => m.student_id === r.student_id)?.student?.full_name || "طالب"}</b><span>{r.study_day} · {r.status === "reviewed" ? "اتراجع" : r.status === "needs_followup" ? "محتاج متابعة" : "مستني المراجعة"}</span></div>
                      <p>وقت التركيز المسجل: {formatDurationHoursMins(r.focus_minutes || 0)}</p>
                      <p>المواد: {r.subjects_summary || "مش محددة"}</p>
                      <p>ملاحظات الطالب: {r.student_notes || "مفيش"}</p>
                      <p>إيه اللي عطّله: {r.blockers || "مفيش"}</p>
                      <p>المهام المنجزة: {Array.isArray(r.tasks_done) ? r.tasks_done.map((x: any) => x.title).join("، ") || "مفيش" : "-"}</p>
                      <p>المهام المتبقية: {Array.isArray(r.tasks_pending) ? r.tasks_pending.map((x: any) => x.title).join("، ") || "مفيش" : "-"}</p>
                      {r.screen_time_path && <button className="soft small" type="button" onClick={async () => { const { data, error } = await supabase!.storage.from("student-report-files").createSignedUrl(r.screen_time_path, 300); if (error || !data?.signedUrl) setMessage("تعذر فتح صورة وقت الشاشة."); else window.open(data.signedUrl, "_blank", "noopener,noreferrer"); }}>عرض صورة وقت الشاشة</button>}
                      <textarea rows={2} value={supportReplyDrafts[`report:${r.id}`] || ""} onChange={e => setSupportReplyDrafts(prev => ({ ...prev, [`report:${r.id}`]: e.target.value }))} placeholder="ملاحظة الدكتور للطالب..." style={{ width: "100%", margin: "10px 0", padding: "10px", borderRadius: "8px" }} />
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}><button className="primary small" type="button" onClick={() => void reviewDailyReport(r.id, "reviewed")}>اعتماد المراجعة</button><button className="soft small" type="button" onClick={() => void reviewDailyReport(r.id, "needs_followup")}>طلب متابعة إضافية</button></div>
                      {r.doctor_feedback && <p style={{ color: "#34d399" }}>آخر ملاحظة: {r.doctor_feedback}</p>}
                    </div>)}
                  </section>
                )}

                {tab === "daily_report" && !isDoctor && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <h2 style={{ color: "#38bdf8", marginTop: 0 }}>تقرير يومك للدكتور</h2>
                    <p style={{ color: "#94a3b8" }}>راجعي مهامك واكتبي اللي حصل خلال اليوم. التقرير بيتحفظ بتاريخ يوم المذاكرة، وتقدري تشوفي رد الدكتور.</p>
                    <div style={{ background: "#1e293b", padding: "12px", borderRadius: "12px", marginBottom: "14px" }}><b>{currentStudyDayKey}</b> · {formatDurationHoursMins(currentStudentFocusMinsToday)} وقت معتمد · {tasks.filter(t => (t.student_id === session?.user?.id || !t.student_id) && isTaskCompletedRow(t)).length} مهام منجزة</div>
                    <form onSubmit={submitDailyReport} className="form">
                      <label style={{ color: "#e2e8f0" }}>المواد اللي ذاكرتيها<input value={dailyReportSubjects} onChange={e => setDailyReportSubjects(e.target.value)} placeholder="مثال: كيمياء، فيزياء، قرآن" /></label>
                      <label style={{ color: "#e2e8f0" }}>إيه اللي أنجزتيه أو حابة توضحيه؟<textarea rows={3} value={dailyReportNotes} onChange={e => setDailyReportNotes(e.target.value)} placeholder="اكتبي ملخص يومك..." /></label>
                      <label style={{ color: "#e2e8f0" }}>إيه اللي عطّلك أو مأخرك؟<textarea rows={2} value={dailyReportBlockers} onChange={e => setDailyReportBlockers(e.target.value)} placeholder="اختياري، عشان الدكتور يعرف يساعدك." /></label>
                      <label style={{ color: "#e2e8f0" }}>صورة وقت الشاشة (اختياري)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => setDailyReportScreenTime(e.target.files?.[0] || null)} /></label>
                      <button className="primary" type="submit" disabled={dailyReportBusy}>{dailyReportBusy ? "جاري إرسال التقرير..." : "سلّمي تقرير اليوم للدكتور"}</button>
                    </form>
                    <h3>تقاريرك السابقة</h3>
                    {dailyReports.map(r => <div key={r.id} style={{ background: "#1e293b", padding: "12px", borderRadius: "10px", marginBottom: "8px" }}><b>{r.study_day}</b> · {r.status === "reviewed" ? "اتراجع" : r.status === "needs_followup" ? "الدكتور طالب متابعة" : "مستني مراجعة الدكتور"}{r.doctor_feedback && <p>{r.doctor_feedback}</p>}</div>)}
                  </section>
                )}

                {tab === "support" && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <h2 style={{ color: "#38bdf8", marginTop: 0 }}>{isDoctor ? "بلاغات الدعم الفني" : "الدعم الفني"}</h2>
                    {!isDoctor && <form onSubmit={submitSupportTicket} className="form" style={{ marginBottom: "20px" }}>
                      <label style={{ color: "#e2e8f0" }}>نوع المشكلة<select value={supportCategory} onChange={e => setSupportCategory(e.target.value)}><option value="technical">مشكلة تقنية</option><option value="account">الحساب والدخول</option><option value="study">المهام والمذاكرة</option><option value="other">حاجة تانية</option></select></label>
                      <label style={{ color: "#e2e8f0" }}>عنوان البلاغ<input value={supportTitle} onChange={e => setSupportTitle(e.target.value)} required placeholder="اكتبي المشكلة باختصار" /></label>
                      <label style={{ color: "#e2e8f0" }}>تفاصيل المشكلة<textarea value={supportBody} onChange={e => setSupportBody(e.target.value)} required rows={3} placeholder="إيه اللي حصل؟" /></label>
                      <button className="primary" disabled={supportBusy}>{supportBusy ? "جاري الإرسال..." : "إرسال البلاغ"}</button>
                    </form>}
                    {supportTickets.length === 0 ? <Empty>مفيش بلاغات مسجلة.</Empty> : supportTickets.map(t => <div key={t.id} style={{ background: "#1e293b", padding: "14px", borderRadius: "12px", marginBottom: "10px" }}>
                      <b>{t.student?.full_name || (isDoctor ? members.find(m => m.student_id === t.student_id)?.student?.full_name : "بلاغك") || "بلاغ"} · {t.title}</b><p>{t.body}</p><small style={{ color: "#94a3b8" }}>الحالة: {t.status === "open" ? "مفتوح" : t.status === "in_progress" ? "جاري العمل" : t.status === "answered" ? "تم الرد" : "مغلق"}</small>
                      {t.doctor_reply && <p style={{ color: "#34d399" }}>رد الدكتور: {t.doctor_reply}</p>}
                      {isDoctor && <><textarea rows={2} value={supportReplyDrafts[t.id] || ""} onChange={e => setSupportReplyDrafts(prev => ({ ...prev, [t.id]: e.target.value }))} placeholder="اكتبي رد الدكتور..." style={{ width: "100%", padding: "10px", marginTop: "8px" }} /><button className="primary small" type="button" onClick={() => void replySupportTicket(t.id)}>إرسال الرد</button></>}
                    </div>)}
                  </section>
                )}

                {tab === "audit" && isDoctor && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <h2 style={{ color: "#38bdf8", marginTop: 0 }}>سجل العمليات والتعديلات</h2>
                    <p style={{ color: "#94a3b8" }}>كل اعتماد أو تعديل نقاط أو تغيير مهم بيتسجل بوقته والحساب اللي نفّذه. السجل للعرض فقط.</p>
                    {auditLogs.length === 0 ? <Empty>لسه مفيش عمليات مسجلة بعد تشغيل ترقية قاعدة البيانات.</Empty> : auditLogs.map(log => <div key={log.id} style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "10px", padding: "12px", marginBottom: "8px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}><b>{log.action_key}</b><small style={{ color: "#94a3b8" }}>{new Date(log.created_at).toLocaleString("ar-EG", { timeZone: "Africa/Cairo" })}</small></div>
                      <small style={{ color: "#94a3b8" }}>الجدول: {log.target_table} · رقم العملية: {log.target_id || "-"} · المنفذ: {log.actor_role}</small>
                      <details style={{ marginTop: "8px" }}><summary style={{ cursor: "pointer", color: "#38bdf8" }}>تفاصيل العملية</summary><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", color: "#cbd5e1", fontSize: ".75rem" }}>{JSON.stringify(log.details, null, 2)}</pre></details>
                    </div>)}
                  </section>
                )}

                {tab === "smart_analytics" && isDoctor && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "22px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                        <span style={{ fontSize: "2rem" }}>📊</span>
                        <div>
                          <h2 style={{ color: "#38bdf8", margin: 0, fontSize: "1.4rem" }}>مركز قيادة المتابعة وإحصائيات الطلاب</h2>
                          <p style={{ margin: "4px 0 0", fontSize: "0.88rem", color: "#94a3b8" }}>متابعة تفصيلية ولحظية لكل الطلاب وإدارة الحسابات بسهولة</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="primary small"
                        style={{ background: "#0284c7", color: "#fff" }}
                        onClick={() => { void refresh(); setMessage("تم تحديث بيانات الطلاب والإحصائيات لحظياً."); }}
                      >
                        🔄 تحديث لحظي للبيانات
                      </button>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "18px", marginBottom: "30px" }}>
                      {smartAnalytics.map(st => {
                        const maxPts = Math.max(...smartAnalytics.map(x => x.studentPoints), 100);
                        const pct = Math.min(Math.round((st.studentPoints / maxPts) * 100), 100);
                        return (
                          <div key={st.membershipId || st.studentId} style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "16px", padding: "20px", boxShadow: "0 10px 15px -3px rgba(0,0,0,0.3)" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", gap: "8px", flexWrap: "wrap" }}>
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
                            <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "10px", marginBottom: "12px" }}>
                              <div style={{ fontSize: "0.78rem", color: "#fbbf24", fontWeight: "bold", marginBottom: "6px" }}>
                                إضافة نقاط نهاية اليوم على كل مهام الطالب (مرة واحدة):
                              </div>
                              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                                <input
                                  type="number"
                                  value={manualBonusPointsMap[st.studentId] ?? ""}
                                  onChange={e => setManualBonusPointsMap(prev => ({ ...prev, [st.studentId]: e.target.value }))}
                                  placeholder="نقاط اليوم (مثال: 50)"
                                  style={{ flex: "0 0 125px", padding: "6px 8px", borderRadius: "6px", background: "#1e293b", color: "#fff", border: "1px solid #475569", fontSize: "0.82rem" }}
                                />
                                <input
                                  type="text"
                                  value={manualBonusReasonMap[st.studentId] ?? ""}
                                  onChange={e => setManualBonusReasonMap(prev => ({ ...prev, [st.studentId]: e.target.value }))}
                                  placeholder="سبب إضافة أو خصم النقاط (إجباري)"
                                  style={{ flex: 1, minWidth: "130px", padding: "6px 8px", borderRadius: "6px", background: "#1e293b", color: "#fff", border: "1px solid #475569", fontSize: "0.82rem" }}
                                />
                                <button
                                  type="button"
                                  className="primary small"
                                  style={{ background: "#10b981", color: "#fff", border: "none" }}
                                  disabled={manualBonusBusyId === st.studentId}
                                  onClick={() => addManualPointsToStudent(st.studentId, st.studentName)}
                                >
                                  {manualBonusBusyId === st.studentId ? "جارٍ..." : "اعتماد نقاط اليوم"}
                                </button>
                              </div>
                            </div>
                            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                              <button type="button" className="soft small" style={{ flex: 1, background: "#334155", color: "#fff", border: "none" }} onClick={() => setInspectingStudentId(st.studentId)}>معاينة المهام</button>
                              <button type="button" className="primary small" style={{ flex: 1, background: "#0284c7", color: "#fff", border: "none" }} onClick={() => sendEncouragementNudge(st.studentId, st.studentName)}>إرسال تشجيع</button>
                              <button type="button" className="danger small" style={{ border: "none" }} onClick={() => requestRemoveStudentFromCamp(st.membershipId, st.studentId, st.studentName)}>إزالة</button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div style={{ background: "#1e293b", border: "2px solid #10b981", padding: "22px", borderRadius: "16px", marginBottom: "24px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "10px" }}>
                        <div>
                          <h3 style={{ color: "#34d399", margin: 0, fontSize: "1.15rem" }}>
                            ⏱️ اعتماد ساعات المهام ومعرفة كل طالبة قضت ساعاتها في إيه
                          </h3>
                          <p style={{ margin: "4px 0 0", fontSize: "0.84rem", color: "#cbd5e1", lineHeight: "1.6" }}>
                            الساعات المعتمدة من الدكتور تُربط بالمهمة والمادة وتُحسب في إجمالي الساعات والتحدي، مع حد أقصى 120 دقيقة للجلسة/المهمة الواحدة.
                          </p>
                        </div>
                      </div>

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
                          <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginTop: "12px" }}>
                            {relevantTasks.map(t => {
                              const stName =
                                members.find(m => m.student_id === t.student_id)?.student?.full_name ||
                                leaderboard.find((l: any) => l.student_id === t.student_id)?.student_name ||
                                "طالبة";
                              const recMins = getTaskRecordedMinutes(t);
                              const appMins = getTaskApprovedMinutes(t);
                              const isApproved = t.hours_approved === true;
                              const draftMinsVal =
                                taskApprovalDraftMins[t.id] !== undefined
                                  ? taskApprovalDraftMins[t.id]
                                  : String(appMins > 0 ? appMins : recMins);
                              const draftNoteVal =
                                taskApprovalDraftNote[t.id] !== undefined
                                  ? taskApprovalDraftNote[t.id]
                                  : (t.doctor_hours_note || approvedTaskHoursMap[t.id]?.note || "");
                              const taskSub = submissions.find((s: any) => s.task_id === t.id && s.student_id === t.student_id);
                              const proofLink = taskSub ? proofSignedUrls[taskSub.id] : "";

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
                                        المسجل على المهمة: <b>{formatDurationHoursMins(recMins)}</b> ({recMins} د) · المعتمد حالياً:{" "}
                                        <b style={{ color: isApproved ? "#34d399" : "#fbbf24" }}>
                                          {isApproved ? formatDurationHoursMins(appMins) : "لم يُعتمد بعد"}
                                        </b>
                                        {proofLink && (
                                          <>
                                            {" · "}
                                            <a href={proofLink} target="_blank" rel="noreferrer" style={{ color: "#38bdf8", textDecoration: "underline" }}>
                                              صورة الإثبات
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
                                      {isApproved ? `✅ معتمد (${formatDurationHoursMins(appMins)})` : "⏳ بانتظار اعتماد الدكتور"}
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
                                      placeholder="ملاحظة للدكتور (اختياري، مثل: إثبات واضح / تعديل وقت)"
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
                            الملف التفصيلي للطالب: {members.find(m => m.student_id === inspectingStudentId)?.student?.full_name}
                          </h3>
                          <button type="button" className="soft small" style={{ background: "#334155", color: "#fff" }} onClick={() => setInspectingStudentId(null)}>إغلاق الملف</button>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          {tasks.filter(t => t.student_id === inspectingStudentId && getTaskScheduleBucket(t) !== "expired").length === 0 ? (
                            <p style={{ color: "#94a3b8", fontSize: "0.9rem" }}>لم يقم الطالب بإضافة مهام لليوم بعد.</p>
                          ) : (
                            tasks.filter(t => t.student_id === inspectingStudentId && getTaskScheduleBucket(t) !== "expired").map(t => (
                              <div key={t.id} style={{ background: "#0f172a", padding: "12px 16px", borderRadius: "10px", border: "1px solid #334155", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <div>
                                  <b style={{ color: "#fff" }}>{t.title}</b>
                                  <small style={{ display: "block", color: "#94a3b8" }}>المادة: {t.subject} · الوقت المسجل: <b>{formatDurationHoursMins(t.time_spent || 0)}</b></small>
                                </div>
                                <div style={{ textAlign: "left" }}>
                                  <span style={{ color: getTaskApprovedMinutes(t) > 0 ? "#34d399" : "#fbbf24", fontWeight: "bold", fontSize: "0.84rem" }}>
                                    {getTaskApprovedMinutes(t) > 0
                                      ? `✅ معتمد: ${formatDurationHoursMins(getTaskApprovedMinutes(t))}`
                                      : "⏳ غير معتمد بعد"}
                                  </span>
                                </div>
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
                    <h2 style={{ color: "#38bdf8", marginTop: 0 }}>مساعد المذاكرة الذكي</h2>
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
                      <button type="submit" className="primary" disabled={studentAiLoading} style={{ marginTop: "10px" }}>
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
                    <h2>اطلبي جدول من الدكتور</h2>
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
                      <button type="submit" className="primary" disabled={reqSending} style={{ marginTop: "8px" }}>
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
                          placeholder="مثال: 8 ساعات متاحة / 3 ساعات مسجلة اليوم"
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

                      <button type="submit" className="primary" disabled={docAiLoading} style={{ marginTop: "12px", background: "#0284c7" }}>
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

                    <div style={{ background: "#1e293b", border: "1px solid #334155", padding: "22px", borderRadius: "16px", marginBottom: "24px" }}>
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

                    <div style={{ background: "#1e293b", border: "1px solid #38bdf8", padding: "22px", borderRadius: "16px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "14px" }}>
                        <div>
                          <h3 style={{ color: "#38bdf8", margin: 0 }}>تسجيل إنجاز اليوم وخطة الغد وإرسالها للدكتور</h3>
                          <p style={{ margin: "4px 0 0", fontSize: "0.84rem", color: "#94a3b8" }}>
                            سجّل ما ذاكرته وحللته اليوم مع الكتب وعدد الأسئلة/الأجزاء، واكتب خطة بكرة بوضوح، ثم اضغط (إرسال تقرير اليوم للدكتور).
                          </p>
                        </div>
                        <button
                          type="button"
                          className="soft small"
                          style={{ background: "#0f172a", color: "#38bdf8", border: "1px solid #38bdf8" }}
                          onClick={importCompletedTasksIntoAchievement}
                        >
                          استيراد المهام المكتملة اليوم
                        </button>
                      </div>

                      <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "12px", padding: "14px", marginBottom: "16px" }}>
                        <div style={{ fontSize: "0.85rem", fontWeight: "bold", color: "#fbbf24", marginBottom: "8px" }}>
                          1. بيانات المنصة والمتابعة التلقائية
                        </div>
                        <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", fontSize: "0.84rem", color: "#cbd5e1", marginBottom: "10px" }}>
                          <span>⏱️ ساعات التركيز اليوم: <b>{formatDurationHoursMins(currentStudentFocusMinsToday)}</b></span>
                          <span>✅ المهام المكتملة: <b>{currentStudentCompletedTasksCount}</b></span>
                          <span>⭐ النقاط: <b>{totalPoints}</b></span>
                        </div>
                        <label style={{ fontSize: "0.82rem", color: "#94a3b8", display: "block" }}>
                          ملاحظات إضافية حول المنصة أو تأخر مادة هذا الأسبوع (اختياري)
                          <input
                            value={platformSyncNotes}
                            onChange={e => setPlatformSyncNotes(e.target.value)}
                            placeholder="مثال: لم أفتح الفقه أو البلاغة منذ 3 أيام / التايمر توقف 20 دقيقة"
                            style={{ marginTop: "4px", width: "100%", background: "#1e293b", color: "#fff", border: "1px solid #475569", borderRadius: "8px", padding: "8px 10px" }}
                          />
                        </label>
                      </div>

                      <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "12px", padding: "14px", marginBottom: "16px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                          <span style={{ fontSize: "0.88rem", fontWeight: "bold", color: "#34d399" }}>
                            2. [إنجاز اليوم] — المواد، الشغل، الكتب، وعدد الأسئلة/الأجزاء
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
                                background: "#1e293b",
                                padding: "10px",
                                borderRadius: "10px",
                                border: "1px solid #334155",
                                alignItems: "center"
                              }}
                            >
                              <select
                                value={row.subject}
                                onChange={e => updateAchievementRow(row.id, "subject", e.target.value)}
                                style={{ padding: "8px", borderRadius: "8px", background: "#0f172a", color: "#fff", border: "1px solid #475569", fontSize: "0.84rem" }}
                              >
                                {availableSubjects.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                              </select>

                              <select
                                value={row.activityType}
                                onChange={e => updateAchievementRow(row.id, "activityType", e.target.value)}
                                style={{ padding: "8px", borderRadius: "8px", background: "#0f172a", color: "#fff", border: "1px solid #475569", fontSize: "0.84rem" }}
                              >
                                {activityTypes.map(act => <option key={act} value={act}>{act}</option>)}
                              </select>

                              <input
                                value={row.sourceBook}
                                onChange={e => updateAchievementRow(row.id, "sourceBook", e.target.value)}
                                placeholder="الكتاب أو المصدر (مثال: كتاب الامتحان)"
                                style={{ padding: "8px", borderRadius: "8px", background: "#0f172a", color: "#fff", border: "1px solid #475569", fontSize: "0.84rem" }}
                              />

                              <input
                                value={row.completedCount}
                                onChange={e => updateAchievementRow(row.id, "completedCount", e.target.value)}
                                placeholder="عدد الأسئلة أو الأجزاء (مثال: 45 سؤال / وجهان)"
                                style={{ padding: "8px", borderRadius: "8px", background: "#0f172a", color: "#fff", border: "1px solid #475569", fontSize: "0.84rem" }}
                              />

                              {todayAchievementRows.length > 1 && (
                                <button
                                  type="button"
                                  className="danger small"
                                  onClick={() => removeAchievementRow(row.id)}
                                >
                                  حذف الصف
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "12px", padding: "14px", marginBottom: "16px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                          <span style={{ fontSize: "0.88rem", fontWeight: "bold", color: "#38bdf8" }}>
                            3. [خطة الغد] — المهام المخططة لغداً (استكمال أو مواد جديدة/مؤجلة)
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
                                background: "#1e293b",
                                padding: "10px",
                                borderRadius: "10px",
                                border: "1px solid #334155",
                                alignItems: "center"
                              }}
                            >
                              <select
                                value={row.subject}
                                onChange={e => updateTomorrowPlanRow(row.id, "subject", e.target.value)}
                                style={{ padding: "8px", borderRadius: "8px", background: "#0f172a", color: "#fff", border: "1px solid #475569", fontSize: "0.84rem" }}
                              >
                                {availableSubjects.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                              </select>

                              <input
                                value={row.sourceBook}
                                onChange={e => updateTomorrowPlanRow(row.id, "sourceBook", e.target.value)}
                                placeholder="الكتاب أو المصدر (اختياري)"
                                style={{ padding: "8px", borderRadius: "8px", background: "#0f172a", color: "#fff", border: "1px solid #475569", fontSize: "0.84rem" }}
                              />

                              <input
                                value={row.planDetails}
                                onChange={e => updateTomorrowPlanRow(row.id, "planDetails", e.target.value)}
                                placeholder="المطلوب تنفيذه غداً تحديداً"
                                style={{ padding: "8px", borderRadius: "8px", background: "#0f172a", color: "#fff", border: "1px solid #475569", fontSize: "0.84rem" }}
                              />

                              {tomorrowPlanRows.length > 1 && (
                                <button
                                  type="button"
                                  className="danger small"
                                  onClick={() => removeTomorrowPlanRow(row.id)}
                                >
                                  حذف الصف
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      <div style={{ background: "#0f172a", border: "1px solid #475569", borderRadius: "12px", padding: "14px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "10px" }}>
                          <b style={{ color: "#f8fafc", fontSize: "0.9rem" }}>معاينة تقرير اليوم وخطة الغد قبل الإرسال:</b>
                          <button
                            type="button"
                            className="primary small"
                            disabled={sendingDailyPayload}
                            style={{ background: "#10b981", color: "#ffffff", fontWeight: "bold", padding: "8px 16px" }}
                            onClick={sendStructuredDailyReportToDoctor}
                          >
                            {sendingDailyPayload ? "جارٍ الإرسال للدكتور..." : "📤 إرسال تقرير اليوم للدكتور"}
                          </button>
                        </div>
                        <pre
                          style={{
                            margin: 0,
                            whiteSpace: "pre-wrap",
                            lineHeight: "1.75",
                            fontSize: "0.84rem",
                            color: "#e2e8f0",
                            background: "#1e293b",
                            padding: "12px",
                            borderRadius: "8px",
                            fontFamily: "inherit"
                          }}
                        >
                          {aiCopyPayloadText}
                        </pre>
                      </div>
                    </div>
                  </section>
                )}

                {tab === "doctor_inbox" && isDoctor && (
                  <section className="card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "8px" }}>
                      <h2 style={{ margin: 0 }}>صندوق استفسارات وتقارير الطلاب (مع إمكانية الرد الفوري)</h2>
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
                    <p className="muted" style={{ marginBottom: "15px" }}>
                      بعد مراجعة التقرير أو الرد اضغط «✅ تمت المراجعة / إخفاء» لإزالته من القائمة النشطة وعدم تراكم الرسائل:
                    </p>
                    {(() => {
                      const visibleNotes = studentNotes.filter(n =>
                        showArchivedNotes ? true : !archivedNoteIds.includes(n.id)
                      );
                      if (visibleNotes.length === 0) {
                        return <Empty>لا توجد تقارير أو رسائل جديدة بانتظار المراجعة حالياً.</Empty>;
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
                                    <span style={{ color: "#059669", fontWeight: "bold", fontSize: "0.9rem" }}>{note.student?.full_name || "طالب"}</span>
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
                                    <label style={{ fontSize: "0.85rem", fontWeight: "bold" }}>اكتب ردك للطالب (سيصله في التنبيهات):</label>
                                    <textarea value={replyText} onChange={e => setReplyText(e.target.value)} placeholder="اكتب الرد هنا..." style={{ padding: "8px", borderRadius: "6px", border: "1px solid #cbd5e1" }} />
                                    <div style={{ display: "flex", gap: "8px" }}>
                                      <button
                                        type="button"
                                        className="primary small"
                                        onClick={async () => {
                                          await sendReplyToStudent(note.student_id, note.student?.full_name || "الطالب");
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

                {tab === "analytics_dashboard" && !isDoctor && (
                  <section className="card" style={{ marginTop: "18px" }}>
                    <h2>تقييم الأسبوع بتاعك</h2>
                    {(() => {
                      const todayDate = new Date(`${currentStudyDayKey}T12:00:00`);
                      const weekStartKey = getStudyDayKey(new Date(todayDate.getTime() - 6 * 86400000));
                      const weeklyFocusMinutes = getApprovedTimeTotals(weekStartKey, currentStudyDayKey)[session?.user?.id || ""]?.totalMins || 0;
                      const mySessions = liveSessions.filter(x => x.student_id === session?.user?.id && x.started_at && getStudyDayKey(x.started_at) >= weekStartKey && getStudyDayKey(x.started_at) <= currentStudyDayKey);
                      const myWeekTasks = tasks.filter(t => {
                        if (!(t.student_id === session?.user?.id || !t.student_id)) return false;
                        const day = (t.due_date || t.scheduled_day || (t.created_at ? getStudyDayKey(t.created_at) : "")).toString().slice(0,10);
                        return day >= weekStartKey && day <= currentStudyDayKey;
                      });
                      const doneTasks = myWeekTasks.filter(t => isTaskCompletedRow(t));
                      const reportCount = dailyReports.filter(r => r.study_day >= weekStartKey && r.study_day <= currentStudyDayKey).length;
                      const points = Number(leaderboard.find(x => x.student_id === session?.user?.id)?.total_points || 0);
                      const activeDays = new Set(mySessions.filter(x => getSessionApprovedMinutes(x) > 0).map(x => getStudyDayKey(x.started_at))).size;
                      const completion = myWeekTasks.length ? Math.round(doneTasks.length / myWeekTasks.length * 100) : 0;
                      return <>
                        <p className="muted">من {weekStartKey} لحد {currentStudyDayKey} · الأرقام دي من السجلات الموجودة على المنصة.</p>
                        <div className="stats">
                          <Stat label="وقت معتمد" value={formatDurationHoursMins(weeklyFocusMinutes)} />
                          <Stat label="إنجاز المهام" value={`${completion}%`} />
                          <Stat label="أيام فيها مذاكرة معتمدة" value={`${activeDays}/7`} />
                          <Stat label="تقارير اتبعتت" value={reportCount} />
                        </div>
                        <div className="notice">رصيد النقاط المسجل عندك: {points} نقطة. خدي بالك إن انتظامك بيتقاس بالمهام والتقارير والساعات المعتمدة مع بعض.</div>
                      </>;
                    })()}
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
                      <button type="submit" className="primary" style={{ marginTop: "8px" }}>احسب خطة الإنقاذ</button>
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
                    <h2>مهامي وخطتي ومؤقت المذاكرة (بلا حدود)</h2>
                    <form className="form inlineForm" onSubmit={createMyTask} style={{ marginBottom: "18px", background: "#faf9f5", padding: "15px", borderRadius: "12px" }}>
                      <h3>أضف مهمة جديدة</h3>
                      <label>عنوان المهمة<input value={myTaskTitle} onChange={e => setMyTaskTitle(e.target.value)} required placeholder="مثال: حفظ ورد القرآن / مذاكرة 3 فصول فيزياء" /></label>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px" }}>
                        <label>المادة
                          <select value={myTaskSubject} onChange={e => setMyTaskSubject(e.target.value)} style={{ padding: "8px", borderRadius: "6px", border: "1px solid #cbd5e1", width: "100%", marginTop: "4px" }}>
                            {availableSubjects.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                          </select>
                        </label>
                        <label>موعد المهمة
                          <select value={myTaskSchedule} onChange={e => setMyTaskSchedule(e.target.value as "today" | "tomorrow")} style={{ padding: "8px", borderRadius: "6px", border: "1px solid #cbd5e1", width: "100%", marginTop: "4px" }}>
                            <option value="today">مهام اليوم (من 5 الفجر)</option>
                            <option value="tomorrow">مهام غداً (تنتقل تلقائياً 5 الفجر)</option>
                          </select>
                        </label>
                      </div>
                      <button type="submit" className="primary" style={{ marginTop: "10px" }}>إضافة المهمة لقائمتي</button>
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
                      <Empty>لم تضف أي مهام بعد.</Empty>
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
                                    {availableSubjects.map(subOpt => <option key={subOpt} value={subOpt}>{subOpt}</option>)}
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
                                      {t.subject || "عام"} · مسجل على المهمة: <b>{formatDurationHoursMins(displayMinsForTask)}</b> ({formatClockFromSeconds(displaySecForTask)})
                                      {" · "}
                                      {getTaskApprovedMinutes(t) > 0 ? (
                                        <span style={{ color: "#059669", fontWeight: "bold" }}>
                                          معتمد من الدكتور: {formatDurationHoursMins(getTaskApprovedMinutes(t))}
                                        </span>
                                      ) : (
                                        <span style={{ color: "#d97706", fontWeight: "bold" }}>
                                          بانتظار اعتماد الدكتور للساعات
                                        </span>
                                      )}
                                    </small>
                                  </div>
                                  <span className="points">نقاط نهاية اليوم</span>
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
                    <h2>ابعت إثبات إنجازك وإرساله للدكتور</h2>
                    <p className="muted" style={{ marginBottom: "15px" }}>
                      بعد ما تخلص المهمة، اضغط إرسال للدكتور وهيظهر لك ابعت إثبات إنجازك لتصوير اللي ذاكرته وإرفاق صورته مع المهمة:
                    </p>
                    {tasks.filter(t => (t.student_id === session.user.id || !t.student_id) && getTaskScheduleBucket(t) !== "expired").map(t => {
                      const sub = mySub(t.id);
                      const proofUrl = sub ? proofSignedUrls[sub.id] : "";
                      return (
                        <div className="task" key={t.id}>
                          <div className="taskTop">
                            <div><b>{t.title}</b><small>{t.subject}</small></div>
                            <span className="points">نقاط نهاية اليوم</span>
                          </div>
                          {proofUrl && (
                            <div style={{ marginTop: "10px" }}>
                              <a href={proofUrl} target="_blank" rel="noreferrer" style={{ fontSize: "0.85rem", color: "#0284c7", fontWeight: "bold" }}>
                                عرض صورة ابعت إثبات إنجازك المرفوعة
                              </a>
                            </div>
                          )}
                          <div style={{ marginTop: "10px" }}>
                            {sub ? (
                              <span className={"status " + sub.status}>{sub.status === "approved" ? "معتمدة" : "قيد المراجعة"}</span>
                            ) : (
                              <button type="button" className="primary small" onClick={() => openProofModal(t)}>تم إنجازها (ابعت إثبات إنجازك وإرسال للدكتور)</button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </section>
                )}

                {tab === "live_room" && (
                  <>
                    <SectionGuideCard tabKey="live_room" onOpenTour={() => { setTourStepIdx(0); setTourModalOpen(true); }} />
                    <section className="card" style={{ border: "2px solid #10b981", marginBottom: "16px" }}>
                      <h2>من يذاكرون الآن في هذه اللحظة (الحالة النشطة)</h2>
                      <p className="muted" style={{ marginBottom: "15px" }}>هنا يظهر الطلاب الذين يشغلون مؤقت المذاكرة حالياً:</p>
                      {currentlyStudying.length === 0 ? (
                        <Empty>لا توجد جلسات مذاكرة نشطة حالياً. شغل مؤقت إحدى مهامك لتدخل قائمة النشطين الآن!</Empty>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          {currentlyStudying.map((st, i) => (
                            <div key={st.id || i} style={{ background: "#f0fdf4", border: "1px solid #10b981", padding: "12px 16px", borderRadius: "10px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                              <div>
                                <b style={{ color: "#065f46" }}>{st.name} (يذاكر الآن)</b>
                                <div style={{ fontSize: "0.85rem", color: "#334155", marginTop: "3px" }}>
                                  إجمالي مذاكرته اليوم: <b>{formatDurationHoursMins(st.totalDayMins)}</b> · الجلسة الحالية: {formatDurationHoursMins(st.currentSessionMins)}
                                </div>
                              </div>
                              <span style={{ background: "#10b981", color: "#fff", padding: "4px 12px", borderRadius: "20px", fontSize: "0.8rem", fontWeight: "bold" }}>
                                إجمالي اليوم: {formatDurationHoursMins(st.totalDayMins)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <section className="card" style={{ marginBottom: "16px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                        <h2 style={{ margin: 0 }}>سجل إنجازات وجلسات اليوم (من 5 الفجر)</h2>
                        <span style={{ background: "#eff6ff", color: "#1d4ed8", padding: "4px 12px", borderRadius: "20px", fontSize: "0.82rem", fontWeight: "bold" }}>
                          يوم المذاكرة: {currentStudyDayKey}
                        </span>
                      </div>
                      <p className="muted" style={{ marginBottom: "15px" }}>إجمالي وقت المذاكرة والتركيز لكل طالب منذ بداية اليوم الساعة 5:00 فجراً بالاسم والوقت الفعلي:</p>
                      {todayStats.length === 0 ? (
                        <Empty>مفيش حد سجل جلسات مذاكرة النهارده لسه.</Empty>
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
                                    {idx === 0 ? "🥇 الأول: " : `${idx + 1}. `}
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

                    {isDoctor && (
                      <section className="card" style={{ border: "2px solid #0284c7", background: "#f8fafc" }}>
                        <h3 style={{ marginTop: 0, color: "#0f172a" }}>اعتماد ساعات الجلسات المسجلة اليوم (حد أقصى 120 دقيقة للجلسة)</h3>
                        <p className="muted" style={{ marginBottom: "12px" }}>
                          الساعات المعتمدة فقط هي التي تُحسب في ترتيب اليوم والأوسمة.
                        </p>
                        {(() => {
                          const daySessions = liveSessions.filter(
                            (ls: any) =>
                              (ls.study_day || (ls.started_at ? getStudyDayKey(ls.started_at) : "")) === currentStudyDayKey &&
                              (Number(ls.focus_minutes) || 0) > 0
                          );
                          if (daySessions.length === 0) {
                            return <Empty>لا توجد جلسات مسجلة اليوم بانتظار الاعتماد.</Empty>;
                          }
                          return (
                            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                              {daySessions.slice(0, 20).map((ls: any, idx: number) => {
                                const rawM = Number(ls.focus_minutes) || 0;
                                const cappedM = Math.min(MAX_SINGLE_SESSION_MINUTES, rawM);
                                const approvedM = getSessionApprovedMinutes(ls);
                                const isDoneApproved = approvedM > 0;
                                return (
                                  <div key={ls.id || idx} className="listrow" style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "10px 14px", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                                    <div>
                                      <b>{ls.student?.full_name || "طالبة"}</b>
                                      <small style={{ display: "block", color: "#475569" }}>
                                        {ls.session_note || ls.subject || "جلسة مهمة"} · المسجل: {formatDurationHoursMins(rawM)} (الحد المسموح: {formatDurationHoursMins(cappedM)})
                                      </small>
                                    </div>
                                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                                      <span className="points">
                                        {isDoneApproved ? `معتمد: ${formatDurationHoursMins(approvedM)}` : "بانتظار الاعتماد"}
                                      </span>
                                      <button
                                        type="button"
                                        className="primary small"
                                        style={{ background: "#10b981", color: "#fff" }}
                                        disabled={approvingSessionId === ls.id}
                                        onClick={() => void handleDoctorApproveSession(ls, cappedM)}
                                      >
                                        {approvingSessionId === ls.id ? "جارٍ..." : isDoneApproved ? "تأكيد الاعتماد" : "اعتماد الساعات"}
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })()}
                      </section>
                    )}
                  </>
                )}

                {tab === "discussions" && (
                  <>
                    <SectionGuideCard tabKey="discussions" onOpenTour={() => { setTourStepIdx(0); setTourModalOpen(true); }} />
                    <section className="card">
                      <h2>منتدى وجروب المناقشات وتبادل الخبرات</h2>
                      <p className="muted" style={{ marginBottom: "15px" }}>مكان مخصص لطرح الأسئلة، الأفكار، ومناقشة مسائل المواد الدراسية مع الدكتور والزملاء.</p>
                      <form className="form" onSubmit={addDiscussion} style={{ marginBottom: "20px", background: "#faf9f5", padding: "15px", borderRadius: "12px" }}>
                        <h3>طرح موضوع أو سؤال جديد للمناقشة</h3>
                        <label>عنوان الموضوع أو السؤال<input value={newDiscTitle} onChange={e => setNewDiscTitle(e.target.value)} required placeholder="مثال: استفسار في مسألة كيمياء أو شرح فقه" /></label>
                        <label>التفاصيل<textarea value={newDiscBody} onChange={e => setNewDiscBody(e.target.value)} placeholder="اكتب تفاصيل سؤالك أو موضوعك هنا ليراه الزملاء والدكتور..." /></label>
                        <button type="submit" className="primary small" style={{ marginTop: "5px" }}>نشر في جروب المناقشة</button>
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
                  </>
                )}

                {tab === "reports" && !isDoctor && (
                  <section className="card">
                    <h2>تقاريري وإنجازاتك</h2>
                    {studentReports.length === 0 ? (
                      <Empty>لا توجد تقارير مسجلة بعد. كلمي الدكتور للمزيد من التوجيهات.</Empty>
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

                {tab === "doctor_chat" && !isDoctor && (
                  <section className="card">
                    <h2>كلمي الدكتور / اسأل الدكتور</h2>
                    <p className="muted" style={{ marginBottom: "15px" }}>أسئلتك واستفساراتك هنا خاصة وترسل بشكل مباشر إلى الدكتور ليطلع عليها ويرد عليك.</p>
                    <form className="form" onSubmit={sendDoctorMessage} style={{ marginBottom: "20px", background: "#faf9f5", padding: "15px", borderRadius: "12px" }}>
                      <h3>إرسال رسالة أو استفسار خاص للدكتور</h3>
                      <label>عنوان الرسالة أو السؤال<input value={doctorMsgTitle} onChange={e => setDoctorMsgTitle(e.target.value)} required placeholder="مثال: استفسار بخصوص جدول المذاكرة اليوم" /></label>
                      <label>تفاصيل الرسالة<textarea value={doctorMsgBody} onChange={e => setDoctorMsgBody(e.target.value)} placeholder="اكتب سؤالك أو استفسارك هنا وسيطلع عليه الدكتور..." /></label>
                      <button type="submit" className="primary small" style={{ marginTop: "5px" }}>إرسال للدكتور</button>
                    </form>
                  </section>
                )}

                {tab === "competitions" && (
                  <>
                    <SectionGuideCard tabKey="competitions" onOpenTour={() => { setTourStepIdx(0); setTourModalOpen(true); }} />
                    <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
                      <section className="card" style={{ border: "2px solid #f59e0b", background: "#fffbeb" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                          <h2 style={{ margin: 0, color: "#92400e" }}>🏅 إنجاز اليوم وأوسمة التكريم (يتجدد كل يوم 5 الفجر)</h2>
                          <span style={{ background: "#fef3c7", color: "#92400e", padding: "4px 12px", borderRadius: "20px", fontSize: "0.82rem", fontWeight: "bold" }}>
                            يوم المذاكرة: {currentStudyDayKey}
                          </span>
                        </div>
                        <p className="muted" style={{ marginBottom: "12px" }}>
                          يُحسب من الساعة 5:00 فجراً ويتجدد تلقائياً كل يوم الساعة 5:00 فجراً لتكريم أكثر بطل التزاماً اليوم.
                        </p>

                        {pinnedDayHonoreeId && (
                          <div style={{ background: "#fef3c7", border: "1px solid #d97706", borderRadius: "12px", padding: "12px 16px", marginBottom: "14px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                            <div>
                              <b style={{ color: "#78350f" }}>🎖️ وسام تكريم اليوم المثبت من الدكتور: {pinnedHonoreeName}</b>
                              <small style={{ display: "block", color: "#92400e" }}>تكريم رسمي ليوم المذاكرة {currentStudyDayKey}</small>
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
                              تثبيت وسام تكريم اليوم لطالب معين:
                            </b>
                            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
                              <select
                                value={pinnedDayHonoreeId}
                                onChange={e => setPinnedDayHonoreeId(e.target.value)}
                                style={{ padding: "8px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", minWidth: "220px", background: "#fff" }}
                              >
                                <option value="">-- اختر الطالب المكرّم اليوم --</option>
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
                                {honoringStudentId ? "جارٍ التثبيت..." : "تثبيت وسام تكريم اليوم لهذا الطالب"}
                              </button>
                            </div>
                          </div>
                        )}

                        {dailyHonorStats.length === 0 ? (
                          <Empty>لم يسجل أحد وقت مذاكرة في يوم المذاكرة الحالي بعد — ابدأوا من 5 الفجر وكونوا أول الأبطال!</Empty>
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
                                    {isPinned ? "🎖️ وسام الدكتور المثبت: " : idx === 0 ? "🥇 بطل اليوم: " : idx === 1 ? "🥈 المركز الثاني: " : idx === 2 ? "🥉 المركز الثالث: " : "⭐ بطل ملتزم: "}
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
                          <h2>🏆 إنجاز الأسبوع (لوحده)</h2>
                          <p className="muted" style={{ marginBottom: "12px", fontSize: "0.85rem" }}>إجمالي وقت التركيز خلال آخر 7 أيام.</p>
                          {weeklyHonorStats.length === 0 ? (
                            <Empty>لا توجد إنجازات أسبوعية مسجلة بعد.</Empty>
                          ) : (
                            weeklyHonorStats.map(([uid, info], idx) => (
                              <div className="listrow" key={uid}>
                                <div><b>{idx === 0 ? "🏆 بطل الأسبوع: " : "متميز: "} {info.name}</b></div>
                                <span className="points">{formatDurationHoursMins(info.totalMins)}</span>
                              </div>
                            ))
                          )}
                        </section>

                        <section className="card" style={{ borderRight: "4px solid #10b981" }}>
                          <h2>🗓️ إنجاز الشهر (لوحده)</h2>
                          <p className="muted" style={{ marginBottom: "12px", fontSize: "0.85rem" }}>إجمالي وقت التركيز خلال الشهر الحالي.</p>
                          {monthlyHonorStats.length === 0 ? (
                            <Empty>لا توجد إنجازات شهرية مسجلة بعد.</Empty>
                          ) : (
                            monthlyHonorStats.map(([uid, info], idx) => (
                              <div className="listrow" key={uid}>
                                <div><b>{idx === 0 ? "👑 بطل الشهر: " : "مثابر: "} {info.name}</b></div>
                                <span className="points">{formatDurationHoursMins(info.totalMins)}</span>
                              </div>
                            ))
                          )}
                        </section>
                      </div>

                      <section className="card">
                        <h2>🌟 لوحة الشرف العامة (إجمالي النقاط)</h2>
                        {leaderboard.length === 0 ? (
                          <Empty>لا توجد نقاط مسجلة بعد.</Empty>
                        ) : (
                          leaderboard.map((l, idx) => {
                            const displayName =
                              l.student_name ||
                              l.full_name ||
                              l.name ||
                              members.find(m => m.student_id === l.student_id)?.student?.full_name ||
                              "طالب";
                            const rankLabel =
                              idx === 0
                                ? "🥇 الأول: "
                                : idx === 1
                                ? "🥈 الثاني: "
                                : idx === 2
                                ? "🥉 الثالث: "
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
                  </>
                )}

                {tab === "notifications" && !isDoctor && (
                  <section className="card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "14px" }}>
                      <h2 style={{ margin: 0 }}>التنبيهات ورسائل التشجيع وردود الدكتور</h2>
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
                    <h2>حسابي</h2>
                    <p><b>الاسم:</b> {profile.full_name}</p>
                    <p><b>المستوى الحالي:</b> {levelInfo.title}</p>
                    <p><b>إجمالي النقاط:</b> {totalPoints} نقطة</p>
                  </section>
                )}

                {tab === "ibadah" && !isDoctor && (
                  <section className="card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "12px" }}>
                      <h2 style={{ margin: 0 }}>وردي وعبادتي اليومي والأذكار (+10 نقاط لكل عبادة)</h2>
                      <button type="button" className="soft small" onClick={resetTodayIbadah}>
                        🔄 تحديث وردي وعبادتي لليوم الجديد
                      </button>
                    </div>

                    <div style={{ background: "#0f172a", border: "1px solid #10b981", borderRadius: "14px", padding: "16px", marginBottom: "18px", color: "#f8fafc" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                        <h3 style={{ margin: 0, color: "#34d399" }}>📖 متابعة ورد القرآن اليومي التلقائية</h3>
                        <span style={{ background: "rgba(16, 185, 129, 0.15)", color: "#34d399", padding: "4px 12px", borderRadius: "20px", fontSize: "0.8rem", fontWeight: "bold" }}>
                          الخطوة رقم: {quranTracker.stepIndex + 1}
                        </span>
                      </div>

                      <p style={{ margin: "0 0 6px", fontSize: "0.95rem" }}>
                        <b>وردك الحالي:</b> <span style={{ color: "#fbbf24" }}>{todayWirdLabel}</span>
                      </p>
                      <p style={{ margin: "0 0 12px", fontSize: "0.85rem", color: "#94a3b8" }}>
                        <b>الورد التالي بعد إتمامه:</b> {nextDayWirdLabel}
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
                        ☀️ عرض صورة أذكار الصباح
                      </button>
                      <button type="button" className="soft small" onClick={() => setAzkarModalType("masaa")}>
                        🌙 عرض صورة أذكار المساء
                      </button>
                    </div>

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
                          <div key={item.key} onClick={() => toggleIbadahKey(item.key as any)} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#101b36", padding: "14px 16px", borderRadius: "10px", cursor: "pointer", border: done ? "1px solid #10b981" : "1px solid #334155" }}>
                            <span style={done ? { textDecoration: "line-through", color: "#94a3b8" } : { fontWeight: "bold", color: "#ffffff" }}>{item.label}</span>
                            <input type="checkbox" checked={done} onChange={() => toggleIbadahKey(item.key as any)} style={{ width: "20px", height: "20px", accentColor: "#10b981", cursor: "pointer" }} />
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {tab === "competitions" && !isDoctor && (
                  <section className="card" style={{ marginTop: "18px" }}>
                    <h2>شهادات إنجازك</h2>
                    <p className="muted">اطبعي شهادة تقدير باسمك لما تحققي إنجاز يستاهل الاحتفاظ بيه.</p>
                    <div className="actions">
                      {challenge100Stats.myMins >= challenge100Stats.targetMinutes && <button type="button" className="primary" onClick={() => printAchievementCertificate("إتمام تحدي 100 ساعة خلال 12 يومًا")}>طباعة شهادة تحدي الـ100 ساعة</button>}
                      {unlockedBadges.some(b => b.earned) && <button type="button" className="soft" onClick={() => printAchievementCertificate(`الحصول على ${unlockedBadges.filter(b => b.earned).map(b => b.title).join("، ")}`)}>طباعة شهادة إنجازاتك</button>}
                    </div>
                    {!unlockedBadges.some(b => b.earned) && challenge100Stats.myMins < challenge100Stats.targetMinutes && <p className="muted">لما تحققي أول إنجاز أو شارة، هتظهر لكِ إمكانية طباعة الشهادة هنا.</p>}
                  </section>
                )}

                {tab === "competitions" && !isDoctor && (
                  <section className="card" style={{ marginTop: "18px" }}>
                    <h2>سجل نقاطك بالتفصيل</h2>
                    <p className="muted">كل نقطة بتظهر بسببها ووقت تسجيلها، سواء كانت مكافأة أو خصم.</p>
                    {pointsHistory.length === 0 ? <Empty>لسه مفيش نقاط مسجلة في السجل.</Empty> : pointsHistory.map(point => <div key={point.id} className="listrow">
                      <div><b style={{ color: point.points >= 0 ? "#15803d" : "#b91c1c" }}>{point.points > 0 ? "+" : ""}{point.points} نقطة</b><small>{point.reason || "تعديل نقاط"}</small></div>
                      <small>{new Date(point.created_at).toLocaleDateString("ar-EG", { timeZone: "Africa/Cairo" })}</small>
                    </div>)}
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
                          <button type="button" className="danger small" onClick={() => requestRemoveStudentFromCamp(m.id, m.student_id, m.student?.full_name || "طالب")}>إزالة</button>
                        </div>
                      </div>
                    ))}
                  </section>
                )}

                {tab === "daily_report" && isDoctor && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <h2 style={{ color: "#38bdf8", marginTop: 0 }}>إرسال تقرير إنجاز اليوم للطالب 📋</h2>
                    <p style={{ color: "#94a3b8", fontSize: "0.9rem", marginBottom: "18px" }}>
                      اختر الطالبة وسيتم تجهيز تقرير إنجازها تلقائياً من واقع مهامها وساعات تركيزها اليوم مع إمكانية إضافة نقاط أو رسالة تشجيع مخصصة.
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
                        نقاط اليوم (اختياري — لو تركته فارغاً يُحسب رصيدها الحالي تلقائياً)
                        <input
                          type="number"
                          value={achPointsInput}
                          onChange={e => setAchPointsInput(e.target.value)}
                          placeholder="مثال: 50"
                          style={{ marginTop: "4px" }}
                        />
                      </label>

                      <label style={{ color: "#cbd5e1", marginTop: "10px" }}>
                        رسالة تشجيع أو ملاحظة من الدكتور (اختياري — تُكتب رسالة تلقائية مناسبة إذا تُرك فارغاً)
                        <textarea
                          rows={3}
                          value={achDoctorNote}
                          onChange={e => setAchDoctorNote(e.target.value)}
                          placeholder="اكتب كلمة تشجيع أو توجيه للطالبة..."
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
                              معاينة التقرير التلقائي:
                            </div>
                            <pre style={{ margin: 0, whiteSpace: "pre-wrap", fontSize: "0.86rem", color: "#e2e8f0", lineHeight: "1.75", fontFamily: "inherit" }}>
                              {preview.body}
                            </pre>
                          </div>
                        );
                      })()}

                      <button type="submit" className="primary" disabled={achSending || !achStudentId} style={{ marginTop: "14px", background: "#10b981", color: "#fff" }}>
                        {achSending ? "جارٍ الإرسال..." : "إرسال تقرير الإنجاز للطالبة"}
                      </button>
                    </form>
                  </section>
                )}

                {tab === "reviews" && isDoctor && (
                  <section className="card">
                    <h2>مراجعة الإثباتات والإنجازات وإثباتات المذاكرة</h2>
                    {submissions.length === 0 ? <Empty>لا توجد إنجازات للمراجعة حالياً.</Empty> : submissions.map(s => {
                      const proofImg = proofSignedUrls[s.id] || "";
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
                                  alt="ابعت إثبات إنجازك"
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
                          ⚡ التحدي الخاص (100 ساعة في 12 يوماً)
                        </span>
                        <h2 style={{ margin: "6px 0 2px", color: "#ffffff", fontSize: "1.35rem" }}>تحدي كسر حاجز الـ 100 ساعة</h2>
                        <p style={{ margin: 0, color: "#94a3b8", fontSize: "0.86rem" }}>
                          بداية الدورة: <b>{challenge100StartKey}</b> · اليوم <b>{challenge100Stats.elapsedDays}</b> من <b>{challenge100Stats.totalDays}</b> (متبقي {challenge100Stats.remainingDays} أيام)
                        </p>
                      </div>
                      {isDoctor && (
                        <button type="button" className="soft small" onClick={handleReset100ChallengeWindow}>
                          بدء دورة 12 يوماً جديدة من اليوم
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
                          <span>المتبقي لك للوصول إلى 100 ساعة: <b>{challenge100Stats.myRemainingHours} ساعة</b></span>
                          <span>المستهدف حتى اليوم {challenge100Stats.elapsedDays}: <b>{challenge100Stats.expectedHoursByToday} ساعة</b> ({challenge100Stats.onTrack ? "✅ ضمن المسار" : "⚡ محتاج دفعة إضافية"})</span>
                        </div>
                      </div>
                    )}

                    <div style={{ background: "linear-gradient(135deg, #451a03, #1e293b)", border: "1px solid #f59e0b", borderRadius: "14px", padding: "16px", marginBottom: "20px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                        <div>
                          <b style={{ color: "#fbbf24", fontSize: "1rem" }}>👑 وسام كاسر حاجز الـ 100 ساعة الأول</b>
                          <p style={{ margin: "4px 0 0", fontSize: "0.86rem", color: "#fde68a" }}>
                            {challenge100Stats.breakerName
                              ? `الحاصل على الوسام: ${challenge100Stats.breakerName}`
                              : "لم يكسر أحد حاجز الـ 100 ساعة في هذه الدورة بعد — الفرصة مفتوحة لأول من يصل!"}
                          </p>
                        </div>
                        {isDoctor && (
                          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                            <select
                              value={firstBreakerStudentId}
                              onChange={e => handleSetFirstBreaker(e.target.value)}
                              style={{ padding: "7px 10px", borderRadius: "8px", background: "#0f172a", color: "#fff", border: "1px solid #f59e0b", fontSize: "0.84rem" }}
                            >
                              <option value="">-- تحديد أول كاسر للـ 100 ساعة --</option>
                              {members.filter(m => m.status === "active").map(m => (
                                <option key={m.student_id} value={m.student_id}>
                                  {m.student?.full_name || m.student_id}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    </div>

                    <h3 style={{ color: "#38bdf8", marginTop: 0, marginBottom: "12px" }}>ترتيب المتنافسين في تحدي الـ 100 ساعة:</h3>
                    {challenge100Stats.ranked.length === 0 ? (
                      <Empty>لا توجد ساعات مسجلة في دورة التحدي الحالية بعد.</Empty>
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
                                  {row.reached100 && !isBreaker && (
                                    <span style={{ marginRight: "8px", background: "rgba(52, 211, 153, 0.2)", color: "#34d399", padding: "2px 8px", borderRadius: "12px", fontSize: "0.75rem", fontWeight: "bold" }}>
                                      ⚡ تجاوز 100 ساعة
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

                {tab === "badges_hall" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
                    <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                      <h2 style={{ color: "#fbbf24", marginTop: 0 }}>🏅 قاعة الشارات والألقاب</h2>
                      <p style={{ color: "#94a3b8", fontSize: "0.88rem", marginBottom: "16px" }}>
                        اختر اللقب الذي يظهر في ملفك وتشجع على فتح شارات التميز والالتزام.
                      </p>

                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "14px", marginBottom: "18px" }}>
                        {unlockedBadges.map(b => {
                          const activeTitle = selectedBadgeTitle === b.title;
                          return (
                            <div key={b.id} style={{ background: "#1e293b", border: activeTitle ? "2px solid #fbbf24" : b.earned ? "1px solid #10b981" : "1px solid #334155", borderRadius: "14px", padding: "16px" }}>
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                                <span style={{ fontSize: "1.6rem" }}>{b.icon}</span>
                                <span style={{ fontSize: "0.75rem", fontWeight: "bold", padding: "2px 8px", borderRadius: "12px", background: b.earned ? "rgba(16, 185, 129, 0.2)" : "rgba(148, 163, 184, 0.15)", color: b.earned ? "#34d399" : "#94a3b8" }}>
                                  {b.earned ? "مفتوحة" : "قيد التحقيق"}
                                </span>
                              </div>
                              <b style={{ color: "#ffffff", display: "block", marginBottom: "4px" }}>{b.title}</b>
                              <p style={{ margin: "0 0 12px", fontSize: "0.8rem", color: "#94a3b8", lineHeight: "1.5" }}>{b.subtitle}</p>
                              <button
                                type="button"
                                className={activeTitle ? "primary small" : "soft small"}
                                style={{ width: "100%" }}
                                onClick={() => handleSelectBadge(b.title)}
                              >
                                {activeTitle ? "✓ اللقب المفعّل حالياً" : "تفعيل هذا اللقب"}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </section>

                    <section className="card" style={{ background: "#1e293b", color: "#f8fafc", border: "1px solid #475569", borderRadius: "20px", padding: "24px" }}>
                      <h2 style={{ color: "#38bdf8", marginTop: 0 }}>🪑 كرسي الاعتراف الدراسي</h2>
                      <p style={{ color: "#cbd5e1", fontSize: "0.88rem", marginBottom: "16px" }}>
                        صارح نفسك وفريقك بما أنجزته اليوم وما عطّلك أو تحتاج فيه مساعدة، وحدد هدف الغد بوضوح.
                      </p>

                      {!isDoctor && (
                        <form onSubmit={handleAddConfession} className="form" style={{ background: "#0f172a", padding: "16px", borderRadius: "12px", marginBottom: "18px" }}>
                          <label style={{ color: "#cbd5e1" }}>
                            إيه اللي أنجزته النهارده؟
                            <input
                              value={confessionInput}
                              onChange={e => setConfessionInput(e.target.value)}
                              placeholder="مثال: خلصت ورد القرآن وحليت 30 سؤال فيزياء..."
                              style={{ marginTop: "4px" }}
                            />
                          </label>
                          <label style={{ color: "#cbd5e1" }}>
                            إيه اللي عطّلك أو ضيع وقتك النهارده؟
                            <input
                              value={confessionBlocked}
                              onChange={e => setConfessionBlocked(e.target.value)}
                              placeholder="مثال: تأخرت في النوم أو تشتت في جزئية معينة..."
                              style={{ marginTop: "4px" }}
                            />
                          </label>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px" }}>
                            <label style={{ color: "#cbd5e1" }}>
                              مادة محتاجة دعم أو تركيز
                              <select
                                value={confessionHelpSubject}
                                onChange={e => setConfessionHelpSubject(e.target.value)}
                                style={{ display: "block", width: "100%", marginTop: "4px", padding: "8px", borderRadius: "8px", background: "#1e293b", color: "#fff", border: "1px solid #475569" }}
                              >
                                {availableSubjects.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                              </select>
                            </label>
                            <label style={{ color: "#cbd5e1" }}>
                              هدفك الأساسي لبكرة
                              <input
                                value={confessionTomorrowGoal}
                                onChange={e => setConfessionTomorrowGoal(e.target.value)}
                                placeholder="مثال: إنهاء الدرس الثاني وحل تدريباته"
                                style={{ marginTop: "4px" }}
                              />
                            </label>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginTop: "8px" }}>
                            <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.84rem", color: "#cbd5e1", cursor: "pointer" }}>
                              <input
                                type="checkbox"
                                checked={confessionAnon}
                                onChange={e => setConfessionAnon(e.target.checked)}
                              />
                              نشر بدون إظهار اسمي (مجهول)
                            </label>
                            <button type="submit" className="primary small">نشر في كرسي الاعتراف</button>
                          </div>
                        </form>
                      )}

                      {confessionsList.length === 0 ? (
                        <Empty>لا توجد اعترافات مسجلة بعد — كن أول من يشارك بصدق ووضوح.</Empty>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          {confessionsList.map(item => (
                            <div key={item.id} style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "12px", padding: "14px" }}>
                              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px", fontSize: "0.82rem", color: "#94a3b8" }}>
                                <b style={{ color: "#38bdf8" }}>{item.author}</b>
                                <span>{item.dayKey}</span>
                              </div>
                              <div style={{ whiteSpace: "pre-wrap", fontSize: "0.88rem", color: "#f1f5f9", lineHeight: "1.7" }}>{item.text}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>
                )}

                {tab === "announcements" && isDoctor && (
                  <section className="card">
                    <h2>الإعلانات المنشورة</h2>
                    {announcements.length === 0 ? <Empty>لا توجد إعلانات.</Empty> : announcements.map(a => (
                      <div key={a.id} className="task"><b>{a.title}</b><p>{a.body}</p></div>
                    ))}
                  </section>
                )}
              </>
            )}
          </section>
        </>
      )}

      {proofTask && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.72)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 9999
          }}
        >
          <div
            style={{
              background: "#ffffff",
              color: "#0f172a",
              width: "100%",
              maxWidth: "460px",
              borderRadius: "16px",
              padding: "22px",
              boxShadow: "0 20px 35px rgba(0, 0, 0, 0.35)"
            }}
          >
            <h3 style={{ margin: "0 0 8px", color: "#0f172a" }}>ابعت إثبات إنجازك: {proofTask.title}</h3>
            <p style={{ margin: "0 0 14px", fontSize: "0.88rem", color: "#475569", lineHeight: "1.6" }}>
              ارفع صورة للي ذاكرته أو حليته كإثبات إنجاز قبل إرسال المهمة للدكتور (رفع الصورة إجباري).
            </p>

            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleProofFileSelect}
              style={{ display: "block", width: "100%", marginBottom: "14px", fontSize: "0.88rem" }}
            />

            {proofPreview && (
              <div style={{ marginBottom: "14px", textAlign: "center" }}>
                <img
                  src={proofPreview}
                  alt="معاينة صورة الإثبات"
                  style={{ maxWidth: "100%", maxHeight: "220px", borderRadius: "10px", border: "1px solid #cbd5e1", objectFit: "contain" }}
                />
              </div>
            )}

            <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button type="button" className="soft small" disabled={proofSubmitting} onClick={closeProofModal}>
                إلغاء
              </button>
              <button
                type="button"
                className="primary small"
                disabled={!proofFile || proofSubmitting}
                onClick={confirmProofAndSubmitTask}
              >
                {proofSubmitting ? "جارٍ رفع الصورة والإرسال..." : "تأكيد وإرسال للدكتور"}
              </button>
            </div>
          </div>
        </div>
      )}

      {azkarModalType && (
        <div
          onClick={() => setAzkarModalType(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.78)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 9999
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: "#ffffff",
              color: "#0f172a",
              width: "100%",
              maxWidth: "480px",
              borderRadius: "16px",
              padding: "22px",
              boxShadow: "0 20px 35px rgba(0, 0, 0, 0.35)"
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
              <h3 style={{ margin: 0, color: "#0f172a" }}>
                {azkarModalType === "sabah" ? "☀️ أذكار الصباح" : "🌙 أذكار المساء"}
              </h3>
              <button type="button" className="soft small" onClick={() => setAzkarModalType(null)}>إغلاق</button>
            </div>

            <div
              style={{
                background: azkarModalType === "sabah"
                  ? "linear-gradient(135deg, #fef3c7, #fde68a)"
                  : "linear-gradient(135deg, #e0e7ff, #c7d2fe)",
                border: "1px solid #cbd5e1",
                borderRadius: "14px",
                padding: "18px",
                marginBottom: "16px",
                lineHeight: "1.9",
                fontSize: "0.95rem",
                color: "#0f172a"
              }}
            >
              <div style={{ fontWeight: "bold", marginBottom: "8px", fontSize: "1rem" }}>
                {azkarModalType === "sabah" ? "حصن المسلم — أذكار الصباح" : "حصن المسلم — أذكار المساء"}
              </div>
              <div>• آية الكرسي، والإخلاص والمعوذات (3 مرات).</div>
              <div>• أصبحنا وأصبح الملك لله، والحمد لله، لا إله إلا الله وحده لا شريك له.</div>
              <div>• اللهم بك أصبحنا وبك أمسينا وبك نحيا وبك نموت وإليك النشور.</div>
              <div>• سيد الاستغفار، ورضيت بالله رباً وبالإسلام ديناً وبمحمد ﷺ نبياً.</div>
              <div>• سبحان الله وبحمده (100 مرة).</div>
            </div>

            <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button type="button" className="soft small" onClick={() => setAzkarModalType(null)}>
                إغلاق
              </button>
              <button
                type="button"
                className="primary small"
                onClick={() => completeAzkarFromModal(azkarModalType)}
              >
                {azkarModalType === "sabah" ? "تم قراءة أذكار الصباح (+10 نقاط)" : "تم قراءة أذكار المساء (+10 نقاط)"}
              </button>
            </div>
          </div>
        </div>
      )}

      {tourModalOpen && (
        <div
          onClick={() => setTourModalOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.8)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 10000
          }}
        >
          {(() => {
            const steps = [
              {
                badge: "1 / 4 · البداية الصح",
                title: "إزاي تبدأي يومك وتضيفي مهامك؟",
                body: "ادخلي على (مهامي وخطتي) أو (لوحة إنجاز المواد)، اكتبي المهمة والمادة والموعد (اليوم أو غداً)، وشغلي المؤقت الخاص بالمهمة نفسها عشان وقتك يتحسب بدقة. المؤقت بيقفل تلقائي بعد 120 دقيقة عشان محدش يسيبه مفتوح بالغلط.",
                ctaLabel: "افتح مهامي وخطتي",
                ctaTab: "tasks"
              },
              {
                badge: "2 / 4 · الساعات والإثبات",
                title: "إزاي الساعات بتتحسب وتعتمد من الدكتور؟",
                body: "بعد ما تخلصي مذاكرة المهمة وتوقفي المؤقت، روحي على (ابعت إثبات إنجازك) وارفعي صورة واضحة للي ذاكرتيه أو حليته. الدكتور بيراجع الإثبات وبيعتمد الساعات عشان تدخل في ترتيب اليوم والأوسمة.",
                ctaLabel: "افتح ابعت إثبات إنجازك",
                ctaTab: "submission"
              },
              {
                badge: "3 / 4 · العبادات والورد",
                title: "إزاي تتابعي صلاتك وأذكارك وورد القرآن؟",
                body: "في (وردي وعبادتي) بتسجلي صلواتك الخمس، أذكار الصباح والمساء، وورد القرآن اللي بيتحدث تلقائياً خطوة بخطوة، وبتجمعي نقاط البركة من غير أي لخبطة مع ساعات المذاكرة.",
                ctaLabel: "افتح وردي وعبادتي",
                ctaTab: "ibadah"
              },
              {
                badge: "4 / 4 · الكلمي الدكتور",
                title: "إمتى وإزاي توصلي للدكتور؟",
                body: "لو عندك سؤال خاص أو مشكلة: استخدمي (كلمي الدكتور). لو عايزة جدول أسبوعي منظم: استخدمي (اطلبي جدول من الدكتور). ولو عايزة تبعتي إنجاز اليوم وخطة بكرة: كمليهم في (تقرير الأداء) واضغطي إرسال تقرير اليوم للدكتور.",
                ctaLabel: "افتح كلمي الدكتور",
                ctaTab: "doctor_chat"
              }
            ];
            const currentStep = steps[Math.min(tourStepIdx, steps.length - 1)];
            return (
              <div
                onClick={e => e.stopPropagation()}
                style={{
                  background: "#ffffff",
                  color: "#0f172a",
                  width: "100%",
                  maxWidth: "520px",
                  borderRadius: "18px",
                  padding: "24px",
                  boxShadow: "0 24px 45px rgba(0, 0, 0, 0.4)"
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
                  <span style={{ background: "#e0f2fe", color: "#0369a1", padding: "4px 12px", borderRadius: "20px", fontSize: "0.8rem", fontWeight: "bold" }}>
                    {currentStep.badge}
                  </span>
                  <button type="button" className="soft small" onClick={() => setTourModalOpen(false)}>إغلاق</button>
                </div>
                <h3 style={{ margin: "0 0 10px", fontSize: "1.2rem", color: "#0f172a" }}>{currentStep.title}</h3>
                <p style={{ margin: "0 0 18px", fontSize: "0.95rem", color: "#334155", lineHeight: "1.8" }}>
                  {currentStep.body}
                </p>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      type="button"
                      className="soft small"
                      disabled={tourStepIdx === 0}
                      onClick={() => setTourStepIdx(i => Math.max(0, i - 1))}
                    >
                      السابق
                    </button>
                    {tourStepIdx < steps.length - 1 ? (
                      <button
                        type="button"
                        className="primary small"
                        onClick={() => setTourStepIdx(i => Math.min(steps.length - 1, i + 1))}
                      >
                        التالي
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="primary small"
                        onClick={() => setTourModalOpen(false)}
                      >
                        فهمت وابدأ الآن
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    className="soft small"
                    style={{ background: "#0f172a", color: "#fff" }}
                    onClick={() => { setTab(currentStep.ctaTab); setTourModalOpen(false); }}
                  >
                    {currentStep.ctaLabel}
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {confirmState && (
        <div
          onClick={() => !confirmBusy && setConfirmState(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.75)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 10000
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: "#ffffff",
              color: "#0f172a",
              width: "100%",
              maxWidth: "420px",
              borderRadius: "16px",
              padding: "22px",
              boxShadow: "0 20px 35px rgba(0, 0, 0, 0.35)"
            }}
          >
            <h3 style={{ margin: "0 0 8px", color: "#0f172a" }}>{confirmState.title}</h3>
            <p style={{ margin: "0 0 18px", fontSize: "0.92rem", color: "#475569", lineHeight: "1.65" }}>
              {confirmState.description}
            </p>
            <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button type="button" className="soft small" disabled={confirmBusy} onClick={() => setConfirmState(null)}>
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
      {session && camp && (
        <>
          {mobileMoreOpen && <div className="mobileMorePanel" role="dialog" aria-label="باقي أقسام المنصة">
            <div className="mobileMoreHead"><b>باقي الأقسام</b><button type="button" onClick={() => setMobileMoreOpen(false)}>إغلاق</button></div>
            <div className="mobileMoreGrid">{mobileMoreNav.map(item => <button key={item.id} type="button" className={tab === item.id ? "selected" : ""} onClick={() => { setTab(item.id); setMobileMoreOpen(false); }}>{item.label}</button>)}</div>
          </div>}
          <nav className="mobileBottomNav" aria-label="التنقل السريع">
            {mobilePrimaryNav.map(item => <button key={item.id} type="button" className={tab === item.id ? "selected" : ""} onClick={() => { setTab(item.id); setMobileMoreOpen(false); }}>{item.label}</button>)}
            <button type="button" className={mobileMoreOpen ? "selected" : ""} onClick={() => setMobileMoreOpen(v => !v)}>المزيد ☰</button>
          </nav>
        </>
      )}
      {session && camp && (
        <button type="button" className="floatingSupportShortcut" onClick={() => setTab("support")} aria-label="افتح الدعم الفني" style={{ position: "fixed", zIndex: 9000, right: 18, borderRadius: 999, padding: "12px 17px", background: "#101b36", color: "#fff", border: "1px solid #d9b66c", boxShadow: "0 8px 24px #0003", fontWeight: 800 }}>
          ؟ محتاجة مساعدة؟
        </button>
      )}
    </main>
  );
}

function SectionGuideCard({ tabKey, onOpenTour }: { tabKey: string; onOpenTour: () => void }) {
  const guide = SECTION_GUIDES[tabKey];
  if (!guide) return null;
  return (
    <div
      style={{
        background: "#f8fafc",
        border: "1px solid #cbd5e1",
        borderRight: "4px solid #0284c7",
        borderRadius: "14px",
        padding: "14px 18px",
        marginBottom: "16px",
        color: "#0f172a"
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "6px" }}>
        <b style={{ color: "#0369a1", fontSize: "0.98rem" }}>دليل القسم: {guide.title}</b>
        <button type="button" className="soft small" onClick={onOpenTour}>
          تعالى أعرفك على المنصة
        </button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "10px", fontSize: "0.86rem", lineHeight: "1.65", color: "#334155" }}>
        <div><b style={{ color: "#0f172a" }}>ماذا تفعلين هنا:</b> {guide.whatYouDo}</div>
        <div><b style={{ color: "#0f172a" }}>الطريقة الصحيحة:</b> {guide.howToUseRight}</div>
        <div><b style={{ color: "#0f172a" }}>الوصول للدكتور:</b> {guide.howToReachDoctor}</div>
      </div>
    </div>
  );
}

function Brand() {
  return (
    <div className="brand">
      <svg width="36" height="36" viewBox="0 0 36 36" fill="none">
        <rect width="36" height="36" rx="11" fill="#101b36" />
        <path d="M9 24L15.5 14L20.5 21L24.5 16L28 24H9Z" fill="#e5a93c" />
        <circle cx="25" cy="11" r="3" fill="#fff" />
      </svg>
      <div><b>منصة تيم متابعة دكتور عمر جمال</b><small>للمتابعة والتميز</small></div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return <div className="stat card"><span>{label}</span><b>{value}</b></div>;
}

function Notice({ children, onDismiss }: { children: ReactNode; onDismiss?: () => void }) {
  return (
    <div className="notice" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
      <span>{children}</span>
      {onDismiss && (
        <button
          type="button"
          className="soft small"
          onClick={onDismiss}
          aria-label="إغلاق التنبيه"
          style={{ padding: "2px 8px", fontSize: "0.78rem" }}
        >
          ✕
        </button>
      )}
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}
