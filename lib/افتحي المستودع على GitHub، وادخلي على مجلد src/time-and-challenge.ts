import {
  AuditLogEntry,
  BadgeDefinition,
  CHALLENGE_100_CONFIG,
  PLATFORM_BADGES,
  StudyDayKey,
} from "./platform-config";

export interface FocusIntervalInput {
  id: string;
  startIso: string;
  endIso?: string | null;
  isBreak?: boolean;
  approvedByDoctor?: boolean;
  minutesOverride?: number | null;
}

export interface Challenge100Summary {
  startKey: StudyDayKey;
  targetHours: number;
  durationDays: number;
  approvedHours: number;
  remainingHours: number;
  progressPercent: number;
  daysElapsed: number;
  daysRemaining: number;
  requiredDailyHoursRemaining: number;
}

/**
 * يحسب مفتاح يوم المذاكرة بصيغة YYYY-MM-DD بتوقيت القاهرة،
 * مع اعتبار بداية اليوم الجديد الساعة 05:00 فجراً.
 */
export function getStudyDayKey(
  dateInput: Date | string = new Date(),
  clockOffsetMs = 0
): StudyDayKey {
  const baseDate =
    typeof dateInput === "string" ? new Date(dateInput) : new Date(dateInput.getTime());
  const adjusted = new Date(baseDate.getTime() + clockOffsetMs);

  const cairoParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(adjusted);

  const map = Object.fromEntries(
    cairoParts
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, Number(p.value)])
  );

  const calendarDate = new Date(
    Date.UTC(map.year || 2026, (map.month || 1) - 1, map.day || 1)
  );
  const hour = map.hour ?? 0;

  // من منتصف الليل حتى 04:59 فجراً يُحسب ضمن يوم المذاكرة السابق
  if (hour < CHALLENGE_100_CONFIG.resetHourCairo) {
    calendarDate.setUTCDate(calendarDate.getUTCDate() - 1);
  }

  return calendarDate.toISOString().slice(0, 10);
}

/**
 * يحسب دقائق التركيز الفعلي بدقة:
 * - يستبعد فترات الاستراحة (isBreak === true)
 * - يمنع تكرار نفس الـ id
 * - يدعم الاعتماد اليدوي من الدكتور (minutesOverride)
 */
export function calculateVerifiedMinutes(
  intervals: FocusIntervalInput[],
  options?: { onlyApprovedByDoctor?: boolean; nowMs?: number }
): number {
  const onlyApproved = options?.onlyApprovedByDoctor ?? false;
  const nowMs = options?.nowMs ?? Date.now();
  const seenIds = new Set<string>();
  let totalMinutes = 0;

  for (const item of intervals) {
    if (!item || item.isBreak) continue;
    if (seenIds.has(item.id)) continue;
    seenIds.add(item.id);

    if (onlyApproved && !item.approvedByDoctor) continue;

    if (typeof item.minutesOverride === "number" && item.minutesOverride >= 0) {
      totalMinutes += item.minutesOverride;
      continue;
    }

    const startMs = Date.parse(item.startIso);
    const endMs = item.endIso ? Date.parse(item.endIso) : nowMs;

    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      continue;
    }

    const diffMinutes = Math.floor((endMs - startMs) / 60000);
    totalMinutes += Math.max(0, diffMinutes);
  }

  return totalMinutes;
}

/**
 * يجهز ملخص تحدي 100 ساعة خلال 12 يوماً بناءً على الساعات المعتمدة.
 */
export function buildChallenge100Summary(params: {
  startKey: StudyDayKey;
  currentDayKey: StudyDayKey;
  approvedMinutes: number;
  customTargetHours?: number;
}): Challenge100Summary {
  const targetHours =
    params.customTargetHours && params.customTargetHours > 0
      ? params.customTargetHours
      : CHALLENGE_100_CONFIG.targetHours;
  const durationDays = CHALLENGE_100_CONFIG.durationDays;

  const startMs = Date.parse(`${params.startKey}T00:00:00Z`);
  const currentMs = Date.parse(`${params.currentDayKey}T00:00:00Z`);
  const rawDiffDays =
    Number.isNaN(startMs) || Number.isNaN(currentMs)
      ? 0
      : Math.floor((currentMs - startMs) / 86400000);

  const daysElapsed = Math.min(durationDays, Math.max(1, rawDiffDays + 1));
  const daysRemaining = Math.max(0, durationDays - daysElapsed);

  const approvedHours = Number((Math.max(0, params.approvedMinutes) / 60).toFixed(2));
  const remainingHours = Number(Math.max(0, targetHours - approvedHours).toFixed(2));
  const progressPercent = Math.min(
    100,
    Number(((approvedHours / targetHours) * 100).toFixed(1))
  );

  const divisorDays = Math.max(1, daysRemaining);
  const requiredDailyHoursRemaining = Number(
    (remainingHours / divisorDays).toFixed(2)
  );

  return {
    startKey: params.startKey,
    targetHours,
    durationDays,
    approvedHours,
    remainingHours,
    progressPercent,
    daysElapsed,
    daysRemaining,
    requiredDailyHoursRemaining,
  };
}

/**
 * يرجع الشارات المستحقة للطالب حسب الساعات المعتمدة.
 */
export function getEarnedBadges(approvedHours: number): BadgeDefinition[] {
  const safeHours = Math.max(0, approvedHours);
  return PLATFORM_BADGES.filter((badge) => safeHours >= badge.minApprovedHours);
}

/**
 * ينشئ سجل تدقيق منسق لأي إجراء إداري أو تعديل مهم.
 */
export function createAuditLogEntry(
  entry: Omit<AuditLogEntry, "id" | "createdAtIso">
): AuditLogEntry {
  return {
    ...entry,
    id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    createdAtIso: new Date().toISOString(),
  };
}
