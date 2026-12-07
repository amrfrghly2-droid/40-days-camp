"use client";

import React from "react";
import {
  AuditLogEntry,
  BadgeDefinition,
  DARK_PREMIUM_THEME,
} from "../lib/platform-config";
import { Challenge100Summary } from "../lib/time-and-challenge";

interface ChallengeAndAuditPanelProps {
  summary: Challenge100Summary;
  earnedBadges: BadgeDefinition[];
  allBadges: BadgeDefinition[];
  auditLogs: AuditLogEntry[];
  isDoctorView?: boolean;
  onApprovePendingHours?: () => void;
}

export function ChallengeAndAuditPanel({
  summary,
  earnedBadges,
  allBadges,
  auditLogs,
  isDoctorView = false,
  onApprovePendingHours,
}: ChallengeAndAuditPanelProps) {
  const theme = DARK_PREMIUM_THEME;
  const earnedIds = new Set(earnedBadges.map((b) => b.id));

  return (
    <section
      dir="rtl"
      style={{
        backgroundColor: theme.surfaceElevated,
        color: theme.textPrimary,
        border: `1px solid ${theme.borderSubtle}`,
        borderRadius: "20px",
        padding: "20px",
      }}
      className="space-y-6 shadow-xl"
    >
      {/* بطاقة تحدي 100 ساعة في 12 يوماً */}
      <div
        style={{
          background: theme.surfaceGlass,
          border: `1px solid ${theme.borderSubtle}`,
          borderRadius: "16px",
          padding: "16px",
        }}
        className="space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p
              style={{ color: theme.accentGold }}
              className="text-xs font-bold tracking-wide"
            >
              تحدي الإنجاز المكثف
            </p>
            <h2 className="text-lg font-extrabold">
              تحدي {summary.targetHours} ساعة في {summary.durationDays} يوماً
            </h2>
          </div>

          <span
            style={{
              backgroundColor: "rgba(16, 185, 129, 0.14)",
              color: theme.accentEmerald,
              border: "1px solid rgba(16, 185, 129, 0.35)",
            }}
            className="rounded-full px-3 py-1 text-xs font-bold"
          >
            {summary.progressPercent}% مكتمل
          </span>
        </div>

        {/* شريط التقدم */}
        <div
          style={{ backgroundColor: theme.surfacePrimary }}
          className="h-3 w-full overflow-hidden rounded-full"
        >
          <div
            style={{
              width: `${summary.progressPercent}%`,
              background: `linear-gradient(90deg, ${theme.accentCyan}, ${theme.accentEmerald}, ${theme.accentGold})`,
            }}
            className="h-full rounded-full transition-all duration-300"
          />
        </div>

        {/* مؤشرات الساعات والأيام */}
        <div className="grid grid-cols-2 gap-3 pt-1 sm:grid-cols-4">
          <div
            style={{
              backgroundColor: theme.surfacePrimary,
              border: `1px solid ${theme.borderSubtle}`,
            }}
            className="rounded-xl p-3"
          >
            <div style={{ color: theme.textMuted }} className="text-xs">
              ساعات معتمدة
            </div>
            <div
              style={{ color: theme.accentEmerald }}
              className="mt-1 text-base font-extrabold"
            >
              {summary.approvedHours} س
            </div>
          </div>

          <div
            style={{
              backgroundColor: theme.surfacePrimary,
              border: `1px solid ${theme.borderSubtle}`,
            }}
            className="rounded-xl p-3"
          >
            <div style={{ color: theme.textMuted }} className="text-xs">
              المتبقي للهدف
            </div>
            <div
              style={{ color: theme.accentGold }}
              className="mt-1 text-base font-extrabold"
            >
              {summary.remainingHours} س
            </div>
          </div>

          <div
            style={{
              backgroundColor: theme.surfacePrimary,
              border: `1px solid ${theme.borderSubtle}`,
            }}
            className="rounded-xl p-3"
          >
            <div style={{ color: theme.textMuted }} className="text-xs">
              الأيام المتبقية
            </div>
            <div
              style={{ color: theme.accentCyan }}
              className="mt-1 text-base font-extrabold"
            >
              {summary.daysRemaining} / {summary.durationDays}
            </div>
          </div>

          <div
            style={{
              backgroundColor: theme.surfacePrimary,
              border: `1px solid ${theme.borderSubtle}`,
            }}
            className="rounded-xl p-3"
          >
            <div style={{ color: theme.textMuted }} className="text-xs">
              المعدل اليومي المطلوب
            </div>
            <div className="mt-1 text-base font-extrabold">
              {summary.requiredDailyHoursRemaining} س/يوم
            </div>
          </div>
        </div>

        {isDoctorView && onApprovePendingHours && (
          <div className="pt-2">
            <button
              type="button"
              onClick={onApprovePendingHours}
              style={{
                backgroundColor: theme.accentGold,
                color: "#07090F",
              }}
              className="rounded-xl px-4 py-2 text-xs font-extrabold transition hover:opacity-90"
            >
              اعتماد الساعات المعلقة للطالب
            </button>
          </div>
        )}
      </div>

      {/* قاعة الشارات والألقاب */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold">الشارات والألقاب</h3>
          <span style={{ color: theme.textMuted }} className="text-xs">
            المكتسبة: {earnedBadges.length} من {allBadges.length}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {allBadges.map((badge) => {
            const isUnlocked = earnedIds.has(badge.id);
            return (
              <div
                key={badge.id}
                style={{
                  backgroundColor: theme.surfacePrimary,
                  border: `1px solid ${
                    isUnlocked ? theme.accentGold : theme.borderSubtle
                  }`,
                  opacity: isUnlocked ? 1 : 0.6,
                }}
                className="rounded-xl p-3.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xl">{badge.icon}</span>
                  <span
                    style={{
                      color: isUnlocked ? theme.accentGold : theme.textMuted,
                    }}
                    className="text-xs font-bold"
                  >
                    {isUnlocked ? "مفتوحة" : `${badge.minApprovedHours} س`}
                  </span>
                </div>
                <div className="mt-2 text-sm font-bold">{badge.title}</div>
                <p
                  style={{ color: theme.textMuted }}
                  className="mt-1 text-xs leading-relaxed"
                >
                  {badge.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* سجل التدقيق الإداري (Audit Log) */}
      <div className="space-y-3">
        <h3 className="text-base font-bold">سجل التدقيق والمتابعة (Audit Log)</h3>

        {auditLogs.length === 0 ? (
          <div
            style={{
              backgroundColor: theme.surfacePrimary,
              border: `1px solid ${theme.borderSubtle}`,
              color: theme.textMuted,
            }}
            className="rounded-xl p-4 text-xs"
          >
            لا توجد سجلات تدقيق مسجلة حتى الآن.
          </div>
        ) : (
          <div className="space-y-2">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                style={{
                  backgroundColor: theme.surfacePrimary,
                  border: `1px solid ${theme.borderSubtle}`,
                }}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-3 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="font-bold">
                    <span style={{ color: theme.accentCyan }}>
                      {log.actorName}
                    </span>{" "}
                    — {log.details}
                  </div>
                  <div style={{ color: theme.textMuted }}>
                    المرجع: {log.targetId}
                  </div>
                </div>
                <span style={{ color: theme.textMuted }}>
                  {new Date(log.createdAtIso).toLocaleString("ar-EG", {
                    timeZone: "Africa/Cairo",
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
