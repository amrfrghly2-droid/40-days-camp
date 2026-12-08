"use client";

import React, { useMemo } from "react";
import { AuditLogEntry, PLATFORM_BADGES } from "../lib/platform-config";
import {
  buildChallenge100Summary,
  getEarnedBadges,
  getStudyDayKey,
} from "../lib/time-and-challenge";

interface Challenge100TrackerWidgetProps {
  approvedMinutes: number;
  startDayKey?: string;
  auditLogs?: AuditLogEntry[];
}

export function Challenge100TrackerWidget({
  approvedMinutes,
  startDayKey = "2026-12-08",
  auditLogs = [],
}: Challenge100TrackerWidgetProps) {
  const currentDayKey = useMemo(() => getStudyDayKey(new Date()), []);
  const summary = useMemo(
    () =>
      buildChallenge100Summary({
        startKey: startDayKey,
        currentDayKey,
        approvedMinutes,
      }),
    [startDayKey, currentDayKey, approvedMinutes]
  );

  const earnedBadges = useMemo(
    () => getEarnedBadges(summary.approvedHours),
    [summary.approvedHours]
  );
  const earnedIds = useMemo(
    () => new Set(earnedBadges.map((b) => b.id)),
    [earnedBadges]
  );

  return (
    <section className="dp-challenge-card" dir="rtl" aria-label="تحدي 100 ساعة والشارات">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "10px" }}>
        <div>
          <span style={{ color: "#F5B942", fontSize: "0.8rem", fontWeight: 800 }}>
            تحدي 100 ساعة · يوم المذاكرة يبدأ 5:00 ص القاهرة ({currentDayKey})
          </span>
          <h3 style={{ margin: "4px 0 0", fontSize: "1.12rem", fontWeight: 900, color: "#F8FAFC" }}>
            متابعة التحدي والشارات وسجل التدقيق
          </h3>
        </div>
        <span className="dp-badge-chip">{summary.progressPercent}% مكتمل</span>
      </div>

      <div className="dp-progress-track">
        <div className="dp-progress-fill" style={{ width: `${summary.progressPercent}%` }} />
      </div>

      <div className="dp-grid-4">
        <div className="dp-metric-box">
          <small>الساعات المعتمدة</small>
          <strong style={{ color: "#10B981" }}>{summary.approvedHours} س</strong>
        </div>
        <div className="dp-metric-box">
          <small>المتبقي للـ 100 ساعة</small>
          <strong style={{ color: "#F5B942" }}>{summary.remainingHours} س</strong>
        </div>
        <div className="dp-metric-box">
          <small>الأيام المتبقية</small>
          <strong style={{ color: "#22D3EE" }}>
            {summary.daysRemaining} / {summary.durationDays}
          </strong>
        </div>
        <div className="dp-metric-box">
          <small>المعدل اليومي المطلوب</small>
          <strong style={{ color: "#F8FAFC" }}>{summary.requiredDailyHoursRemaining} س/يوم</strong>
        </div>
      </div>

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
