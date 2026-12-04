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

// إلغاء حد الساعتين للجلسة الواحدة وضبط حد منطقي أقصى (8 ساعات / 480 دقيقة) لمنع الجلسات الخيالية مثل 26 ساعة
const MAX_SINGLE_SESSION_SECONDS = 8 * 60 * 60; // 480 دقيقة (8 ساعات) كحد أقصى منطقي للجلسة الواحدة
const MAX_SINGLE_SESSION_MINUTES = 480;

const COMPLETION_CHEER_MESSAGES = [
  "برافو يا بطلة! عاش جداً على الالتزام والتركيز، خطوة كمان بتقرّبك من حلم الطب والقمة!",
  "الله ينور يا بطلة! إنجازك النهارده بيقول إنك قدها وقدود، كملي بنفس الروح الحلوة!",
  "عاش يا بطلة القمة! كل مهمة بتقفليها بتبني بيها تفوقك الحقيقي، ربنا يبارك في وقتك!",
  "ممتازة يا بطلة! ثباتك وتركيزك النهارده يشرّفوا، يلا بينا على اللي بعده بثقة!"
];

const SECTION_GUIDES: Record<string, {
  title: string;
  whatYouDo: string;
  howToUseRight: string;
  howToReachDoctor: string;
}> = {
  home: {
    title: "الرئيسية ومساحة التشجيع",
    whatYouDo: "هنا بتشوفي ملخص يومك، المهمة اليومية، رسالة الدكتور، وتنبيهات العبادات والخطوة الجاية من غير تشتت.",
    howToUseRight: "ابدئي بمهمتك اليومية، راجعي تذكير الصلاة أو الأذكار لو ظهر، وادخلي جدول المهام تشغلي المؤقت على مهمة محددة.",
    howToReachDoctor: "لو عندك سؤال خاص أو محتاجه توجيه سريع، ادخلي على (تواصل مع الدكتور) أو (طلب جدول أسبوعي من الدكتور)."
  },
  tasks: {
    title: "جدول المهام والمؤقت المرتبط بالمهمة",
    whatYouDo: "هنا بتضيفي مهامك حسب المادة والموعد، وتشغلي المؤقت الخاص بكل مهمة بعينها عشان وقتك يتحسب بدقة.",
    howToUseRight: "سجلي المهمة والمادة الأول، وبعدين شغلي المؤقت من جوه المهمة نفسها. لو شغّلتِ مؤقت مهمة تانية، المؤقت القديم بيتقفل تلقائي فوراً، والوقت بيتحسب كامل من غير قفل عند ساعتين (مثلاً محاضرة 3 أو 3.5 ساعة تتحسب كاملة) مع حماية تلقائية من الجلسات الخيالية الطويلة جداً.",
    howToReachDoctor: "بعد ما تخلصي المهمة، روحي لـ (إثبات الإنجاز) وارفعي صورة اللي ذاكرتيه عشان الدكتور يراجع ويعتمد الإنجاز والنقاط."
  },
  submission: {
    title: "إثبات الإنجاز واعتماد النقاط",
    whatYouDo: "هنا بتبعتي إثبات مذاكرتك لكل مهمة خلصتيها عشان الدكتور يراجع ويعتمد الإنجاز والنقاط ويدخل في الترتيب والأوسمة.",
    howToUseRight: "صوّري صفحة حل أو ملخص أو ملاحظات واضحة للي ذاكرتيه فعلاً، وارفعيه على المهمة الصحيحة عشان الاعتماد يمشي بسرعة.",
    howToReachDoctor: "بمجرد إرسال الإثبات بيوصل للدكتور في المراجعة، ولو في توضيح مهم تقدري تبعتي له رسالة في (تواصل مع الدكتور)."
  },
  subject_progress: {
    title: "لوحة إنجاز المواد الدراسية",
    whatYouDo: "هنا بتتابعي نسبة إنجازك وعدد المهام المنجزة ووقت التركيز في كل مادة لوحدها.",
    howToUseRight: "وزعي مهامك على المواد الأساسية والشرعية والقرآن، وركزي على المواد اللي نسبتها أقل عشان تمشي في المنهج بتوازن.",
    howToReachDoctor: "لو مادة واقعة منك أو محتاجة خطة تعويض، استخدمي (خطة إنقاذ التراكمات) أو اطلبي جدول من الدكتور."
  },
  analytics_dashboard: {
    title: "تقرير الأداء وإحصائيات الإنجاز",
    whatYouDo: "هنا بتشوفي مؤشرات أدائك، نقاطك، وساعاتك الدقيقة، وبتجهزي تقرير إنجاز اليوم وخطة الغد للدكتور.",
    howToUseRight: "اكتبي الكتب وعدد الأسئلة أو الأجزاء بدقة في [إنجاز اليوم] و[خطة الغد]، وبعدين اضغطي إرسال تقرير اليوم للدكتور.",
    howToReachDoctor: "زر (إرسال تقرير اليوم للدكتور) بيبعت التقرير مباشرة لصندوق الدكتور عشان يراجعه ويعتمد الإنجاز والنقاط."
  },
  backlog_plan: {
    title: "خطة إنقاذ التراكمات",
    whatYouDo: "هنا بتقسمي أي دروس أو محاضرات متراكمة على عدد الأيام المتاحة بشكل واقعي من غير توتر.",
    howToUseRight: "اكتبي المادة وعدد الدروس المتراكمة والأيام المتاحة، وخدي الناتج اليومي وحوليه لمهام صغيرة في جدول المهام.",
    howToReachDoctor: "لو التراكمات كبيرة ومحتاجة ترتيب مع باقي الجدول، ابعتي طلب جدول أسبوعي للدكتور بالتفاصيل."
  },
  ibadah: {
    title: "جدول العبادات وورد القرآن",
    whatYouDo: "هنا بتتابعي صلواتك الخمس، صلاة الضحى وقيام الليل، أذكار الصباح والمساء، وورد القرآن اليومي وتجمعي نقاط البركة.",
    howToUseRight: "سجلي العبادة أول بأول في وقتها عشان تستفيدي من التذكيرات اليومية وتكملي وردك خطوة بخطوة.",
    howToReachDoctor: "العبادات للمتابعة الشخصية والبركة، ولو عندك استفسار عام أو مشكلة ضغط تقدري توصلي للدكتور من (تواصل مع الدكتور)."
  },
  live_room: {
    title: "غرفة المذاكرة وساعة التركيز",
    whatYouDo: "هنا بتشوفي مين بيذاكر دلوقتي وسجل جلسات اليوم الدقيقة الفورية.",
    howToUseRight: "تشغيل المذاكرة الأساسي بيكون من جوه المهمة نفسها، والساعات بتظهر وتتحسب مباشرة بالدقة من غير انتظار اعتماد الدكتور للساعات.",
    howToReachDoctor: "لو لاحظتي أي خطأ في حساب الوقت أو محتاجة مراجعة إثبات الإنجاز والنقاط، تواصلي مع الدكتور مباشرة."
  },
  discussions: {
    title: "منتدى المناقشات",
    whatYouDo: "هنا بتسألي وتناقشي مسائل أو نقاط دراسية وتتبادلي الأفكار مع زميلاتك والدكتور.",
    howToUseRight: "اكتبي عنوان واضح وسؤالك محدد بدل سؤال عام مبهم عشان الإجابة تكون سريعة ومفيدة للكل.",
    howToReachDoctor: "الأسئلة العامة بتظهر في المنتدى، أما الاستفسارات الخاصة فابعتيها من (تواصل مع الدكتور)."
  },
  doctor_chat: {
    title: "تواصل مع الدكتور",
    whatYouDo: "هنا بتبعتي رسالة أو استفسار خاص للدكتور في أي حاجة تخص مذاكرتك أو متابعتك.",
    howToUseRight: "وضحي في العنوان والمحتوى سؤالك أو مشكلتك باختصار ووضوح عشان يوصلك رد دقيق.",
    howToReachDoctor: "إرسال الرسالة هنا بيوصل مباشرة لصندوق رسائل الدكتور والرد بيظهر لك في الإشعارات."
  },
  competitions: {
    title: "المنافسات وأوسمة التكريم",
    whatYouDo: "هنا بتشوفي أبطال اليوم والأسبوع والشهر وتحدي الـ 12 يوم ولوحة الشرف وتتويج أول من يكسر الـ 100 ساعة.",
    howToUseRight: "ركزي على الاستمرارية والالتزام بالوقت الحقيقي من داخل المهام واعتماد إثبات الإنجاز والنقاط.",
    howToReachDoctor: "الدكتور بيراجع إثبات الإنجاز والنقاط وبيقدر يثبت وسام تكريم اليوم للأكثر التزاماً."
  }
};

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
  const [quoteIndex, setQuoteIndex] = useState(0);

  // واجهة تعريف المنصة بالعامية وحركة ارتداد ناعمة + معاينة قبل الساعة 5 الفجر
  const [introBounceKey, setIntroBounceKey] = useState<number>(1);
  const [previewBefore5AM, setPreviewBefore5AM] = useState<boolean>(false);
  const [cheerModalMessage, setCheerModalMessage] = useState<string>("");

  const [backlogSubject, setBacklogSubject] = useState("");
  const [backlogLessons, setBacklogLessons] = useState("");
  const [backlogDays, setBacklogDays] = useState("");
  const [backlogPlan, setBacklogPlan] = useState<{ subject: string; daily: number; lessons: number; days: number } | null>(null);

  // جدول العبادات شامل صلاة الضحى وصلاة قيام الليل
  const [ibadah, setIbadah] = useState({
    fajr: false,
    duha: false,
    dhuhr: false,
    asr: false,
    maghrib: false,
    isha: false,
    qiyam: false,
    azkarSabah: false,
    azkarMasaa: false,
    quran: false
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

  const [taskFilterTab, setTaskFilterTab] = useState<"today" | "tomorrow" | "completed">("today");
  const [myTaskSchedule, setMyTaskSchedule] = useState<"today" | "tomorrow">("today");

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

  const [challenge100StartKey, setChallenge100StartKey] = useState<string>(() => {
    try {
      return (typeof window !== "undefined" && localStorage.getItem("qemma_100h_start_day")) || "2026-12-04";
    } catch (_e) {
      return "2026-12-04";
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
      return (typeof window !== "undefined" && localStorage.getItem("qemma_selected_badge")) || "بطلة الاستمرارية";
    } catch (_e) {
      return "بطلة الاستمرارية";
    }
  });
  const [dailyMissionDone, setDailyMissionDone] = useState<boolean>(false);
  const [doctorDailyMessage, setDoctorDailyMessage] = useState<string>(() => {
    try {
      return (typeof window !== "undefined" && localStorage.getItem("qemma_doctor_daily_msg")) || "يا بنات يا أبطال القمة، ابدأوا اليوم بتركيز وثبات وربنا يفتح عليكم ويكرمكم بأعلى الدرجات!";
    } catch (_e) {
      return "يا بنات يا أبطال القمة، ابدأوا اليوم بتركيز وثبات وربنا يفتح عليكم ويكرمكم بأعلى الدرجات!";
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

  // عدّاد حي لبوابة قفل المنصة حتى الساعة 5:00 فجراً بتوقيت القاهرة
  const [cairoClockTick, setCairoClockTick] = useState<number>(0);
  useEffect(() => {
    const t = window.setInterval(() => setCairoClockTick(c => c + 1), 1000);
    return () => window.clearInterval(t);
  }, []);

  const gate5AMInfo = useMemo(() => {
    void cairoClockTick;
    const nowCairo = getCairoDateParts(getAuthoritativeNow());
    // المنصة مقفولة قبل الساعة 5:00 صباحاً بتوقيت القاهرة (00:00 حتى 04:59) وتفتح من 5:00 صباحاً
    const isBefore5AM = nowCairo.hour < 5;

    const nowMs = getAuthoritativeNow().getTime();
    const targetCairo = new Date(Date.UTC(nowCairo.year, nowCairo.month - 1, nowCairo.day, 3, 0, 0)); // 05:00 Cairo = 03:00 UTC
    if (!isBefore5AM) {
      targetCairo.setUTCDate(targetCairo.getUTCDate() + 1);
    }
    const diffSec = Math.max(0, Math.floor((targetCairo.getTime() - nowMs) / 1000));
    const hrs = Math.floor(diffSec / 3600);
    const mins = Math.floor((diffSec % 3600) / 60);
    const secs = diffSec % 60;
    const countdownStr = `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

    return {
      isBefore5AM,
      currentCairoTimeStr: `${String(nowCairo.hour).padStart(2, "0")}:${String(nowCairo.minute).padStart(2, "0")}`,
      countdownStr
    };
  }, [cairoClockTick]);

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
    const fullText = `${noteTitle}

${noteBody}`;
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
    "يا بطلة، افتكري إن حلم الطب وأوائل الجمهورية يستاهل كل دقيقة تعب!",
    "مفيش حاجة اسمها متراكمات مستحيلة، قسميها أجزاء صغيرة وابدأي بأول درس.",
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
          duha: Boolean(nextIbadah.duha),
          dhuhr: Boolean(nextIbadah.dhuhr),
          asr: Boolean(nextIbadah.asr),
          maghrib: Boolean(nextIbadah.maghrib),
          isha: Boolean(nextIbadah.isha),
          qiyam: Boolean(nextIbadah.qiyam),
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
      duha: false,
      dhuhr: false,
      asr: false,
      maghrib: false,
      isha: false,
      qiyam: false,
      azkarSabah: false,
      azkarMasaa: false,
      quran: false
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
            duha: Boolean(data.duha),
            dhuhr: Boolean(data.dhuhr),
            asr: Boolean(data.asr),
            maghrib: Boolean(data.maghrib),
            isha: Boolean(data.isha),
            qiyam: Boolean(data.qiyam),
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
      fajr: false,
      duha: false,
      dhuhr: false,
      asr: false,
      maghrib: false,
      isha: false,
      qiyam: false,
      azkarSabah: false,
      azkarMasaa: false,
      quran: false
    };
    setIbadah(emptyIbadah);
    try {
      localStorage.setItem(`qemma_ibadah_${currentStudyDayKey}`, JSON.stringify(emptyIbadah));
    } catch (_e) {}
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
    if (totalPoints >= 600) return { title: "المستوى 4: طبيبة المستقبل", stage: "🩺" };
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
        const rawRunSec = Math.max(0, Math.floor((Date.now() - parsed.startedAt) / 1000));
        const runSec = Math.min(rawRunSec, MAX_SINGLE_SESSION_SECONDS);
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
    let exceededLogicalCap = false;

    if (savedTimer) {
      try {
        const parsed = JSON.parse(savedTimer);
        if (parsed?.taskId === targetTaskId && parsed?.startedAt) {
          sessionStartMs = Number(parsed.startedAt) || sessionStartMs;
          if (typeof parsed.baseSeconds === "number") {
            baseSec = Math.max(0, parsed.baseSeconds);
          }
          const rawRunSec = Math.max(0, Math.floor((Date.now() - sessionStartMs) / 1000));
          if (rawRunSec >= MAX_SINGLE_SESSION_SECONDS) {
            exceededLogicalCap = true;
          }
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
    return { exceededLogicalCap, thisSessionMins };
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
          setMessage("تم إيقاف الجلسة تلقائياً بعد الوصول للحد الأقصى المنطقي للجلسة الواحدة (8 ساعات) وحفظ وقتك بدقة لمنع الساعات الخيالية.");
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
          studentName: profile?.full_name || "طالبة"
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

  // الساعات الدقيقة الفورية تُحسب مباشرة بدون اعتماد الدكتور للساعات مع حد منطقي أقصى (480 دقيقة للجلسة)
  function getSessionEffectiveMinutes(sessionRow: Row): number {
    const rawMins = Math.max(0, Math.floor(Number(sessionRow?.focus_minutes) || 0));
    return Math.min(MAX_SINGLE_SESSION_MINUTES, rawMins);
  }

  function getTaskRecordedMinutes(taskRow: Row): number {
    const tid = taskRow?.id;
    const localSec = tid ? taskSecondsById[tid] : undefined;
    const rawMins = localSec !== undefined ? Math.floor(Number(localSec) / 60) : Math.floor(Number(taskRow?.time_spent) || 0);
    return Math.min(MAX_SINGLE_SESSION_MINUTES, Math.max(0, rawMins));
  }

  // الساعات تظهر وتُحسب فوراً بدقة من غير اعتماد الدكتور للساعات (أما إثبات الإنجاز والنقاط فتظل باعتماد الدكتور)
  function getTaskEffectiveMinutes(taskRow: Row): number {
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
              title: `📋 مراجعة مهمة "${taskRow.title}" (${formatDurationHoursMins(chosenMins)})`,
              body: noteTrimmed
                ? `راجع الدكتور مهمة (${taskRow.subject || "عام"}) — ملاحظة: ${noteTrimmed}`
                : `راجع الدكتور مهمة (${taskRow.subject || "عام"}) — مدة المذاكرة الدقيقة المسجلة: ${formatDurationHoursMins(chosenMins)}.`
            }]);
          } catch (_e) {}
        }
      }

      const stName =
        members.find(m => m.student_id === taskRow.student_id)?.student?.full_name || "الطالبة";
      setMessage(
        `تم تسجيل مراجعة مهمة "${taskRow.title}" الخاصة بـ ${stName} (${formatDurationHoursMins(chosenMins)}).`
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
      setMessage(`تم تأكيد مراجعة جلسة ${sessionRow.student?.full_name || "الطالبة"} (${formatDurationHoursMins(finalApprovedMins)}).`);
      await refresh();
    } finally {
      setApprovingSessionId(null);
    }
  }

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
      if (isOpen && !Number.isNaN(startedMs) && (Date.now() - startedMs) > MAX_SINGLE_SESSION_SECONDS * 1000) {
        return;
      }

      const dedupKey = `${uid}|${sessDay}|${Math.floor(Number(s.focus_minutes) || 0)}|${(s.session_note || "").trim()}`;
      if (s.id && seenSessionKeys.has(`id:${s.id}`)) return;
      if (s.id) seenSessionKeys.add(`id:${s.id}`);
      if (seenSessionKeys.has(dedupKey) && (!s.ended_at || Number(s.focus_minutes) === 0)) {
        return;
      }
      seenSessionKeys.add(dedupKey);

      const resolveName = () => {
        if (s.student?.full_name && s.student.full_name !== "طالبة") return s.student.full_name;
        const fromMembers = members.find(m => m.student_id === uid)?.student?.full_name;
        if (fromMembers) return fromMembers;
        const fromLb = leaderboard.find((l: any) => l.student_id === uid)?.student_name;
        if (fromLb && fromLb !== "طالبة") return fromLb;
        if (uid === session?.user?.id) return profile?.full_name || "أنتِ";
        return "طالبة";
      };

      if (!map[uid]) {
        map[uid] = { name: resolveName(), totalMins: 0 };
      }

      const savedMins = getSessionEffectiveMinutes(s);
      const liveElapsedMins =
        isOpen && uid === session?.user?.id && activeTimerTaskId
          ? Math.min(MAX_SINGLE_SESSION_MINUTES, Math.floor(taskSeconds / 60))
          : 0;

      const effectiveMins = Math.max(savedMins, liveElapsedMins);
      map[uid].totalMins += effectiveMins;
    });

    // دمج أوقات المهام المسجلة مباشرة لأي طالبة لو لم تكن مسجلة في study_sessions
    tasks.forEach(t => {
      if (!t?.student_id) return;
      if (getTaskScheduleBucket(t) === "expired") return;
      const recMins = getTaskEffectiveMinutes(t);
      if (recMins <= 0) return;
      const uid = t.student_id;
      const resolvedName =
        members.find(m => m.student_id === uid)?.student?.full_name ||
        leaderboard.find((l: any) => l.student_id === uid)?.student_name ||
        (uid === session?.user?.id ? profile?.full_name : null) ||
        "طالبة";
      if (!map[uid]) {
        map[uid] = { name: resolvedName, totalMins: 0 };
      }
      const existingFromSessions = liveSessions
        .filter(s => {
          const refTime = s.started_at || s.ended_at || s.created_at;
          const sessDay = s.study_day || (refTime ? getStudyDayKey(refTime) : "");
          return s.student_id === uid && sessDay === currentStudyDayKey && (s.session_note || "").includes(t.title || "");
        })
        .reduce((acc, s) => acc + getSessionEffectiveMinutes(s), 0);
      if (recMins > existingFromSessions) {
        map[uid].totalMins += (recMins - existingFromSessions);
      }
    });

    return Object.entries(map).sort((a, b) => b[1].totalMins - a[1].totalMins);
  }, [liveSessions, tasks, currentStudyDayKey, session, profile, activeTimerTaskId, taskSeconds, members, leaderboard, taskSecondsById, submissions]);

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
        title: docAiAction === "weekly_schedule" ? "تم اعتماد جدولك الأسبوعي الجديد!" : "وصلتك تقرير يومي جديد من الدكتور!",
        body: "راجعي قسم تقارير الأداء للاطلاع على: " + titleToSave
      }]);

      if (docAiAction === "weekly_schedule" && docSelectedRequestId) {
        await supabase.from("weekly_schedule_requests").update({
          status: "completed",
          generated_plan: docGeneratedText.trim()
        }).eq("id", docSelectedRequestId);
      }

      setMessage("تم إرسال التقرير/الجدول للطالبة بنجاح وإشعارها فوراً!");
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
    setMessage("تم إرسال الرد بنجاح إلى الطالبة " + studentName + "!");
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
        setMessage("تعذر إضافة النقاط: تأكد من إنشاء جدول bonus_points في Supabase (" + error.message + ")");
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
      setMessage(`تم تسجيل ${ptsVal} نقطة إجمالية لمهام اليوم للطالبة ${studentName} بنجاح!`);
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
      body: "يا " + studentName + "، إحنا فخورين بمجهودك ومتابعينك خطوة بخطوة.. كملي تركيزك وارفعي راسنا، القمة مستنياكِ!"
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
            session_note: `${cleanNote} (تم قفلها تلقائياً عند تشغيل مؤقت مهمة أخرى · ${formatDurationHoursMins(finalMins)})`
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

      // منع تشغيل مؤقتين في نفس الوقت: إغلاق أي مؤقت شغال لمهمة أخرى تلقائياً وحفظ وقته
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

      try {
        localStorage.setItem(
          "qemma_active_task_timer",
          JSON.stringify({ taskId, startedAt, baseSeconds, sessionId: createdSessionId })
        );
      } catch (_e) {}
      setActiveTimerTaskId(taskId);
      setActiveLiveSessionId(createdSessionId);
      setTaskSeconds(baseSeconds);
      setMessage(
        activeTimerTaskId
          ? "تم إغلاق مؤقت المهمة السابقة تلقائياً وتشغيل مؤقت المهمة الجديدة بدقة."
          : "تم تشغيل مؤقت المذاكرة."
      );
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

      const cheerMsg = COMPLETION_CHEER_MESSAGES[Math.floor(Math.random() * COMPLETION_CHEER_MESSAGES.length)];
      setCheerModalMessage(cheerMsg);
      setMessage("تم رفع صورة إثبات الإنجاز وإرسال المهمة للدكتور بنجاح — برافو يا بطلة!");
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
    setMessage(status === "approved" ? "تم اعتماد الإنجاز والنقاط بنجاح." : "تم رفض الإنجاز.");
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
    const MAX_LIVE_AGE_MS = MAX_SINGLE_SESSION_SECONDS * 1000;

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

      const baseMins = Math.min(MAX_SINGLE_SESSION_MINUTES, Number(s.focus_minutes) || 0);
      const runMins = Math.min(MAX_SINGLE_SESSION_MINUTES, Math.floor(ageMs / 60000));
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

      let statusBadge = "ممتازة ومنتظمة";
      if (approvedCount < 2) statusBadge = "تحتاج للمتابعة والتشجيع";
      if (studentPoints > 100) statusBadge = "متفوقة ونشيطة جداً";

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
      map[sub].totalMins += getTaskEffectiveMinutes(t);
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
  }, [tasks, submissions, session, taskSecondsById]);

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
    const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const map: Record<string, { name: string; totalMins: number }> = {};
    liveSessions.forEach(s => {
      const refTime = s.started_at || s.ended_at || s.created_at;
      if (!refTime) return;
      const tMs = new Date(refTime).getTime();
      if (!Number.isNaN(tMs) && tMs >= sevenDaysAgoMs) {
        const uid = s.student_id;
        if (!uid) return;
        const displayName =
          (s.student?.full_name && s.student.full_name !== "طالبة" ? s.student.full_name : null) ||
          members.find(m => m.student_id === uid)?.student?.full_name ||
          "طالبة";
        if (!map[uid]) {
          map[uid] = { name: displayName, totalMins: 0 };
        }
        const rawFocus = Math.min(MAX_SINGLE_SESSION_MINUTES, Number(s.focus_minutes) || 0);
        const startedMs = s.started_at ? new Date(s.started_at).getTime() : NaN;
        const liveMins =
          s.status === "active" && !Number.isNaN(startedMs) && Date.now() > startedMs
            ? Math.min(MAX_SINGLE_SESSION_MINUTES, Math.floor((Date.now() - startedMs) / 60000))
            : 0;
        map[uid].totalMins += Math.max(rawFocus, liveMins);
      }
    });
    todayStats.forEach(([uid, info]) => {
      if (!map[uid]) {
        map[uid] = { name: info.name, totalMins: info.totalMins };
      } else {
        map[uid].totalMins = Math.max(map[uid].totalMins, info.totalMins);
      }
    });
    return Object.entries(map).sort((a, b) => b[1].totalMins - a[1].totalMins);
  }, [liveSessions, todayStats, members]);

  const monthlyHonorStats = useMemo(() => {
    const currentCairoMonth = getCairoDateParts(getAuthoritativeNow()).dateStr.slice(0, 7);
    const map: Record<string, { name: string; totalMins: number }> = {};
    liveSessions.forEach(s => {
      const refTime = s.started_at || s.ended_at || s.created_at;
      if (!refTime) return;
      const mKey = getCairoDateParts(refTime).dateStr.slice(0, 7);
      if (mKey === currentCairoMonth) {
        const uid = s.student_id;
        if (!uid) return;
        const displayName =
          (s.student?.full_name && s.student.full_name !== "طالبة" ? s.student.full_name : null) ||
          members.find(m => m.student_id === uid)?.student?.full_name ||
          "طالبة";
        if (!map[uid]) {
          map[uid] = { name: displayName, totalMins: 0 };
        }
        const rawFocus = Math.min(MAX_SINGLE_SESSION_MINUTES, Number(s.focus_minutes) || 0);
        const startedMs = s.started_at ? new Date(s.started_at).getTime() : NaN;
        const liveMins =
          s.status === "active" && !Number.isNaN(startedMs) && Date.now() > startedMs
            ? Math.min(MAX_SINGLE_SESSION_MINUTES, Math.floor((Date.now() - startedMs) / 60000))
            : 0;
        map[uid].totalMins += Math.max(rawFocus, liveMins);
      }
    });
    todayStats.forEach(([uid, info]) => {
      if (!map[uid]) {
        map[uid] = { name: info.name, totalMins: info.totalMins };
      } else {
        map[uid].totalMins = Math.max(map[uid].totalMins, info.totalMins);
      }
    });
    return Object.entries(map).sort((a, b) => b[1].totalMins - a[1].totalMins);
  }, [liveSessions, todayStats, members]);

  // توحيد ساعات تحدي الـ 12 يوم (100 ساعة) مع الساعات الفعلية الدقيقة وتتويج أول طالب/طالبة يكسر الـ 100 ساعة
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
      const resolvedName =
        fallbackName ||
        members.find(m => m.student_id === uid)?.student?.full_name ||
        leaderboard.find((l: any) => l.student_id === uid)?.student_name ||
        (uid === session?.user?.id ? profile?.full_name : null) ||
        "طالبة";
      if (!minutesByStudent[uid]) {
        minutesByStudent[uid] = { name: resolvedName, totalMins: 0 };
      } else if (fallbackName && minutesByStudent[uid].name === "طالبة") {
        minutesByStudent[uid].name = fallbackName;
      }
      return minutesByStudent[uid];
    };

    const seenChallengeSessionIds = new Set<string>();
    const sessionMinsByStudent: Record<string, number> = {};
    liveSessions.forEach(s => {
      const refTime = s.started_at || s.ended_at || s.created_at;
      const sessDay = s.study_day || (refTime ? getStudyDayKey(refTime) : "");
      if (!sessDay || sessDay < challenge100StartKey) return;

      const uid = s.student_id;
      if (!uid) return;
      if (s.id && seenChallengeSessionIds.has(s.id)) return;
      if (s.id) seenChallengeSessionIds.add(s.id);

      const effMins = getSessionEffectiveMinutes(s);
      if (effMins <= 0) return;

      ensureEntry(uid, s.student?.full_name);
      sessionMinsByStudent[uid] = (sessionMinsByStudent[uid] || 0) + effMins;
    });

    const taskMinsByStudentChallenge: Record<string, number> = {};
    tasks.forEach(t => {
      if (!t?.student_id) return;
      const tDay = (t.due_date || t.scheduled_day || (t.created_at ? getStudyDayKey(t.created_at) : "")).toString().slice(0, 10);
      if (tDay && tDay < challenge100StartKey) return;
      const recMins = getTaskEffectiveMinutes(t);
      if (recMins > 0) {
        ensureEntry(t.student_id);
        taskMinsByStudentChallenge[t.student_id] =
          (taskMinsByStudentChallenge[t.student_id] || 0) + recMins;
      }
    });

    const allTrackedUids = new Set([
      ...Object.keys(sessionMinsByStudent),
      ...Object.keys(taskMinsByStudentChallenge)
    ]);
    allTrackedUids.forEach(uid => {
      const entry = ensureEntry(uid);
      if (entry) {
        entry.totalMins = Math.max(
          sessionMinsByStudent[uid] || 0,
          taskMinsByStudentChallenge[uid] || 0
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
      challenge100StartKey,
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
  }, [challenge100StartKey, currentStudyDayKey, members, leaderboard, session?.user?.id, profile?.full_name, liveSessions, tasks, firstBreakerStudentId, taskSecondsById]);

  const unlockedBadges = useMemo(() => {
    const badges: { id: string; title: string; subtitle: string; icon: string; earned: boolean }[] = [
      {
        id: "early_start",
        title: "البداية المبكرة",
        subtitle: "الالتزام ببداية اليوم الدراسي منذ ساعات الصباح الأولى",
        icon: "🌅",
        earned: currentStudentFocusMinsToday >= 60 || ibadah.fajr || ibadah.duha
      },
      {
        id: "weekly_hero",
        title: "بطلة الأسبوع",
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
        title: "كاسرة حاجز الـ 100 ساعة الأولى",
        subtitle: "الوسام الذهبي لأول طالبة تكسر 100 ساعة في المعسكر",
        icon: "👑",
        earned: Boolean(session?.user?.id && challenge100Stats.breakerStudentId === session.user.id)
      },
      {
        id: "ibadah_star",
        title: "نجمة العبادات والورد",
        subtitle: "الحفاظ على الصلوات والضحى وقيام الليل والأذكار وورد القرآن يومياً",
        icon: "🌙",
        earned: Object.values(ibadah).filter(Boolean).length >= 7
      },
      {
        id: "mission_finisher",
        title: "منجزة المهمة اليومية",
        subtitle: "إتمام المهمة اليومية المحددة بثبات",
        icon: "🎯",
        earned: dailyMissionDone
      }
    ];
    return badges;
  }, [currentStudentFocusMinsToday, ibadah, weeklyHonorStats, session?.user?.id, challenge100Stats, dailyMissionDone]);

  const dailyMissionInfo = useMemo(() => {
    const missions = [
      "إنجاز جلستي تركيز متصلتين + إتمام ورد القرآن وصلاة الضحى/قيام الليل وأذكار اليوم.",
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
    setMessage(`تم تفعيل لقب التميز: "${badgeTitle}" في ملفكِ!`);
  };

  const handleSetFirstBreaker = (studentId: string) => {
    setFirstBreakerStudentId(studentId);
    try {
      localStorage.setItem("qemma_100h_first_breaker", studentId);
    } catch (_e) {}
    const stName = members.find(m => m.student_id === studentId)?.student?.full_name || "الطالبة";
    setMessage(`تم تتويج "${stName}" كأول كاسرة لحاجز الـ 100 ساعة ومنحها الوسام الخاص!`);
  };

  const handleReset100ChallengeWindow = () => {
    const startNow = getStudyDayKey(getAuthoritativeNow());
    setChallenge100StartKey(startNow);
    setFirstBreakerStudentId("");
    try {
      localStorage.setItem("qemma_100h_start_day", startNow);
      localStorage.removeItem("qemma_100h_first_breaker");
    } catch (_e) {}
    setMessage("تم بدء دورة جديدة لتحدي الـ 100 ساعة خلال 12 يوماً اعتباراً من اليوم.");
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
      author: confessionAnon ? "طالبة في كرسي الاعتراف" : (profile?.full_name || "طالبة"),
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
          body: `مبروك يا ${studentName}، تم تثبيت وسام تكريم اليوم باسمكِ تقديراً لالتزامك وإنجازك اليوم (${currentStudyDayKey}).`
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

  const isPlatformLockedBefore5AM = Boolean(session && gate5AMInfo.isBefore5AM && !previewBefore5AM);

  return (
    <main className="appShell">
      <style>{`
        @keyframes qemmaCloudBounceIn {
          0% { opacity: 0; transform: translateY(-18px) scale(0.96); }
          55% { opacity: 1; transform: translateY(6px) scale(1.01); }
          78% { transform: translateY(-3px) scale(0.995); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        .qemma-cloud-intro {
          animation: qemmaCloudBounceIn 0.85s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
      `}</style>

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
      ) : isPlatformLockedBefore5AM ? (
        <section className="card" style={{ maxWidth: "620px", margin: "32px auto", textAlign: "center", background: "linear-gradient(135deg, #0f172a, #1e293b)", color: "#f8fafc", border: "2px solid #38bdf8", borderRadius: "24px", padding: "32px 24px" }}>
          <div style={{ fontSize: "2.6rem", marginBottom: "10px" }}>🌤️</div>
          <div style={{ display: "inline-block", background: "rgba(56, 189, 248, 0.16)", color: "#38bdf8", padding: "4px 14px", borderRadius: "20px", fontSize: "0.85rem", fontWeight: "bold", marginBottom: "10px" }}>
            تجهيز العداد لبدء منافسة عادلة من 5:00 الفجر
          </div>
          <h2 style={{ color: "#ffffff", margin: "6px 0 12px", fontSize: "1.45rem" }}>
            المنصة مقفولة دلوقتي لحد الساعة 5:00 الفجر بتوقيت القاهرة
          </h2>
          <p style={{ color: "#cbd5e1", fontSize: "0.95rem", lineHeight: "1.8", margin: "0 0 18px" }}>
            إحنا لسه مصفرين العداد ومجهزين كل حاجة، ومش هنفتح التسجيل والمذاكرة على المنصة غير أول ما تيجي <b>الساعة 5:00 الفجر</b> عشان الكل يبدأ في نفس اللحظة والمنافسة تبقى عادلة وزي الفل!
          </p>
          <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "14px", padding: "14px", marginBottom: "20px" }}>
            <div style={{ fontSize: "0.82rem", color: "#94a3b8" }}>الوقت الحالي في القاهرة: <b>{gate5AMInfo.currentCairoTimeStr}</b></div>
            <div style={{ fontSize: "1.6rem", fontWeight: "900", color: "#34d399", marginTop: "4px", fontFamily: "monospace" }}>
              باقي على فتح المنصة: {gate5AMInfo.countdownStr}
            </div>
          </div>
          <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              className="primary small"
              style={{ background: "#0284c7", color: "#fff" }}
              onClick={() => {
                setPreviewBefore5AM(true);
                setMessage("تم تفعيل وضع المعاينة قبل الساعة 5 الفجر للاختبار.");
              }}
            >
              معاينة المنصة قبل الساعة 5 (للمشرف/الاختبار)
            </button>
            <button type="button" className="soft small" onClick={logout}>
              تسجيل الخروج
            </button>
          </div>
        </section>
      ) : (
        <>
          <aside className="sidebar">
            <Brand />
            <div className="userbox">
              <div className="avatar">{profile.full_name?.slice(0, 1) || "م"}</div>
              <div><b>{profile.full_name}</b><small>{isDoctor ? "إدارة المنصة" : "بطلة القمة"}</small></div>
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
                ["daily_report", "إرسال تقرير اليوم للطالبة 📋"],
                ["smart_analytics", "لوحة إحصائيات الطالبات والرسوم البيانية 📊"],
                ["challenge_100", "تحدي 100 ساعة (12 يوم) ⚡"],
                ["badges_hall", "الشارات والألقاب والاعتراف 🏅"],
                ["doctor_inbox", "صندوق رسائل الطالبات"],
                ["requests", "طلبات الانضمام"],
                ["reviews", "مراجعة إنجازات الطالبات"],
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
              ]).map(([id, label]) => <button key={id} type="button" className={tab === id ? "navActive" : ""} onClick={() => setTab(id)}>{label}</button>)}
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

            {/* سحابة تعريف المنصة بالعامية بحركة ارتداد ناعمة */}
            <div
              key={introBounceKey}
              className="qemma-cloud-intro"
              style={{
                background: "linear-gradient(135deg, #0f172a, #1e293b)",
                border: "1.5px solid #38bdf8",
                borderRadius: "26px 14px 26px 14px",
                padding: "18px 22px",
                marginBottom: "20px",
                boxShadow: "0 12px 28px rgba(2, 132, 199, 0.22)"
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "6px" }}>
                <span style={{ background: "rgba(56, 189, 248, 0.18)", color: "#38bdf8", padding: "3px 12px", borderRadius: "20px", fontSize: "0.78rem", fontWeight: "bold" }}>
                  ☁️ أهلاً بيكِ يا بطلة في منصة تيم متابعة دكتور عمر جمال
                </span>
                <button
                  type="button"
                  className="soft small"
                  style={{ padding: "3px 10px", fontSize: "0.76rem" }}
                  onClick={() => setIntroBounceKey(k => k + 1)}
                >
                  ↻ إعادة حركة التعريف
                </button>
              </div>
              <h3 style={{ color: "#ffffff", margin: "0 0 6px 0", fontSize: "1.12rem" }}>
                أهلاً بيكِ يا {profile.full_name} في مكانك اللي هيكبر بيه حلمك!
              </h3>
              <p style={{ margin: 0, color: "#cbd5e1", fontSize: "0.92rem", lineHeight: "1.75" }}>
                هنا هنذاكر صح ومن غير لخبطة: الساعات بتتحسب ليكِ فوري وبالدقة من أول ما تشغلي المؤقت (ولو محاضرة 3 أو 3.5 ساعة بتتحسب كاملة، ولو شغّلتِ مؤقت تاني القديم بيتقفل لوحده)، وإثبات الإنجاز والنقاط بيعتمدهم دكتور عمر، وأول واحدة تكسر الـ 100 ساعة في التحدي هتتوج كبطلة! يلا بينا نبدأ خطوة بخطوة نحو القمة وطب 2027.
              </p>
            </div>

            {message && <Notice onDismiss={() => setMessage("")}>{message}</Notice>}

            {!camp ? (
              <section className="card"><h2>لم يتم إنشاء المنصة بعد</h2></section>
            ) : !isDoctor && !activeMember ? (
              <section className="card pendingCard">
                <div className="bigIcon">⌛</div>
                <h2>{pending ? "طلبك قيد المراجعة من الإدارة" : "أهلاً بكِ في منصة متابعة الدكتور عمر جمال"}</h2>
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
                      const hasAnyTimeToday = myTasksToday.some(t => getTaskEffectiveMinutes(t) > 0);
                      const hasApprovedOrSubmitted = submissions.some((s: any) => s.student_id === session.user.id);

                      let prayerPrompt: { key: keyof typeof ibadah; label: string } | null = null;
                      if (hr >= 5 && hr < 11 && !ibadah.fajr) prayerPrompt = { key: "fajr", label: "صلاة الفجر" };
                      else if (hr >= 12 && hr < 15 && !ibadah.dhuhr) prayerPrompt = { key: "dhuhr", label: "صلاة الظهر" };
                      else if (hr >= 15 && hr < 17 && !ibadah.asr) prayerPrompt = { key: "asr", label: "صلاة العصر" };
                      else if (hr >= 17 && hr < 19 && !ibadah.maghrib) prayerPrompt = { key: "maghrib", label: "صلاة المغرب" };
                      else if (hr >= 19 && hr <= 23 && !ibadah.isha) prayerPrompt = { key: "isha", label: "صلاة العشاء" };

                      let stepText = "يلا يا بطلة سجلي مهمتك الأول في جدول المهام، شغلي المؤقت بتاعها، واتكلي على الله وشدي حيلك!";
                      let stepActionLabel = "افتح جدول المهام";
                      let stepTargetTab = "tasks";
                      if (myTasksToday.length > 0 && !hasAnyTimeToday) {
                        stepText = "مهمتك جاهزة يا بطلة! ادخلي المهمة وشغلي المؤقت بتاعها عشان وقتك يتحسب صح، ومتنسيش تبعتي إثبات الإنجاز للدكتور بعد ما تخلصي.";
                        stepActionLabel = "شغل مؤقت المهمة";
                        stepTargetTab = "tasks";
                      } else if (hasAnyTimeToday && !hasApprovedOrSubmitted) {
                        stepText = "عاش جداً على شغلك! ما تنسيش تبعتي إثبات الإنجاز للدكتور عشان يراجع ويعتمد الإنجاز والنقاط.";
                        stepActionLabel = "إرسال إثبات الإنجاز";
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
                              جدول العبادات
                            </button>
                          </div>

                          {prayerPrompt && (
                            <div style={{ marginTop: "12px", paddingTop: "12px", borderTop: "1px dashed #d97706", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                              <span style={{ fontSize: "0.9rem", fontWeight: "bold", color: "#78350f" }}>
                                جه ميعاد {prayerPrompt.label} — صليتيها ولا لسه؟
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
                      <Stat label="ساعات تركيزي اليوم" value={formatDurationHoursMins(currentStudentFocusMinsToday)} />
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
                              if (nextVal) {
                                const cheerMsg = COMPLETION_CHEER_MESSAGES[Math.floor(Math.random() * COMPLETION_CHEER_MESSAGES.length)];
                                setCheerModalMessage(cheerMsg);
                              }
                              setMessage(nextVal ? "كفو يا بطلة! تم إنجاز المهمة اليومية بنجاح." : "تم إلغاء تحديد المهمة اليومية.");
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
                            placeholder="اكتب رسالة اليوم الجديدة للبنات..."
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
                              setMessage("تم نشر رسالة اليوم من الدكتور للبنات في الرئيسية!");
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
                          <h3>صندوق رسائل الطالبات</h3>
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
                        <p style={{ margin: "4px 0 0", fontSize: "0.88rem", color: "#94a3b8" }}>حددي مهامك لكل مادة، شغلي المؤقت، وتابعي نسبة إنجازك بدقة نحو القمة</p>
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
                          <input value={myTaskTitle} onChange={e => setMyTaskTitle(e.target.value)} required placeholder="مثال: ورد القرآن / الباب الأول جيولوجيا / فقه" style={{ marginTop: "4px" }} />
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

                {tab === "smart_analytics" && isDoctor && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "22px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                        <span style={{ fontSize: "2rem" }}>📊</span>
                        <div>
                          <h2 style={{ color: "#38bdf8", margin: 0, fontSize: "1.4rem" }}>مركز قيادة المتابعة وإحصائيات الطالبات</h2>
                          <p style={{ margin: "4px 0 0", fontSize: "0.88rem", color: "#94a3b8" }}>متابعة تفصيلية ولحظية لكل طالبة وإدارة الحسابات بسهولة</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="primary small"
                        style={{ background: "#0284c7", color: "#fff" }}
                        onClick={() => { void refresh(); setMessage("تم تحديث بيانات الطالبات والإحصائيات لحظياً."); }}
                      >
                        🔄 تحديث لحظي للبيانات
                      </button>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "18px", marginBottom: "30px" }}>
                      {smartAnalytics.map(st => {
                        const maxPts = Math.max(...smartAnalytics.map(x => x.studentPoints), 100);
                        const pct = Math.min(Math.round((st.studentPoints / maxPts) * 100), 100);
                        const dayMinsForSt = todayStats.find(([uid]) => uid === st.studentId)?.[1]?.totalMins || 0;
                        return (
                          <div key={st.membershipId || st.studentId} style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "16px", padding: "20px", boxShadow: "0 10px 15px -3px rgba(0,0,0,0.3)" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", gap: "8px", flexWrap: "wrap" }}>
                              <b style={{ color: "#ffffff", fontSize: "1.1rem" }}>{st.studentName}</b>
                              <span style={{ background: "rgba(56, 189, 248, 0.15)", color: "#38bdf8", padding: "4px 12px", borderRadius: "20px", fontSize: "0.82rem", fontWeight: "bold" }}>{st.studentPoints} نقطة</span>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", color: "#94a3b8", marginBottom: "6px" }}>
                              <span>ساعات اليوم: <b style={{ color: "#34d399" }}>{formatDurationHoursMins(dayMinsForSt)}</b></span>
                              <span>المهام المعتمدة: <b>{st.approvedCount}</b> · مؤشر: <b style={{ color: "#38bdf8" }}>{pct}%</b></span>
                            </div>
                            <div style={{ width: "100%", background: "#0f172a", height: "12px", borderRadius: "6px", overflow: "hidden", marginBottom: "15px" }}>
                              <div style={{ width: `${pct}%`, background: "linear-gradient(90deg, #38bdf8, #34d399)", height: "100%", borderRadius: "6px", transition: "width 0.8s ease" }}></div>
                            </div>
                            <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "10px", marginBottom: "12px" }}>
                              <div style={{ fontSize: "0.78rem", color: "#fbbf24", fontWeight: "bold", marginBottom: "6px" }}>
                                اعتماد وإضافة نقاط نهاية اليوم للطالبة:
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
                                  placeholder="ملاحظة نهاية اليوم (اختياري)"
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
                            ⏱️ متابعة ساعات المهام وتفاصيل مذاكرة كل طالبة (الساعات محسوبة تلقائياً بدقة)
                          </h3>
                          <p style={{ margin: "4px 0 0", fontSize: "0.84rem", color: "#cbd5e1", lineHeight: "1.6" }}>
                            الساعات تظهر وتُحسب مباشرة بدقة من غير انتظار اعتماد للساعات؛ ويمكنك إضافة ملاحظة توجيهية للطالبة على مهمتها.
                          </p>
                        </div>
                      </div>

                      {(() => {
                        const relevantTasks = tasks.filter(
                          t =>
                            t.student_id &&
                            getTaskScheduleBucket(t) !== "expired" &&
                            (getTaskRecordedMinutes(t) > 0 || isTaskCompletedRow(t))
                        );
                        if (relevantTasks.length === 0) {
                          return (
                            <p style={{ color: "#94a3b8", fontSize: "0.88rem", margin: 0 }}>
                              لا توجد مهام مسجلة بوقت أو إنجاز حالياً.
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
                              const recMins = getTaskEffectiveMinutes(t);
                              const draftMinsVal =
                                taskApprovalDraftMins[t.id] !== undefined
                                  ? taskApprovalDraftMins[t.id]
                                  : String(recMins);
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
                                    border: "1px solid #334155",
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
                                        الوقت الفعلي المحسوب تلقائياً: <b style={{ color: "#34d399" }}>{formatDurationHoursMins(recMins)}</b> ({recMins} د)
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
                                        background: "rgba(16, 185, 129, 0.18)",
                                        color: "#34d399",
                                        padding: "4px 10px",
                                        borderRadius: "20px",
                                        fontSize: "0.78rem",
                                        fontWeight: "bold"
                                      }}
                                    >
                                      ⚡ {formatDurationHoursMins(recMins)}
                                    </span>
                                  </div>

                                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                                    <input
                                      type="text"
                                      value={draftNoteVal}
                                      onChange={e => setTaskApprovalDraftNote(prev => ({ ...prev, [t.id]: e.target.value }))}
                                      placeholder="ملاحظة توجيهية للطالبة على المهمة (اختياري)"
                                      style={{ flex: 1, minWidth: "180px", padding: "6px 10px", borderRadius: "8px", background: "#1e293b", color: "#fff", border: "1px solid #475569", fontSize: "0.84rem" }}
                                    />
                                    <button
                                      type="button"
                                      className="primary small"
                                      style={{ background: "#0284c7", color: "#fff", border: "none" }}
                                      disabled={approvingTaskId === t.id}
                                      onClick={() =>
                                        void handleDoctorApproveTaskHours(
                                          t,
                                          Number(draftMinsVal) || recMins,
                                          draftNoteVal
                                        )
                                      }
                                    >
                                      {approvingTaskId === t.id ? "جارٍ الإرسال..." : "إرسال ملاحظة المهمة"}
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
                            الملف التفصيلي للطالبة: {members.find(m => m.student_id === inspectingStudentId)?.student?.full_name}
                          </h3>
                          <button type="button" className="soft small" style={{ background: "#334155", color: "#fff" }} onClick={() => setInspectingStudentId(null)}>إغلاق الملف</button>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          {tasks.filter(t => t.student_id === inspectingStudentId && getTaskScheduleBucket(t) !== "expired").length === 0 ? (
                            <p style={{ color: "#94a3b8", fontSize: "0.9rem" }}>لم تقم الطالبة بإضافة مهام لليوم بعد.</p>
                          ) : (
                            tasks.filter(t => t.student_id === inspectingStudentId && getTaskScheduleBucket(t) !== "expired").map(t => (
                              <div key={t.id} style={{ background: "#0f172a", padding: "12px 16px", borderRadius: "10px", border: "1px solid #334155", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <div>
                                  <b style={{ color: "#fff" }}>{t.title}</b>
                                  <small style={{ display: "block", color: "#94a3b8" }}>المادة: {t.subject} · الوقت المحسوب تلقائياً: <b style={{ color: "#34d399" }}>{formatDurationHoursMins(getTaskEffectiveMinutes(t))}</b></small>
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
                    <h2 style={{ color: "#38bdf8", marginTop: 0 }}>مساعد المذاكرة الذكي (AI)</h2>
                    <p style={{ color: "#94a3b8", fontSize: "0.9rem", marginBottom: "16px" }}>
                      اكتبي رسالتك كاملة دفعة واحدة بكل تفاصيلها (سؤالك أو النقطة الواقفة معاكِ، أو مهامك وتراكماتك ووقتك المتاح لتنظيمها)، وسيصلكِ شرح وافٍ أو خطة منظمة.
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
                          placeholder="اكتبي هنا كل التفاصيل مرة واحدة: إيه اللي واقف معاكِ أو إيه المواد والتراكمات والوقت المتاح النهارده..."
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
                            <b style={{ color: "#38bdf8", display: "block", marginBottom: "10px" }}>مهام مقترحة يمكنكِ إضافتها لجدولك:</b>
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
                      أرسلي بياناتك للدكتور ليصمم لكِ جدولاً أسبوعياً منظماً بناءً على موادك ووقتك وتراكماتك.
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
                      <Empty>لم ترسلي طلب جدول أسبوعي بعد.</Empty>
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
                      اختاري طالبة أو طلب جدول أسبوعي، وولّدي جدولاً أسبوعياً منظماً أو تقريراً يومياً متكاملاً بالبيانات الفعلية، ثم راجعيه وأرسليه للطالبة مباشرة.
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
                          اختيار من طلبات الجداول الأسبوعية (اختياري)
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
                          {docSendingReport ? "جارٍ الإرسال..." : "إرسال للطالبة على الموقع"}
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
                        <div style={{ fontSize: "0.82rem", color: "#94a3b8" }}>صلوات وضحى وقيام وأذكار</div>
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
                            <span style={{ color: "#38bdf8", fontWeight: "bold" }}>{Object.values(ibadah).filter(Boolean).length} من 10 عبادات</span>
                          </div>
                          <div style={{ width: "100%", background: "#0f172a", height: "14px", borderRadius: "7px", overflow: "hidden" }}>
                            <div style={{ width: `${(Object.values(ibadah).filter(Boolean).length / 10) * 100}%`, background: "linear-gradient(90deg, #3b82f6, #60a5fa)", height: "100%", borderRadius: "7px" }}></div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div style={{ background: "#1e293b", border: "1px solid #38bdf8", padding: "22px", borderRadius: "16px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "14px" }}>
                        <div>
                          <h3 style={{ color: "#38bdf8", margin: 0 }}>تسجيل إنجاز اليوم وخطة الغد وإرسالها للدكتور</h3>
                          <p style={{ margin: "4px 0 0", fontSize: "0.84rem", color: "#94a3b8" }}>
                            سجّلي ما ذاكرتيه وحليتيه اليوم مع الكتب وعدد الأسئلة/الأجزاء، واكتبي خطة بكرة بوضوح، ثم اضغطي (إرسال تقرير اليوم للدكتور).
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
                      <h2 style={{ margin: 0 }}>صندوق استفسارات وتقارير الطالبات (مع إمكانية الرد الفوري)</h2>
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
                      بعد مراجعة التقرير أو الرد اضغطي «✅ تمت المراجعة / إخفاء» لإزالته من القائمة النشطة وعدم تراكم الرسائل:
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
                    <h2>حاسبة التراكمات وخطة الإنقاذ الذكية</h2>
                    <p className="muted" style={{ marginBottom: "15px" }}>عندكِ دروس متراكمة ومحتارة تخلصيها إزاي؟ اكتبي اسم المادة وعدد الدروس والأيام المتاحة، والنظام هيقسمها لكِ فوراً من غير توتر!</p>
                    <form className="form" onSubmit={calculateBacklog} style={{ background: "#faf9f5", padding: "16px", borderRadius: "12px", marginBottom: "18px" }}>
                      <label>اسم المادة<input value={backlogSubject} onChange={e => setBacklogSubject(e.target.value)} required placeholder="مثال: الفيزياء / الكيمياء العضوية / الفقه" /></label>
                      <label>عدد الدروس أو المحاضرات المتراكمة<input type="number" min="1" value={backlogLessons} onChange={e => setBacklogLessons(e.target.value)} required placeholder="مثال: 12" /></label>
                      <label>عدد الأيام اللي عايزة تخلصيهم فيها<input type="number" min="1" value={backlogDays} onChange={e => setBacklogDays(e.target.value)} required placeholder="مثال: 6" /></label>
                      <button type="submit" className="primary" style={{ marginTop: "8px" }}>احسب خطة الإنقاذ</button>
                    </form>

                    {backlogPlan && (
                      <div style={{ background: "#ecfdf5", border: "1px solid #10b981", padding: "18px", borderRadius: "14px" }}>
                        <h3 style={{ color: "#065f46", margin: "0 0 8px 0" }}>خطتك المقترحة لإنهاء {backlogPlan.subject}:</h3>
                        <p style={{ margin: 0, fontSize: "0.95rem", color: "#047857", lineHeight: "1.8" }}>
                          عشان تخلصي <b>{backlogPlan.lessons} دروس</b> في خلال <b>{backlogPlan.days} أيام</b>، كل اللي مطلوب منكِ تذاكري <b>{backlogPlan.daily} {backlogPlan.daily === 1 ? "درس واحد" : "دروس"} يومياً</b> فقط! ابدئي دلوقتي وضعيهم في جدول مهامك اليومية.
                        </p>
                      </div>
                    )}
                  </section>
                )}

                {tab === "tasks" && !isDoctor && (
                  <section className="card">
                    <h2>جدول المهام ومؤقت المذاكرة (بلا حد ساعتين · ومنع مؤقتين معاً)</h2>
                    <form className="form inlineForm" onSubmit={createMyTask} style={{ marginBottom: "18px", background: "#faf9f5", padding: "15px", borderRadius: "12px" }}>
                      <h3>أضيفي مهمة جديدة</h3>
                      <label>عنوان المهمة<input value={myTaskTitle} onChange={e => setMyTaskTitle(e.target.value)} required placeholder="مثال: حفظ ورد القرآن / محاضرة فيزياء 3 ساعات" /></label>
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
                      <Empty>لم تضيفي أي مهام بعد.</Empty>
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
                                      {t.subject || "عام"} · الوقت الدقيق المحسوب فوراً: <b style={{ color: "#059669" }}>{formatDurationHoursMins(displayMinsForTask)}</b> ({formatClockFromSeconds(displaySecForTask)})
                                    </small>
                                  </div>
                                  <span className="points">نقاط الإثبات باعتماد الدكتور</span>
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
                      بعد ما تخلصي المهمة، اضغطي إرسال للدكتور وهيظهر لكِ إثبات الإنجاز لتصوير اللي ذاكرتيه وإرفاق صورته لاعتماد الإنجاز والنقاط:
                    </p>
                    {tasks.filter(t => (t.student_id === session.user.id || !t.student_id) && getTaskScheduleBucket(t) !== "expired").map(t => {
                      const sub = mySub(t.id);
                      const proofUrl = sub?.proof_image_url || t.proof_image_url;
                      return (
                        <div className="task" key={t.id}>
                          <div className="taskTop">
                            <div><b>{t.title}</b><small>{t.subject}</small></div>
                            <span className="points">يُعتمد من الدكتور</span>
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
                              <button type="button" className="primary small" onClick={() => openProofModal(t)}>تم إنجازها (إثبات الإنجاز وإرسال للدكتور)</button>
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
                      <p className="muted" style={{ marginBottom: "15px" }}>هنا يظهر الطلاب والطالبات الذين يشغلون مؤقت المذاكرة حالياً:</p>
                      {currentlyStudying.length === 0 ? (
                        <Empty>لا توجد جلسات مذاكرة نشطة حالياً. شغلي مؤقت إحدى مهامكِ لتدخلي قائمة النشطين الآن!</Empty>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          {currentlyStudying.map((st, i) => (
                            <div key={st.id || i} style={{ background: "#f0fdf4", border: "1px solid #10b981", padding: "12px 16px", borderRadius: "10px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                              <div>
                                <b style={{ color: "#065f46" }}>{st.name} (تذاكر الآن)</b>
                                <div style={{ fontSize: "0.85rem", color: "#334155", marginTop: "3px" }}>
                                  إجمالي مذاكرتها اليوم: <b>{formatDurationHoursMins(st.totalDayMins)}</b> · الجلسة الحالية: {formatDurationHoursMins(st.currentSessionMins)}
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
                        <h2 style={{ margin: 0 }}>سجل إنجازات وجلسات اليوم (من 5 الفجر — حساب فوري دقيق)</h2>
                        <span style={{ background: "#eff6ff", color: "#1d4ed8", padding: "4px 12px", borderRadius: "20px", fontSize: "0.82rem", fontWeight: "bold" }}>
                          يوم المذاكرة: {currentStudyDayKey}
                        </span>
                      </div>
                      <p className="muted" style={{ marginBottom: "15px" }}>إجمالي وقت المذاكرة والتركيز الدقيق لكل طالبة منذ بداية اليوم الساعة 5:00 فجراً (بدون انتظار اعتماد للساعات):</p>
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
                                    {idx === 0 ? "🥇 الأولى: " : `${idx + 1}. `}
                                    {info.name}
                                    {isMe ? " (أنتِ)" : ""}
                                  </b>
                                </div>
                                <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                                  <span className="points">الوقت الدقيق: {formatDurationHoursMins(info.totalMins)}</span>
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
                  <>
                    <SectionGuideCard tabKey="discussions" onOpenTour={() => { setTourStepIdx(0); setTourModalOpen(true); }} />
                    <section className="card">
                      <h2>منتدى وجروب المناقشات وتبادل الخبرات</h2>
                      <p className="muted" style={{ marginBottom: "15px" }}>مكان مخصص لطرح الأسئلة، الأفكار، ومناقشة مسائل المواد الدراسية مع الدكتور والزميلات.</p>
                      <form className="form" onSubmit={addDiscussion} style={{ marginBottom: "20px", background: "#faf9f5", padding: "15px", borderRadius: "12px" }}>
                        <h3>طرح موضوع أو سؤال جديد للمناقشة</h3>
                        <label>عنوان الموضوع أو السؤال<input value={newDiscTitle} onChange={e => setNewDiscTitle(e.target.value)} required placeholder="مثال: استفسار في مسألة كيمياء أو شرح فقه" /></label>
                        <label>التفاصيل<textarea value={newDiscBody} onChange={e => setNewDiscBody(e.target.value)} placeholder="اكتبي تفاصيل سؤالك أو موضوعكِ هنا لتراه الزميلات والدكتور..." /></label>
                        <button type="submit" className="primary small" style={{ marginTop: "5px" }}>نشر في جروب المناقشة</button>
                      </form>

                      {discussions.length === 0 ? (
                        <Empty>لا توجد مناقشات نشطة حالياً. ابدئي بطرح أول سؤال أو فكرة!</Empty>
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
                  </>
                )}

                {tab === "reports" && !isDoctor && (
                  <section className="card">
                    <h2>تقارير الأداء وإنجازاتك</h2>
                    {studentReports.length === 0 ? (
                      <Empty>لا توجد تقارير مسجلة بعد. تواصلي مع الدكتور للمزيد من التوجيهات.</Empty>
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
                    <h2>تواصل مع الدكتور / اسألي الدكتور</h2>
                    <p className="muted" style={{ marginBottom: "15px" }}>أسئلتكِ واستفساراتكِ هنا خاصة وترسل بشكل مباشر إلى الدكتور ليطلع عليها ويرد عليكِ.</p>
                    <form className="form" onSubmit={sendDoctorMessage} style={{ marginBottom: "20px", background: "#faf9f5", padding: "15px", borderRadius: "12px" }}>
                      <h3>إرسال رسالة أو استفسار خاص للدكتور</h3>
                      <label>عنوان الرسالة أو السؤال<input value={doctorMsgTitle} onChange={e => setDoctorMsgTitle(e.target.value)} required placeholder="مثال: استفسار بخصوص جدول المذاكرة اليوم" /></label>
                      <label>تفاصيل الرسالة<textarea value={doctorMsgBody} onChange={e => setDoctorMsgBody(e.target.value)} placeholder="اكتبي سؤالكِ أو استفساركِ هنا وسيطلع عليه الدكتور..." /></label>
                      <button type="submit" className="primary small" style={{ marginTop: "5px" }}>إرسال للدكتور</button>
                    </form>
                  </section>
                )}

                {tab === "ibadah" && !isDoctor && (
                  <section className="card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "10px" }}>
                      <div>
                        <h2 style={{ margin: 0 }}>جدول العبادات والورد اليومي</h2>
                        <p className="muted" style={{ margin: "4px 0 0" }}>حافظي على صلواتكِ الخمس، صلاة الضحى وقيام الليل، أذكار الصباح والمساء، وورد القرآن (+10 نقاط لكل عبادة)</p>
                      </div>
                      <button type="button" className="soft small" onClick={resetTodayIbadah}>
                        تصفير لليوم الجديد
                      </button>
                    </div>

                    <div style={{ background: "#f0fdf4", border: "1px solid #10b981", borderRadius: "14px", padding: "16px", marginBottom: "18px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                        <b style={{ color: "#065f46", fontSize: "1.02rem" }}>📖 متابعة ورد القرآن اليومي التلقائي</b>
                        <span style={{ background: "#10b981", color: "#fff", padding: "3px 12px", borderRadius: "20px", fontSize: "0.8rem", fontWeight: "bold" }}>
                          {isTodayWirdCompleted ? "✅ تم إتمام ورد اليوم" : "⏳ بانتظار إتمام ورد اليوم"}
                        </span>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px", marginBottom: "12px" }}>
                        <label style={{ fontSize: "0.84rem", fontWeight: "bold", color: "#064e3b" }}>
                          وحدة الورد اليومي
                          <select
                            value={quranTracker.unitType}
                            onChange={e =>
                              saveQuranTracker({
                                ...quranTracker,
                                unitType: e.target.value as "quarter" | "page" | "half_juz"
                              })
                            }
                            style={{ padding: "8px", borderRadius: "8px", border: "1px solid #6ee7b7", background: "#fff", width: "100%", marginTop: "4px" }}
                          >
                            <option value="quarter">ربع حزب يومياً</option>
                            <option value="page">صفحة يومياً</option>
                            <option value="half_juz">نصف جزء يومياً</option>
                          </select>
                        </label>

                        <label style={{ fontSize: "0.84rem", fontWeight: "bold", color: "#064e3b" }}>
                          نقطة بداية مخصصة (اختياري)
                          <input
                            value={quranTracker.customStartLabel}
                            onChange={e =>
                              saveQuranTracker({
                                ...quranTracker,
                                customStartLabel: e.target.value
                              })
                            }
                            placeholder="مثال: البقرة — الربع الأول"
                            style={{ marginTop: "4px", width: "100%" }}
                          />
                        </label>
                      </div>

                      <div style={{ background: "#ffffff", border: "1px solid #a7f3d0", borderRadius: "10px", padding: "12px", marginBottom: "12px", fontSize: "0.92rem", color: "#0f172a" }}>
                        <div><b>ورد اليوم المطلوب:</b> <span style={{ color: "#047857", fontWeight: "bold" }}>{todayWirdLabel}</span></div>
                        <div style={{ marginTop: "4px" }}><b>الورد القادم تلقائياً بعد الإتمام:</b> <span style={{ color: "#1d4ed8", fontWeight: "bold" }}>{nextDayWirdLabel}</span></div>
                      </div>

                      <button
                        type="button"
                        className="primary small"
                        disabled={isTodayWirdCompleted}
                        onClick={completeTodayQuranWird}
                      >
                        {isTodayWirdCompleted ? "تم تسجيل ورد اليوم والانتقال للورد القادم" : "إتمام ورد اليوم (+10 نقاط والانتقال للورد التالي)"}
                      </button>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px", marginTop: "15px" }}>
                      {[
                        { key: "fajr", label: "صلاة الفجر", icon: "🌅" },
                        { key: "duha", label: "صلاة الضحى", icon: "☀️" },
                        { key: "dhuhr", label: "صلاة الظهر", icon: "🌞" },
                        { key: "asr", label: "صلاة العصر", icon: "🌤️" },
                        { key: "maghrib", label: "صلاة المغرب", icon: "🌇" },
                        { key: "isha", label: "صلاة العشاء", icon: "🌃" },
                        { key: "qiyam", label: "صلاة قيام الليل", icon: "✨" },
                        { key: "azkarSabah", label: "أذكار الصباح", icon: "📖" },
                        { key: "azkarMasaa", label: "أذكار المساء", icon: "🌙" },
                        { key: "quran", label: "ورد القرآن اليومي", icon: "🕋" }
                      ].map(item => {
                        const checked = ibadah[item.key as keyof typeof ibadah];
                        return (
                          <div
                            key={item.key}
                            onClick={() => toggleIbadahKey(item.key as keyof typeof ibadah)}
                            style={{
                              background: checked ? "#ecfdf5" : "#f8fafc",
                              border: checked ? "2px solid #10b981" : "1px solid #cbd5e1",
                              padding: "14px",
                              borderRadius: "12px",
                              cursor: "pointer",
                              display: "flex",
                              alignItems: "center",
                              gap: "12px",
                              transition: "all 0.2s"
                            }}
                          >
                            <span style={{ fontSize: "1.5rem" }}>{item.icon}</span>
                            <div style={{ flex: 1 }}>
                              <b style={{ display: "block", color: "#101b36" }}>{item.label}</b>
                              <small style={{ color: checked ? "#059669" : "#64748b", fontWeight: checked ? "bold" : "normal" }}>
                                {checked ? "تم الإنجاز (+10 نقاط)" : "اضغطي لتسجيل الإتمام"}
                              </small>
                            </div>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {}}
                              style={{ width: "20px", height: "20px", accentColor: "#10b981" }}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {tab === "challenge_100" && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #38bdf8", borderRadius: "20px", padding: "24px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "18px" }}>
                      <div>
                        <span style={{ background: "rgba(56, 189, 248, 0.16)", color: "#38bdf8", padding: "3px 12px", borderRadius: "20px", fontSize: "0.78rem", fontWeight: "bold" }}>
                          ⚡ التحدي الجماعي — 100 ساعة خلال 12 يوماً
                        </span>
                        <h2 style={{ color: "#ffffff", margin: "6px 0 2px", fontSize: "1.35rem" }}>تحدي الـ 100 ساعة (12 يوم) وتتويج أول كاسرة للحاجز</h2>
                        <p style={{ margin: 0, fontSize: "0.86rem", color: "#94a3b8" }}>
                          بداية الدورة: <b>{challenge100Stats.challenge100StartKey || challenge100StartKey}</b> · اليوم <b>{challenge100Stats.elapsedDays}</b> من <b>{challenge100Stats.totalDays}</b> (متبقي {challenge100Stats.remainingDays} أيام) · حساب فوري دقيق
                        </p>
                      </div>
                      {isDoctor && (
                        <button type="button" className="soft small" onClick={handleReset100ChallengeWindow}>
                          بدء دورة 12 يوماً جديدة من اليوم
                        </button>
                      )}
                    </div>

                    {challenge100Stats.breakerName ? (
                      <div style={{ background: "linear-gradient(135deg, #78350f, #451a03)", border: "2px solid #fbbf24", borderRadius: "16px", padding: "16px 20px", marginBottom: "20px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                        <div>
                          <div style={{ color: "#fde68a", fontSize: "0.82rem", fontWeight: "bold" }}>👑 أول من كسر حاجز الـ 100 ساعة في التحدي</div>
                          <div style={{ color: "#ffffff", fontSize: "1.2rem", fontWeight: "900", marginTop: "2px" }}>
                            {challenge100Stats.breakerName} — وسام كاسرة الـ 100 ساعة الأولى
                          </div>
                        </div>
                        <span style={{ background: "#fbbf24", color: "#451a03", padding: "6px 14px", borderRadius: "20px", fontWeight: "900", fontSize: "0.85rem" }}>
                          🥇 كاسرة الحاجز
                        </span>
                      </div>
                    ) : (
                      <div style={{ background: "#1e293b", border: "1px dashed #fbbf24", borderRadius: "14px", padding: "14px 18px", marginBottom: "20px", fontSize: "0.9rem", color: "#fde68a" }}>
                        👑 سباق كسر حاجز الـ 100 ساعة مشتعل! أول طالبة تصل إلى 100 ساعة تركيز ستحصل تلقائياً على وسام وتاج كاسرة الـ 100 ساعة الأولى.
                      </div>
                    )}

                    {!isDoctor && (
                      <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "16px", padding: "18px", marginBottom: "22px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                          <b style={{ color: "#38bdf8", fontSize: "1.02rem" }}>تقدمكِ في التحدي: {challenge100Stats.myHours} / 100 ساعة ({challenge100Stats.myPct}%)</b>
                          <span style={{ color: challenge100Stats.onTrack ? "#34d399" : "#fbbf24", fontWeight: "bold", fontSize: "0.86rem" }}>
                            {challenge100Stats.onTrack ? "✅ ماشية على المعدل المطلوب أو أعلى" : `📌 المعدل المتوقع حتى اليوم: ${challenge100Stats.expectedHoursByToday} ساعة`}
                          </span>
                        </div>
                        <div style={{ width: "100%", background: "#0f172a", height: "14px", borderRadius: "7px", overflow: "hidden", marginBottom: "8px" }}>
                          <div style={{ width: `${challenge100Stats.myPct}%`, background: "linear-gradient(90deg, #38bdf8, #34d399)", height: "100%" }}></div>
                        </div>
                        <div style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                          المتبقي للوصول إلى 100 ساعة: <b>{challenge100Stats.myRemainingHours} ساعة</b> ({formatDurationHoursMins(challenge100Stats.myRemainingMins)})
                        </div>
                      </div>
                    )}

                    <h3 style={{ color: "#38bdf8", marginTop: 0, marginBottom: "12px" }}>ترتيب المتنافسات في تحدي الـ 100 ساعة</h3>
                    {challenge100Stats.ranked.length === 0 ? (
                      <p style={{ color: "#94a3b8" }}>لم يتم تسجيل ساعات في هذه الدورة بعد.</p>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                        {challenge100Stats.ranked.map((row, idx) => {
                          const isBreaker = row.studentId === challenge100Stats.breakerStudentId;
                          return (
                            <div
                              key={row.studentId}
                              style={{
                                background: isBreaker ? "rgba(251, 191, 36, 0.12)" : "#1e293b",
                                border: isBreaker ? "1.5px solid #fbbf24" : "1px solid #334155",
                                borderRadius: "12px",
                                padding: "14px 16px"
                              }}
                            >
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                                <div>
                                  <b style={{ color: "#fff", fontSize: "0.98rem" }}>
                                    {idx + 1}. {row.name}
                                  </b>
                                  {isBreaker && (
                                    <span style={{ marginRight: "8px", background: "#fbbf24", color: "#451a03", padding: "2px 8px", borderRadius: "12px", fontSize: "0.75rem", fontWeight: "900" }}>
                                      👑 أول كاسرة لـ 100 ساعة
                                    </span>
                                  )}
                                  {row.reached100 && !isBreaker && (
                                    <span style={{ marginRight: "8px", background: "rgba(52, 211, 153, 0.2)", color: "#34d399", padding: "2px 8px", borderRadius: "12px", fontSize: "0.75rem", fontWeight: "bold" }}>
                                      ⚡ حققت 100 ساعة
                                    </span>
                                  )}
                                </div>
                                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                                  <span style={{ color: "#34d399", fontWeight: "bold", fontSize: "0.9rem" }}>
                                    {row.hoursDecimal} ساعة ({formatDurationHoursMins(row.totalMins)}) · {row.pct}%
                                  </span>
                                  {isDoctor && !isBreaker && (
                                    <button
                                      type="button"
                                      className="soft small"
                                      onClick={() => handleSetFirstBreaker(row.studentId)}
                                    >
                                      تتويج كأول كاسرة لـ 100 ساعة
                                    </button>
                                  )}
                                </div>
                              </div>
                              <div style={{ width: "100%", background: "#0f172a", height: "8px", borderRadius: "4px", overflow: "hidden" }}>
                                <div style={{ width: `${row.pct}%`, background: isBreaker ? "#fbbf24" : "#38bdf8", height: "100%" }}></div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                )}

                {tab === "badges_hall" && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <h2 style={{ color: "#fbbf24", marginTop: 0 }}>🏅 شارات التميز، الألقاب، وكرسي الاعتراف الدراسي</h2>
                    <p style={{ color: "#94a3b8", fontSize: "0.88rem", marginBottom: "18px" }}>
                      اجمعي شارات التميز، اختاري اللقب الذي يظهر في ملفكِ، وشاركي في كرسي الاعتراف لتصحيح المسار بصدق وهدوء.
                    </p>

                    {!isDoctor && (
                      <div style={{ marginBottom: "24px" }}>
                        <div style={{ marginBottom: "12px", fontSize: "0.9rem", color: "#e2e8f0" }}>
                          اللقب المختار حالياً: <b style={{ color: "#fbbf24" }}>{selectedBadgeTitle}</b>
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "12px" }}>
                          {unlockedBadges.map(b => {
                            const isSelected = selectedBadgeTitle === b.title;
                            return (
                              <div
                                key={b.id}
                                style={{
                                  background: b.earned ? "#1e293b" : "#0f172a",
                                  border: isSelected ? "2px solid #fbbf24" : b.earned ? "1px solid #10b981" : "1px dashed #334155",
                                  borderRadius: "14px",
                                  padding: "14px",
                                  opacity: b.earned ? 1 : 0.72
                                }}
                              >
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                                  <span style={{ fontSize: "1.5rem" }}>{b.icon}</span>
                                  <span style={{ fontSize: "0.75rem", fontWeight: "bold", color: b.earned ? "#34d399" : "#94a3b8" }}>
                                    {b.earned ? "✅ مفتوحة" : "🔒 قيد التحقيق"}
                                  </span>
                                </div>
                                <b style={{ color: "#fff", display: "block", fontSize: "0.98rem" }}>{b.title}</b>
                                <small style={{ color: "#94a3b8", display: "block", margin: "4px 0 10px", lineHeight: "1.5" }}>{b.subtitle}</small>
                                <button
                                  type="button"
                                  className={isSelected ? "primary small" : "soft small"}
                                  onClick={() => handleSelectBadge(b.title)}
                                >
                                  {isSelected ? "اللقب مفعّل" : "تفعيل اللقب"}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div style={{ background: "#1e293b", border: "1px solid #475569", borderRadius: "16px", padding: "18px" }}>
                      <h3 style={{ color: "#38bdf8", marginTop: 0, marginBottom: "8px" }}>🪑 كرسي الاعتراف الدراسي</h3>
                      <p style={{ color: "#94a3b8", fontSize: "0.84rem", marginTop: 0, marginBottom: "14px" }}>
                        اكتبي بصراحة: إيه اللي أنجزتيه وإيه اللي عطّلكِ أو محتاجة فيه مساعدة عشان نعدّل الخطة من غير جلد ذات.
                      </p>
                      <form onSubmit={handleAddConfession} className="form">
                        <label style={{ color: "#cbd5e1" }}>
                          ما أنجزته اليوم
                          <input
                            value={confessionInput}
                            onChange={e => setConfessionInput(e.target.value)}
                            placeholder="مثال: خلصت ورد القرآن وحليت جزء من الواجب"
                            style={{ marginTop: "4px", background: "#0f172a", color: "#fff", border: "1px solid #334155" }}
                          />
                        </label>
                        <label style={{ color: "#cbd5e1" }}>
                          ما عطّلني أو شتّتني اليوم
                          <input
                            value={confessionBlocked}
                            onChange={e => setConfessionBlocked(e.target.value)}
                            placeholder="مثال: تأخرت في بدء أول مهمة أو كان في تراكمات"
                            style={{ marginTop: "4px", background: "#0f172a", color: "#fff", border: "1px solid #334155" }}
                          />
                        </label>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px" }}>
                          <label style={{ color: "#cbd5e1" }}>
                            مادة تحتاج تركيز أو مساعدة
                            <select
                              value={confessionHelpSubject}
                              onChange={e => setConfessionHelpSubject(e.target.value)}
                              style={{ padding: "8px", borderRadius: "8px", background: "#0f172a", color: "#fff", border: "1px solid #334155", width: "100%", marginTop: "4px" }}
                            >
                              {availableSubjects.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                            </select>
                          </label>
                          <label style={{ color: "#cbd5e1" }}>
                            هدف الغد الأساسي
                            <input
                              value={confessionTomorrowGoal}
                              onChange={e => setConfessionTomorrowGoal(e.target.value)}
                              placeholder="مثال: إنهاء الدرس المتراكم والبدء مبكراً"
                              style={{ marginTop: "4px", background: "#0f172a", color: "#fff", border: "1px solid #334155" }}
                            />
                          </label>
                        </div>
                        <label style={{ display: "flex", alignItems: "center", gap: "8px", color: "#cbd5e1", fontSize: "0.86rem", marginTop: "6px" }}>
                          <input
                            type="checkbox"
                            checked={confessionAnon}
                            onChange={e => setConfessionAnon(e.target.checked)}
                          />
                          نشر الاعتراف باسم مجهول (كرسي الاعتراف)
                        </label>
                        <button type="submit" className="primary small" style={{ marginTop: "8px", background: "#0284c7" }}>
                          تسجيل الاعتراف الدراسي
                        </button>
                      </form>

                      {confessionsList.length > 0 && (
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginTop: "18px" }}>
                          {confessionsList.map(c => (
                            <div key={c.id} style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "12px 14px" }}>
                              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem", color: "#94a3b8", marginBottom: "4px" }}>
                                <b style={{ color: "#38bdf8" }}>{c.author}</b>
                                <span>{c.dayKey}</span>
                              </div>
                              <pre style={{ margin: 0, whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: "0.88rem", color: "#e2e8f0", lineHeight: "1.6" }}>
                                {c.text}
                              </pre>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>
                )}

                {tab === "competitions" && (
                  <>
                    <SectionGuideCard tabKey="competitions" onOpenTour={() => { setTourStepIdx(0); setTourModalOpen(true); }} />

                    {pinnedHonoreeName && (
                      <section className="card" style={{ background: "linear-gradient(135deg, #fef3c7, #fffbeb)", border: "2px solid #f59e0b", marginBottom: "16px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                          <div>
                            <span style={{ background: "#f59e0b", color: "#fff", padding: "3px 10px", borderRadius: "20px", fontSize: "0.78rem", fontWeight: "bold" }}>
                              🏅 وسام تكريم اليوم المثبت من الدكتور ({currentStudyDayKey})
                            </span>
                            <h3 style={{ margin: "6px 0 2px", color: "#78350f", fontSize: "1.15rem" }}>
                              بطلة اليوم المكرّمة: {pinnedHonoreeName}
                            </h3>
                            <p style={{ margin: 0, fontSize: "0.85rem", color: "#92400e" }}>
                              تكريم خاص من الدكتور عمر جمال تقديراً للالتزام والإنجاز المتميز خلال اليوم.
                            </p>
                          </div>
                        </div>
                      </section>
                    )}

                    <section className="card" style={{ marginBottom: "16px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                        <h2 style={{ margin: 0 }}>أبطال اليوم ({currentStudyDayKey})</h2>
                        <span style={{ background: "#ecfdf5", color: "#047857", padding: "4px 12px", borderRadius: "20px", fontSize: "0.8rem", fontWeight: "bold" }}>
                          يتجدد تلقائياً الساعة 5:00 فجراً · حساب فوري دقيق
                        </span>
                      </div>
                      <p className="muted" style={{ marginBottom: "14px" }}>
                        ترتيب الطالبات حسب إجمالي وقت المذاكرة الدقيق اليوم منذ الساعة 5:00 فجراً:
                      </p>
                      {dailyHonorStats.length === 0 ? (
                        <Empty>لا توجد جلسات مسجلة لليوم حتى الآن.</Empty>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          {dailyHonorStats.map(([uid, info], idx) => (
                            <div key={uid} className="listrow" style={{ alignItems: "center" }}>
                              <div>
                                <b>
                                  {idx === 0 ? "🥇 " : idx === 1 ? "🥈 " : idx === 2 ? "🥉 " : `${idx + 1}. `}
                                  {info.name}
                                  {pinnedDayHonoreeId === uid ? " · 🏅 وسام اليوم" : ""}
                                </b>
                              </div>
                              <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                                <span className="points">{formatDurationHoursMins(info.totalMins)}</span>
                                {isDoctor && (
                                  <button
                                    type="button"
                                    className={pinnedDayHonoreeId === uid ? "primary small" : "soft small"}
                                    disabled={honoringStudentId === uid}
                                    onClick={() => pinDailyMedal(uid)}
                                  >
                                    {pinnedDayHonoreeId === uid ? "مثبت كبطلة اليوم" : "تثبيت وسام تكريم اليوم"}
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <div className="grid2" style={{ marginBottom: "16px" }}>
                      <section className="card">
                        <h3>أبطال الأسبوع (آخر 7 أيام)</h3>
                        {weeklyHonorStats.length === 0 ? (
                          <Empty>لا توجد بيانات أسبوعية كافية بعد.</Empty>
                        ) : (
                          weeklyHonorStats.slice(0, 8).map(([uid, info], idx) => (
                            <div className="listrow" key={uid}>
                              <span>{idx === 0 ? "🏆 " : `${idx + 1}. `}{info.name}</span>
                              <span className="points">{formatDurationHoursMins(info.totalMins)}</span>
                            </div>
                          ))
                        )}
                      </section>

                      <section className="card">
                        <h3>أبطال الشهر الحالي</h3>
                        {monthlyHonorStats.length === 0 ? (
                          <Empty>لا توجد بيانات شهرية كافية بعد.</Empty>
                        ) : (
                          monthlyHonorStats.slice(0, 8).map(([uid, info], idx) => (
                            <div className="listrow" key={uid}>
                              <span>{idx === 0 ? "👑 " : `${idx + 1}. `}{info.name}</span>
                              <span className="points">{formatDurationHoursMins(info.totalMins)}</span>
                            </div>
                          ))
                        )}
                      </section>
                    </div>

                    <section className="card">
                      <h2>لوحة الشرف العامة والنقاط</h2>
                      {leaderboard.length === 0 ? <Empty>لا توجد نقاط مسجلة بعد.</Empty> : leaderboard.map((r, i) => (
                        <div className="listrow" key={i}>
                          <span>{i === 0 ? "🥇 " : i === 1 ? "🥈 " : i === 2 ? "🥉 " : `${i + 1}. `}{r.student_name}</span>
                          <span className="points">{r.total_points} نقطة</span>
                        </div>
                      ))}
                    </section>
                  </>
                )}

                {tab === "notifications" && !isDoctor && (
                  <section className="card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "12px" }}>
                      <h2 style={{ margin: 0 }}>الإشعارات والتنبيهات</h2>
                      {notifications.length > 0 && (
                        <button type="button" className="soft small" onClick={markAllNotificationsRead}>
                          تحديد الكل كمقروء
                        </button>
                      )}
                    </div>
                    {notifications.length === 0 ? <Empty>لا توجد إشعارات جديدة.</Empty> : notifications.map(n => (
                      <div className="listrow" key={n.id}>
                        <div><b>{n.title}</b><small>{n.body}</small></div>
                        <span>{n.is_read ? "مقروء" : "جديد"}</span>
                      </div>
                    ))}
                  </section>
                )}

                {tab === "profile" && !isDoctor && (
                  <section className="card">
                    <h2>ملفي الشخصي</h2>
                    <p>الاسم: <b>{profile.full_name}</b></p>
                    <p>اللقب المفعّل: <b style={{ color: "#d97706" }}>{selectedBadgeTitle}</b></p>
                    <p>المستوى الحالي: <b>{levelInfo.title} ({levelInfo.stage})</b></p>
                    <p>مجموع النقاط: <b>{totalPoints} نقطة</b></p>
                    <p>إجمالي ساعات التركيز اليوم: <b>{formatDurationHoursMins(currentStudentFocusMinsToday)}</b></p>
                  </section>
                )}

                {tab === "daily_report" && isDoctor && (
                  <section className="card" style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "20px", padding: "24px" }}>
                    <h2 style={{ color: "#38bdf8", marginTop: 0 }}>إرسال تقرير إنجاز اليوم للطالبة 📋</h2>
                    <p style={{ color: "#94a3b8", fontSize: "0.9rem", marginBottom: "18px" }}>
                      اختاري الطالبة، وسيقوم النظام تلقائياً بتجميع مهامها المنجزة والمتأجلة وساعات تركيزها ونقاطها وصياغة تقرير متكامل؛ يمكنكِ إضافة ملاحظة أو تعديل النقاط وإرساله فوراً.
                    </p>
                    <form onSubmit={sendStudentAchievementReport} className="form" style={{ background: "#1e293b", padding: "18px", borderRadius: "14px", border: "1px solid #334155" }}>
                      <label style={{ color: "#cbd5e1" }}>
                        اختاري الطالبة
                        <select
                          value={achStudentId}
                          onChange={e => {
                            const sid = e.target.value;
                            setAchStudentId(sid);
                            const lbRow = leaderboard.find((l: any) => l.student_id === sid);
                            const curPts = sid ? (bonusPointsByStudent[sid] ?? Number(lbRow?.total_points) ?? 0) : 0;
                            setAchPointsInput(sid ? String(curPts) : "");
                          }}
                          required
                          style={{ padding: "10px", borderRadius: "8px", background: "#0f172a", color: "#fff", border: "1px solid #334155", width: "100%", marginTop: "4px" }}
                        >
                          <option value="">-- اختاري طالبة --</option>
                          {members.filter(m => m.status === "active").map(m => (
                            <option key={m.student_id} value={m.student_id}>{m.student?.full_name || m.student_id}</option>
                          ))}
                        </select>
                      </label>

                      <label style={{ color: "#cbd5e1", marginTop: "10px" }}>
                        النقاط (اختياري — اتركيه كما هو أو عدّليه لإضافة مكافأة نقاط جديدة)
                        <input
                          type="number"
                          value={achPointsInput}
                          onChange={e => setAchPointsInput(e.target.value)}
                          placeholder="مثال: 50"
                          style={{ marginTop: "4px", background: "#0f172a", color: "#fff", border: "1px solid #334155" }}
                        />
                      </label>

                      <label style={{ color: "#cbd5e1", marginTop: "10px" }}>
                        رسالة أو ملاحظة تشجيعية إضافية للطالبة (اختياري)
                        <textarea
                          rows={3}
                          value={achDoctorNote}
                          onChange={e => setAchDoctorNote(e.target.value)}
                          placeholder="لو تركتِه فارغاً سيُكتب تلقائياً رسالة تشجيع مناسبة لإنجازها اليوم..."
                          style={{ marginTop: "4px", background: "#0f172a", color: "#fff", border: "1px solid #334155", borderRadius: "8px", padding: "10px", width: "100%" }}
                        />
                      </label>

                      {achStudentId && (() => {
                        const parsedPts = achPointsInput.trim() !== "" ? Number(achPointsInput) : undefined;
                        const preview = buildAutomaticStudentAchievementReport(achStudentId, parsedPts, achDoctorNote);
                        return (
                          <div style={{ marginTop: "16px", background: "#0f172a", border: "1px solid #38bdf8", borderRadius: "12px", padding: "14px" }}>
                            <div style={{ color: "#38bdf8", fontWeight: "bold", marginBottom: "8px", fontSize: "0.92rem" }}>
                              معاينة التقرير التلقائي: {preview.title}
                            </div>
                            <pre style={{ margin: 0, whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: "0.86rem", color: "#e2e8f0", lineHeight: "1.75" }}>
                              {preview.body}
                            </pre>
                          </div>
                        );
                      })()}

                      <button type="submit" className="primary" disabled={achSending || !achStudentId} style={{ marginTop: "14px", background: "#10b981", color: "#fff" }}>
                        {achSending ? "جارٍ إرسال التقرير..." : "إرسال تقرير الإنجاز للطالبة"}
                      </button>
                    </form>
                  </section>
                )}

                {tab === "requests" && isDoctor && (
                  <section className="card">
                    <h2>طلبات الانضمام للمنصة</h2>
                    {members.filter(m => m.status === "pending").length === 0 ? <Empty>لا توجد طلبات معلقة.</Empty> : members.filter(m => m.status === "pending").map(m => (
                      <div className="listrow" key={m.id}>
                        <div><b>{m.student?.full_name || "طالبة"}</b><small>بانتظار الموافقة</small></div>
                        <div className="actions">
                          <button type="button" className="primary small" onClick={() => reviewMember(m.id, "active")}>قبول</button>
                          <button type="button" className="danger small" onClick={() => reviewMember(m.id, "rejected")}>رفض</button>
                        </div>
                      </div>
                    ))}
                  </section>
                )}

                {tab === "reviews" && isDoctor && (
                  <section className="card">
                    <h2>مراجعة إنجازات الطالبات وإثباتات المهام</h2>
                    {submissions.length === 0 ? <Empty>لا توجد إنجازات مرسلة.</Empty> : submissions.map(s => {
                      const proofUrl = s.proof_image_url || s.task?.proof_image_url;
                      return (
                        <div className="listrow" key={s.id} style={{ alignItems: "flex-start" }}>
                          <div>
                            <b>{s.student?.full_name || "طالبة"} · {s.task?.title || "مهمة"}</b>
                            <small>الحالة: {s.status}</small>
                            {proofUrl && (
                              <div style={{ marginTop: "8px" }}>
                                <a href={proofUrl} target="_blank" rel="noreferrer">
                                  <img
                                    src={proofUrl}
                                    alt="إثبات الإنجاز"
                                    style={{ maxWidth: "180px", maxHeight: "140px", borderRadius: "8px", border: "1px solid #cbd5e1", objectFit: "cover" }}
                                  />
                                </a>
                              </div>
                            )}
                          </div>
                          {s.status === "submitted" && (
                            <div className="actions">
                              <button type="button" className="primary small" onClick={() => reviewSubmission(s.id, "approved")}>اعتماد</button>
                              <button type="button" className="danger small" onClick={() => reviewSubmission(s.id, "rejected")}>رفض</button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </section>
                )}

                {tab === "announcements" && isDoctor && (
                  <section className="card">
                    <h2>الإعلانات</h2>
                    {announcements.map(a => <div className="listrow" key={a.id}><div><b>{a.title}</b><small>{a.body}</small></div></div>)}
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
            background: "rgba(15, 23, 42, 0.7)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 9999
          }}
        >
          <div
            className="card"
            style={{
              width: "100%",
              maxWidth: "460px",
              background: "#ffffff",
              borderRadius: "16px",
              padding: "22px",
              boxShadow: "0 20px 40px rgba(0,0,0,0.25)"
            }}
          >
            <h3 style={{ marginTop: 0, color: "#101b36" }}>إثبات الإنجاز للمهمة</h3>
            <p className="muted" style={{ marginTop: "4px", marginBottom: "14px" }}>
              المهمة: <b>{proofTask.title}</b> — صوّري اللي ذاكرتيه وارفعيه قبل الإرسال للدكتور:
            </p>

            <label style={{ display: "block", fontSize: "0.9rem", fontWeight: "bold", marginBottom: "8px" }}>
              اختاري صورة إثبات الإنجاز (إجباري)
              <input
                type="file"
                accept="image/*"
                onChange={handleProofFileSelect}
                style={{ marginTop: "6px", width: "100%" }}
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

            <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", marginTop: "16px" }}>
              <button type="button" className="soft small" disabled={proofSubmitting} onClick={closeProofModal}>
                إلغاء
              </button>
              <button
                type="button"
                className="primary small"
                disabled={proofSubmitting || !proofFile}
                onClick={confirmProofAndSubmitTask}
              >
                {proofSubmitting ? "جارٍ الرفع والإرسال..." : "تأكيد وإرسال للدكتور"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* نافذة تشجيع وفرحة بعد إتمام مهمة أو مهمة يومية */}
      {cheerModalMessage && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.65)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 9998
          }}
        >
          <div
            className="card qemma-cloud-intro"
            style={{
              width: "100%",
              maxWidth: "440px",
              background: "linear-gradient(135deg, #064e3b, #0f172a)",
              color: "#ffffff",
              border: "2px solid #34d399",
              borderRadius: "20px",
              padding: "24px",
              textAlign: "center",
              boxShadow: "0 20px 45px rgba(0,0,0,0.35)"
            }}
          >
            <div style={{ fontSize: "2.6rem", marginBottom: "8px" }}>🎉🌟</div>
            <h3 style={{ margin: "0 0 8px", color: "#6ee7b7", fontSize: "1.2rem" }}>إنجاز يستاهل التحية!</h3>
            <p style={{ margin: "0 0 18px", fontSize: "0.98rem", lineHeight: "1.8", color: "#f8fafc" }}>
              {cheerModalMessage}
            </p>
            <button
              type="button"
              className="primary small"
              style={{ background: "#10b981", color: "#fff", padding: "8px 20px" }}
              onClick={() => setCheerModalMessage("")}
            >
              يلا نكمل بحماس!
            </button>
          </div>
        </div>
      )}

      {confirmState && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.7)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 10000
          }}
        >
          <div
            className="card"
            style={{
              width: "100%",
              maxWidth: "420px",
              background: "#ffffff",
              borderRadius: "16px",
              padding: "22px",
              boxShadow: "0 20px 40px rgba(0,0,0,0.25)"
            }}
          >
            <h3 style={{ marginTop: 0, color: "#101b36" }}>{confirmState.title}</h3>
            <p className="muted" style={{ marginTop: "6px", marginBottom: "18px", lineHeight: "1.6" }}>
              {confirmState.description}
            </p>
            <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="soft small"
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

      {azkarModalType && (
        <div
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
            className="card"
            style={{
              width: "100%",
              maxWidth: "520px",
              maxHeight: "85vh",
              overflowY: "auto",
              background: "#ffffff",
              borderRadius: "18px",
              padding: "24px",
              boxShadow: "0 24px 48px rgba(0,0,0,0.3)"
            }}
          >
            <h3 style={{ marginTop: 0, color: "#101b36" }}>
              {azkarModalType === "sabah" ? "☀️ أذكار الصباح" : "🌙 أذكار المساء"}
            </h3>
            <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "14px", fontSize: "0.94rem", lineHeight: "1.9", color: "#1e293b", marginBottom: "18px" }}>
              <p style={{ marginTop: 0 }}>
                • <b>آية الكرسي:</b> اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ...
              </p>
              <p>
                • <b>المعوذات (3 مرات):</b> قل هو الله أحد، قل أعوذ برب الفلق، قل أعوذ برب الناس.
              </p>
              <p>
                • <b>سيد الاستغفار:</b> اللهم أنت ربي لا إله إلا أنت، خلقتني وأنا عبدك، وأنا على عهدك ووعدك ما استطعت...
              </p>
              <p style={{ marginBottom: 0 }}>
                • <b>رضيت بالله رباً (3 مرات):</b> رضيت بالله ربّاً، وبالإسلام ديناً، وبمحمّد صلّى الله عليه وسلّم نبيّاً.
              </p>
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
                {azkarModalType === "sabah" ? "أتممت أذكار الصباح (+10 نقاط)" : "أتممت أذكار المساء (+10 نقاط)"}
              </button>
            </div>
          </div>
        </div>
      )}

      {tourModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.75)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 10001
          }}
        >
          {(() => {
            const steps = [
              {
                badge: "الخطوة 1 من 5 · البداية الصح",
                title: "أهلاً بيكِ في منصة تيم متابعة دكتور عمر جمال",
                body: "المنصة اتعملت عشان تذاكري بتركيز ومن غير تشتت من غير ما تضيعي وقتك على موبايلات أو تطبيقات تقيلة. يوم المذاكرة بيبدأ الساعة 5:00 فجراً بتوقيت القاهرة، والساعات بتتحسب فوري بالدقة، وإثبات الإنجاز والنقاط بيعتمدهم دكتور عمر.",
                targetTab: "home"
              },
              {
                badge: "الخطوة 2 من 5 · جدول المهام والمؤقت",
                title: "شغلي المؤقت من جوه المهمة نفسها",
                body: "سجلي مهمتك والمادة، وشغلي المؤقت من جوه المهمة نفسها عشان وقتك يتحسب صح. لو شغّلتِ مؤقت مهمة تانية القديم بيتقفل تلقائي، والوقت بيتحسب كامل من غير قفل عند ساعتين (مثلاً محاضرة 3 ساعات تتحسب كاملة) مع حماية تلقائية من الجلسات الخيالية.",
                targetTab: "tasks"
              },
              {
                badge: "الخطوة 3 من 5 · إثبات الإنجاز واعتماد النقاط",
                title: "بعد ما تخلصي.. ابعتي صورة الإثبات للدكتور",
                body: "صوّري صفحة حل أو ملخص أو ملاحظات واضحة للي ذاكرتيه فعلاً، وارفعيه على المهمة عشان الدكتور يراجع ويعتمد الإنجاز والنقاط.",
                targetTab: "submission"
              },
              {
                badge: "الخطوة 4 من 5 · العبادات وتحدي الـ 100 ساعة",
                title: "ظبطي عباداتك ونافسِي على الـ 100 ساعة",
                body: "سجلي صلواتك والضحى وقيام الليل والأذكار وورد القرآن أول بأول، وتابعي تقدمكِ في تحدي الـ 100 ساعة خلال 12 يوماً عشان تتوجي لو كنتِ أول كاسرة للحاجز.",
                targetTab: "challenge_100"
              },
              {
                badge: "الخطوة 5 من 5 · تقرير اليوم والتواصل مع الدكتور",
                title: "سجلي إنجاز اليوم وخطة بكرة وتواصلي مع الدكتور",
                body: "اكتبي الكتب وعدد الأسئلة أو الأجزاء في [إنجاز اليوم] و[خطة الغد]، وابعتي تقرير اليوم للدكتور، ولو عندكِ سؤال خاص تواصلي مع الدكتور مباشرة.",
                targetTab: isDoctor ? "doctor_inbox" : "doctor_chat"
              }
            ];
            const curStep = steps[tourStepIdx] || steps[0];
            return (
              <div
                className="card"
                style={{
                  width: "100%",
                  maxWidth: "520px",
                  background: "#ffffff",
                  borderRadius: "18px",
                  padding: "24px",
                  boxShadow: "0 24px 48px rgba(0,0,0,0.3)"
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                  <span style={{ background: "#e0f2fe", color: "#0369a1", padding: "3px 10px", borderRadius: "20px", fontSize: "0.78rem", fontWeight: "bold" }}>
                    {curStep.badge}
                  </span>
                  <button type="button" className="soft small" onClick={() => setTourModalOpen(false)}>
                    إغلاق
                  </button>
                </div>
                <h3 style={{ margin: "6px 0 10px", color: "#0f172a", fontSize: "1.18rem" }}>{curStep.title}</h3>
                <p style={{ margin: "0 0 18px", fontSize: "0.94rem", lineHeight: "1.8", color: "#334155" }}>
                  {curStep.body}
                </p>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                  <button
                    type="button"
                    className="soft small"
                    onClick={() => {
                      setTab(curStep.targetTab);
                      setTourModalOpen(false);
                    }}
                  >
                    الذهاب إلى هذا القسم
                  </button>
                  <div style={{ display: "flex", gap: "8px" }}>
                    {tourStepIdx > 0 && (
                      <button type="button" className="soft small" onClick={() => setTourStepIdx(i => i - 1)}>
                        السابق
                      </button>
                    )}
                    {tourStepIdx < steps.length - 1 ? (
                      <button type="button" className="primary small" onClick={() => setTourStepIdx(i => i + 1)}>
                        التالي
                      </button>
                    ) : (
                      <button type="button" className="primary small" onClick={() => setTourModalOpen(false)}>
                        فهمت وبدأت
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </main>
  );
}

function SectionGuideCard({ tabKey, onOpenTour }: { tabKey: string; onOpenTour: () => void }) {
  const guide = SECTION_GUIDES[tabKey];
  if (!guide) return null;
  return (
    <div style={{ background: "#f0f9ff", border: "1px solid #bae6fd", borderRadius: "14px", padding: "14px 18px", marginBottom: "16px", color: "#0f172a" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "6px" }}>
        <b style={{ color: "#0369a1", fontSize: "0.96rem" }}>دليل القسم: {guide.title}</b>
        <button type="button" className="soft small" onClick={onOpenTour}>
          تعالى أعرفك على المنصة
        </button>
      </div>
      <div style={{ fontSize: "0.86rem", lineHeight: "1.7", color: "#1e293b" }}>
        <div><b>ماذا تفعلين هنا:</b> {guide.whatYouDo}</div>
        <div><b>كيف تستخدمينه صح:</b> {guide.howToUseRight}</div>
        <div><b>كيف تصلين للدكتور من هنا:</b> {guide.howToReachDoctor}</div>
      </div>
    </div>
  );
}

function Brand() { return <div className="brand"><span className="mark">ق</span><div><b>منصة القمة</b><small>متابعة دكتور عمر جمال</small></div></div>; }
function Stat({ label, value }: { label: string; value: string | number }) { return <div className="stat card"><span>{label}</span><b>{value}</b></div>; }
function Empty({ children }: { children: ReactNode }) { return <p className="muted empty">{children}</p>; }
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
        >
          إغلاق
        </button>
      )}
    </div>
  );
}
