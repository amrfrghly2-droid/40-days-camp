"use client";

import React, { useMemo } from "react";
import { AuditLogEntry, PLATFORM_BADGES } from "../lib/platform-config";
import {
  buildChallenge100Summary,
  getEarnedBadges,
  getStudyDayKey,
} from "../lib/time-and-challenge";

export type Challenge100RankedStudent = {
  studentId: string;
  name: string;
  totalMins: number;
  hoursDecimal: string;
  pct: number;
  reached100: boolean;
};

export interface Challenge100TrackerWidgetProps {
  approvedMinutes?: number;
  startDayKey?: string;
  auditLogs?: AuditLogEntry[];
  elapsedDays?: number;
  totalDays?: number;
  myHours?: string | number;
  myRemainingHours?: string | number;
  myPct?: number;
  expectedHoursByToday?: string | number;
  onTrack?: boolean;
  isDoctor?: boolean;
  ranked?: Challenge100RankedStudent[];
  breakerStudentId?: string;
  onSetFirstBreaker?: (studentId: string) => void;
}

export function Challenge100TrackerWidget({
  approvedMinutes,
  startDayKey = "2026-12-08",
  auditLogs = [],
  elapsedDays,
  totalDays,
  myHours,
  myRemainingHours,
  myPct,
  expectedHoursByToday,
  onTrack,
  isDoctor = false,
  ranked = [],
  breakerStudentId = "",
  onSetFirstBreaker,
}: Challenge100TrackerWidgetProps) {
  const currentDayKey = useMemo(() => getStudyDayKey(new Date()), []);

  const effectiveApprovedMinutes = useMemo(() => {
    if (typeof approvedMinutes === "number" && Number.isFinite(approvedMinutes)) {
      return approvedMinutes;
    }
    if (myHours !== undefined && myHours !== null && String(myHours).trim() !== "") {
      const parsedHours = Number(myHours);
      if (Number.isFinite(parsedHours)) {
        return Math.round(parsedHours * 60);
      }
    }
    return 0;
  }, [approvedMinutes, myHours]);

  const summary = useMemo(
    () =>
      buildChallenge100Summary({
        startKey: startDayKey,
        currentDayKey,
        approvedMinutes: effectiveApprovedMinutes,
      }),
    [startDayKey, currentDayKey, effectiveApprovedMinutes]
  );

  const earnedBadges = useMemo(
    () => getEarnedBadges(summary.approvedHours),
    [summary.approvedHours]
  );
  const earnedIds = useMemo(
    () => new Set(earnedBadges.map((b) => b.id)),
    [earnedBadges]
  );

  const displayProgressPercent =
    typeof myPct === "number" && Number.isFinite(myPct)
      ? Math.min(100, Math.max(0, myPct))
      : summary.progressPercent;

  const displayApprovedHours =
    myHours !== undefined && myHours !== null && String(myHours).trim() !== ""
      ? myHours
      : summary.approvedHours;

  const displayRemainingHours =
    myRemainingHours !== undefined && myRemainingHours !== null && String(myRemainingHours).trim() !== ""
      ? myRemainingHours
      : summary.remainingHours;

  const displayElapsedDays =
    typeof elapsedDays === "number" && Number.isFinite(elapsedDays)
      ? elapsedDays
      : Math.max(1, summary.durationDays - summary.daysRemaining);

  const displayTotalDays =
    typeof totalDays === "number" && Number.isFinite(totalDays)
      ? totalDays
      : summary.durationDays;

  const displayExpectedOrRemaining =
    expectedHoursByToday !== undefined && expectedHoursByToday !== null && String(expectedHoursByToday).trim() !== ""
      ? `${expectedHoursByToday} س (متوقع)`
      : `${summary.requiredDailyHoursRemaining} س/يوم`;

  return (
    <section className="dp-challenge-card" dir="rtl" aria-label="تحدي 100 ساعة والشارات">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "10px" }}>
        <div>
          <span style={{ color: "#F5B942", fontSize: "0.8rem", fontWeight: 800 }}>
            تحدي 100 ساعة · يوم المذاكرة يبدأ 5:00 ص القاهرة ({currentDayKey})
            {typeof elapsedDays === "number" && typeof totalDays === "number"
              ? ` · اليوم ${displayElapsedDays}/${displayTotalDays}`
              : ""}
          </span>
          <h3 style={{ margin: "4px 0 0", fontSize: "1.12rem", fontWeight: 900, color: "#F8FAFC" }}>
            متابعة التحدي والشارات وسجل التدقيق
          </h3>
        </div>
        <span className="dp-badge-chip">{displayProgressPercent}% مكتمل</span>
      </div>

      <div className="dp-progress-track">
        <div className="dp-progress-fill" style={{ width: `${displayProgressPercent}%` }} />
      </div>

      <div className="dp-grid-4">
        <div className="dp-metric-box">
          <small>الساعات المعتمدة</small>
          <strong style={{ color: "#10B981" }}>{displayApprovedHours} س</strong>
        </div>
        <div className="dp-metric-box">
          <small>المتبقي للـ 100 ساعة</small>
          <strong style={{ color: "#F5B942" }}>{displayRemainingHours} س</strong>
        </div>
        <div className="dp-metric-box">
          <small>الأيام ({displayElapsedDays}/{displayTotalDays})</small>
          <strong style={{ color: "#22D3EE" }}>
            {summary.daysRemaining} متبقية / {displayTotalDays}
          </strong>
        </div>
        <div className="dp-metric-box">
          <small>{typeof onTrack === "boolean" ? (onTrack ? "على المعدل ✅" : "محتاجة تزوّدي ⚡") : "المعدل اليومي المطلوب"}</small>
          <strong style={{ color: "#F8FAFC" }}>{displayExpectedOrRemaining}</strong>
        </div>
      </div>

      {isDoctor && ranked.length > 0 && onSetFirstBreaker && (
        <div
          style={{
            marginTop: "14px",
            padding: "12px 14px",
            borderRadius: "12px",
            background: "rgba(15, 23, 42, 0.65)",
            border: "1px solid rgba(245, 185, 66, 0.35)",
            display: "flex",
            gap: "10px",
            alignItems: "center",
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontSize: "0.84rem", color: "#F5B942", fontWeight: 800 }}>
            تحديد أول كاسرة لحاجز الـ 100 ساعة:
          </span>
          <select
            value={breakerStudentId}
            onChange={(e) => onSetFirstBreaker(e.target.value)}
            style={{
              padding: "6px 10px",
              borderRadius: "8px",
              background: "#07120e",
              color: "#ffffff",
              border: "1px solid #1e4235",
              fontSize: "0.84rem",
            }}
          >
            <option value="">-- تلقائي / اختر طالبة --</option>
            {ranked.map((st) => (
              <option key={st.studentId} value={st.studentId}>
                {st.name} ({st.hoursDecimal} ساعة)
              </option>
            ))}
          </select>
        </div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "14px" }}>
        {PLATFORM_BADGES.map((badge) => {
          const unlocked = earnedIds.has(badge.id);
          return (
            <span
              key={badge.id}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "6px 12px",
                borderRadius: "999px",
                fontSize: "0.78rem",
                fontWeight: 700,
                background: unlocked ? "rgba(16, 185, 129, 0.14)" : "rgba(15, 23, 42, 0.65)",
                color: unlocked ? "#10B981" : "#94A3B8",
                border: `1px solid ${unlocked ? "rgba(16, 185, 129, 0.4)" : "rgba(148, 163, 184, 0.16)"}`,
              }}
              title={badge.description}
            >
              <span>{badge.icon}</span>
              <span>{badge.title}</span>
              <span>({badge.minApprovedHours} س)</span>
            </span>
          );
        })}
      </div>

      {auditLogs.length > 0 && (
        <div style={{ marginTop: "14px", display: "flex", flexDirection: "column", gap: "8px" }}>
          <div style={{ fontSize: "0.84rem", fontWeight: 800, color: "#94A3B8" }}>
            آخر سجلات التدقيق والمتابعة
          </div>
          {auditLogs.slice(0, 4).map((log) => (
            <div key={log.id} className="dp-audit-item">
              <span>
                <strong style={{ color: "#22D3EE" }}>{log.actorName}:</strong> {log.details}
              </span>
              <span style={{ color: "#94A3B8", fontSize: "0.75rem" }}>
                {new Date(log.createdAtIso).toLocaleTimeString("ar-EG", { timeZone: "Africa/Cairo" })}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
