import type { SupabaseClient } from "@supabase/supabase-js";
import { AuditLogEntry } from "./platform-config";
import { FocusIntervalInput } from "./time-and-challenge";

export interface StudentChallengeRecord {
  userId: string;
  studentName: string;
  challengeStartDayKey: string;
  targetHours: number;
  approvedMinutes: number;
  earnedBadges: string[];
}

/**
 * يقرأ جلسات التركيز المعتمدة وغير المعتمدة (مع استبعاد الاستراحات).
 */
export async function fetchStudentFocusIntervals(
  supabase: SupabaseClient,
  userId: string
): Promise<FocusIntervalInput[]> {
  const { data, error } = await supabase
    .from("study_sessions")
    .select("id, started_at, ended_at, is_break, approved_by_doctor, approved_minutes")
    .eq("user_id", userId)
    .order("started_at", { ascending: false });

  if (error || !data) {
    return [];
  }

  return data.map((row) => ({
    id: String(row.id),
    startIso: String(row.started_at),
    endIso: row.ended_at ? String(row.ended_at) : null,
    isBreak: Boolean(row.is_break),
    approvedByDoctor: Boolean(row.approved_by_doctor),
    minutesOverride:
      typeof row.approved_minutes === "number" ? row.approved_minutes : null,
  }));
}

/**
 * يقرأ أحدث سجلات التدقيق الإداري من جدول audit_logs.
 */
export async function fetchRecentAuditLogs(
  supabase: SupabaseClient,
  limit = 25
): Promise<AuditLogEntry[]> {
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id, actor_role, actor_name, action_type, target_id, details, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error || !data) {
    return [];
  }

  return data.map((row) => ({
    id: String(row.id),
    actorRole: (row.actor_role as AuditLogEntry["actorRole"]) || "system",
    actorName: String(row.actor_name),
    actionType: row.action_type as AuditLogEntry["actionType"],
    targetId: String(row.target_id),
    details: String(row.details),
    createdAtIso: String(row.created_at),
  }));
}

/**
 * يحفظ سجل تدقيق جديد في جدول audit_logs.
 */
export async function insertAuditLogToDb(
  supabase: SupabaseClient,
  entry: AuditLogEntry
): Promise<boolean> {
  const { error } = await supabase.from("audit_logs").insert({
    actor_role: entry.actorRole,
    actor_name: entry.actorName,
    action_type: entry.actionType,
    target_id: entry.targetId,
    details: entry.details,
    created_at: entry.createdAtIso,
  });

  return !error;
}

/**
 * يحدّث الشارات المكتسبة للطالب في جدول profiles.
 */
export async function updateStudentBadgesInDb(
  supabase: SupabaseClient,
  userId: string,
  badgeIds: string[]
): Promise<boolean> {
  const { error } = await supabase
    .from("profiles")
    .update({ earned_badges: badgeIds })
    .eq("id", userId);

  return !error;
}
