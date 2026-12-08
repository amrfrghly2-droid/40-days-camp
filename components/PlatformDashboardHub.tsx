"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  AuditLogEntry,
  DARK_PREMIUM_THEME,
  PLATFORM_BADGES,
} from "../lib/platform-config";
import {
  buildChallenge100Summary,
  calculateVerifiedMinutes,
  createAuditLogEntry,
  FocusIntervalInput,
  getEarnedBadges,
  getStudyDayKey,
} from "../lib/time-and-challenge";
import {
  fetchRecentAuditLogs,
  fetchStudentFocusIntervals,
  insertAuditLogToDb,
  StudentChallengeRecord,
  updateStudentBadgesInDb,
} from "../lib/supabase-sync";
import { ChallengeAndAuditPanel } from "./ChallengeAndAuditPanel";
import { DoctorReviewPanel, StudentReviewItem } from "./DoctorReviewPanel";
import {
  LeaderboardAndTitlesPanel,
  LeaderboardStudentItem,
} from "./LeaderboardAndTitlesPanel";

interface PlatformDashboardHubProps {
  supabase?: SupabaseClient | null;
  currentUserId: string;
  currentUserName: string;
  isDoctor?: boolean;
  challengeStartDayKey?: string;
  studentsRoster?: StudentChallengeRecord[];
}

export function PlatformDashboardHub({
  supabase = null,
  currentUserId,
  currentUserName,
  isDoctor = false,
  challengeStartDayKey = "2026-12-08",
  studentsRoster = [],
}: PlatformDashboardHubProps) {
  const theme = DARK_PREMIUM_THEME;
  const [activeTab, setActiveTab] = useState<"challenge" | "doctor" | "leaderboard">("challenge");
  const [intervals, setIntervals] = useState<FocusIntervalInput[]>([]);
  const [manualApprovedBonusMinutes, setManualApprovedBonusMinutes] = useState<number>(0);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [syncStatus, setSyncStatus] = useState<string>("جاهز");

  const currentStudyDay = useMemo(() => getStudyDayKey(new Date()), []);

  const loadHubData = useCallback(async () => {
    if (!supabase) {
      setSyncStatus("وضع محلي (بدون اتصال Supabase)");
      return;
    }

    setSyncStatus("جارٍ المزامنة...");
    const [fetchedIntervals, fetchedLogs] = await Promise.all([
      fetchStudentFocusIntervals(supabase, currentUserId),
      fetchRecentAuditLogs(supabase, 25),
    ]);

    setIntervals(fetchedIntervals);
    setAuditLogs(fetchedLogs);
    setSyncStatus("متزامن مع قاعدة البيانات");
  }, [supabase, currentUserId]);

  useEffect(() => {
    void loadHubData();
  }, [loadHubData]);

  const approvedMinutes = useMemo(() => {
    const fromIntervals = calculateVerifiedMinutes(intervals, {
      onlyApprovedByDoctor: true,
    });
    return fromIntervals + manualApprovedBonusMinutes;
  }, [intervals, manualApprovedBonusMinutes]);

  const pendingMinutes = useMemo(() => {
    const unapproved = intervals.filter(
      (item) => !item.isBreak && !item.approvedByDoctor
    );
    return calculateVerifiedMinutes(unapproved, { onlyApprovedByDoctor: false });
  }, [intervals]);

  const challengeSummary = useMemo(
    () =>
      buildChallenge100Summary({
        startKey: challengeStartDayKey,
        currentDayKey: currentStudyDay,
        approvedMinutes,
      }),
    [challengeStartDayKey, currentStudyDay, approvedMinutes]
  );

  const earnedBadges = useMemo(
    () => getEarnedBadges(challengeSummary.approvedHours),
    [challengeSummary.approvedHours]
  );

  useEffect(() => {
    if (!supabase || !currentUserId) return;
    const badgeIds = earnedBadges.map((b) => b.id);
    void updateStudentBadgesInDb(supabase, currentUserId, badgeIds);
  }, [supabase, currentUserId, earnedBadges]);

  const recordAuditEntry = useCallback(
    async (entry: AuditLogEntry) => {
      setAuditLogs((prev) => [entry, ...prev]);
      if (supabase) {
        await insertAuditLogToDb(supabase, entry);
      }
    },
    [supabase]
  );

  const handleApprovePendingForCurrentUser = useCallback(async () => {
    if (!isDoctor) return;

    let approvedCount = 0;
    const updated = intervals.map((item) => {
      if (!item.isBreak && !item.approvedByDoctor) {
        approvedCount += 1;
        return { ...item, approvedByDoctor: true };
      }
      return item;
    });

    if (approvedCount === 0) return;

    setIntervals(updated);

    if (supabase) {
      const idsToApprove = updated
        .filter((i) => !i.isBreak && i.approvedByDoctor)
        .map((i) => i.id);

      if (idsToApprove.length > 0) {
        await supabase
          .from("study_sessions")
          .update({
            approved_by_doctor: true,
            approved_at: new Date().toISOString(),
          })
          .in("id", idsToApprove);
      }
    }

    const logEntry = createAuditLogEntry({
      actorRole: "doctor",
      actorName: "دكتور عمر جمال",
      actionType: "approve_session_hours",
      targetId: currentUserId,
      details: `اعتمد ${approvedCount} جلسة تركيز للطالب ${currentUserName}`,
    });

    await recordAuditEntry(logEntry);
  }, [isDoctor, intervals, supabase, currentUserId, currentUserName, recordAuditEntry]);

  const handleDoctorApproveStudentMinutes = useCallback(
    (studentId: string, minutesToApprove: number) => {
      if (!isDoctor || minutesToApprove <= 0) return;
      if (studentId === currentUserId) {
        setManualApprovedBonusMinutes((prev) => prev + minutesToApprove);
      }
    },
    [isDoctor, currentUserId]
  );

  const doctorReviewStudents: StudentReviewItem[] = useMemo(() => {
    if (studentsRoster.length > 0) {
      return studentsRoster.map((st) => ({
        id: st.userId,
        studentName: st.studentName,
        pendingMinutes: st.userId === currentUserId ? pendingMinutes : 0,
        approvedMinutes: st.userId === currentUserId ? approvedMinutes : st.approvedMinutes,
        lastActiveText: `يوم ${currentStudyDay}`,
      }));
    }

    return [
      {
        id: currentUserId,
        studentName: currentUserName,
        pendingMinutes,
        approvedMinutes,
        lastActiveText: `يوم ${currentStudyDay}`,
      },
    ];
  }, [
    studentsRoster,
    currentUserId,
    currentUserName,
    pendingMinutes,
    approvedMinutes,
    currentStudyDay,
  ]);

  const leaderboardEntries: LeaderboardStudentItem[] = useMemo(() => {
    if (studentsRoster.length > 0) {
      return studentsRoster.map((st) => ({
        id: st.userId,
        studentName: st.studentName,
        approvedMinutes: st.userId === currentUserId ? approvedMinutes : st.approvedMinutes,
        streakDays: Math.max(1, challengeSummary.daysElapsed),
      }));
    }

    return [
      {
        id: currentUserId,
        studentName: currentUserName,
        approvedMinutes,
        streakDays: Math.max(1, challengeSummary.daysElapsed),
      },
    ];
  }, [
    studentsRoster,
    currentUserId,
    currentUserName,
    approvedMinutes,
    challengeSummary.daysElapsed,
  ]);

  return (
    <div
      dir="rtl"
      style={{
        backgroundColor: theme.surfacePrimary,
        color: theme.textPrimary,
        border: `1px solid ${theme.borderSubtle}`,
        borderRadius: "24px",
      }}
      className="space-y-5 p-5 shadow-2xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("challenge")}
            style={{
              backgroundColor:
                activeTab === "challenge" ? theme.accentGold : theme.surfaceElevated,
              color: activeTab === "challenge" ? "#07090F" : theme.textPrimary,
              border: `1px solid ${theme.borderSubtle}`,
            }}
            className="rounded-xl px-4 py-2 text-xs font-extrabold transition"
          >
            التحدي والشارات والسجل
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("leaderboard")}
            style={{
              backgroundColor:
                activeTab === "leaderboard" ? theme.accentCyan : theme.surfaceElevated,
              color: activeTab === "leaderboard" ? "#07090F" : theme.textPrimary,
              border: `1px solid ${theme.borderSubtle}`,
            }}
            className="rounded-xl px-4 py-2 text-xs font-extrabold transition"
          >
            المنافسات والألقاب
          </button>

          {isDoctor && (
            <button
              type="button"
              onClick={() => setActiveTab("doctor")}
              style={{
                backgroundColor:
                  activeTab === "doctor" ? theme.accentEmerald : theme.surfaceElevated,
                color: activeTab === "doctor" ? "#07090F" : theme.textPrimary,
                border: `1px solid ${theme.borderSubtle}`,
              }}
              className="rounded-xl px-4 py-2 text-xs font-extrabold transition"
            >
              لوحة اعتماد الدكتور
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span style={{ color: theme.textMuted }}>{syncStatus}</span>
          <button
            type="button"
            onClick={() => void loadHubData()}
            style={{
              backgroundColor: theme.surfaceElevated,
              color: theme.textPrimary,
              border: `1px solid ${theme.borderSubtle}`,
            }}
            className="rounded-xl px-3 py-1.5 font-bold transition hover:opacity-90"
          >
            تحديث
          </button>
        </div>
      </div>

      {activeTab === "challenge" && (
        <ChallengeAndAuditPanel
          summary={challengeSummary}
          earnedBadges={earnedBadges}
          allBadges={PLATFORM_BADGES}
          auditLogs={auditLogs}
          isDoctorView={isDoctor}
          onApprovePendingHours={() => void handleApprovePendingForCurrentUser()}
        />
      )}

      {activeTab === "leaderboard" && (
        <LeaderboardAndTitlesPanel
          entries={leaderboardEntries}
          periodLabel={`تحدي ${challengeSummary.targetHours} ساعة (${challengeSummary.durationDays} يوماً)`}
        />
      )}

      {activeTab === "doctor" && isDoctor && (
        <DoctorReviewPanel
          students={doctorReviewStudents}
          onApproveStudentMinutes={handleDoctorApproveStudentMinutes}
          onRecordAuditLog={(entry) => void recordAuditEntry(entry)}
        />
      )}
    </div>
  );
}
