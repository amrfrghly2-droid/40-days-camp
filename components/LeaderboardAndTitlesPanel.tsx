"use client";

import React from "react";
import { DARK_PREMIUM_THEME } from "../lib/platform-config";
import { getEarnedBadges } from "../lib/time-and-challenge";

export interface LeaderboardStudentItem {
  id: string;
  studentName: string;
  approvedMinutes: number;
  streakDays: number;
  customTitle?: string;
}

interface LeaderboardAndTitlesPanelProps {
  entries: LeaderboardStudentItem[];
  periodLabel?: string;
}

function getRankTitle(approvedHours: number, customTitle?: string): string {
  if (customTitle && customTitle.trim().length > 0) {
    return customTitle.trim();
  }
  if (approvedHours >= 100) return "قائد القمة";
  if (approvedHours >= 50) return "بطل الالتزام";
  if (approvedHours >= 25) return "صانع الاستمرارية";
  if (approvedHours >= 10) return "شعلة النشاط";
  return "طالب مجتهد";
}

export function LeaderboardAndTitlesPanel({
  entries,
  periodLabel = "تحدي الساعات المعتمدة",
}: LeaderboardAndTitlesPanelProps) {
  const theme = DARK_PREMIUM_THEME;

  const sortedEntries = [...entries].sort(
    (a, b) => b.approvedMinutes - a.approvedMinutes
  );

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
      className="space-y-4 shadow-xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p style={{ color: theme.accentCyan }} className="text-xs font-bold">
            لوحة التكريم والمنافسة
          </p>
          <h2 className="text-lg font-extrabold">{periodLabel}</h2>
        </div>

        <span
          style={{
            backgroundColor: "rgba(245, 185, 66, 0.14)",
            color: theme.accentGold,
            border: "1px solid rgba(245, 185, 66, 0.35)",
          }}
          className="rounded-full px-3 py-1 text-xs font-bold"
        >
          الترتيب حسب الساعات المعتمدة
        </span>
      </div>

      {sortedEntries.length === 0 ? (
        <div
          style={{
            backgroundColor: theme.surfacePrimary,
            border: `1px solid ${theme.borderSubtle}`,
            color: theme.textMuted,
          }}
          className="rounded-xl p-4 text-xs"
        >
          لا توجد بيانات ترتيب متاحة حالياً.
        </div>
      ) : (
        <div className="space-y-2.5">
          {sortedEntries.map((item, index) => {
            const approvedHours = Number((item.approvedMinutes / 60).toFixed(2));
            const rank = index + 1;
            const title = getRankTitle(approvedHours, item.customTitle);
            const badges = getEarnedBadges(approvedHours);

            const rankAccent =
              rank === 1
                ? theme.accentGold
                : rank === 2
                ? theme.accentCyan
                : rank === 3
                ? theme.accentEmerald
                : theme.textMuted;

            return (
              <div
                key={item.id}
                style={{
                  backgroundColor:
                    rank <= 3 ? theme.surfaceGlass : theme.surfacePrimary,
                  border: `1px solid ${
                    rank === 1 ? theme.accentGold : theme.borderSubtle
                  }`,
                  borderRadius: "16px",
                  padding: "14px",
                }}
                className="flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <div
                    style={{
                      color: rankAccent,
                      border: `1px solid ${rankAccent}`,
                      backgroundColor: theme.surfacePrimary,
                    }}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-extrabold"
                  >
                    #{rank}
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold">
                        {item.studentName}
                      </span>
                      <span
                        style={{
                          color: rankAccent,
                          backgroundColor: "rgba(15, 23, 42, 0.7)",
                        }}
                        className="rounded-md px-2 py-0.5 text-[11px] font-bold"
                      >
                        {title}
                      </span>
                    </div>

                    <div
                      style={{ color: theme.textMuted }}
                      className="mt-1 flex flex-wrap items-center gap-2 text-xs"
                    >
                      <span>سلسلة التزام: {item.streakDays} يوم</span>
                      {badges.length > 0 && (
                        <span>
                          · الشارات: {badges.map((b) => b.icon).join(" ")}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="text-left">
                  <div
                    style={{ color: theme.accentEmerald }}
                    className="text-base font-extrabold"
                  >
                    {approvedHours} ساعة
                  </div>
                  <div style={{ color: theme.textMuted }} className="text-[11px]">
                    {item.approvedMinutes} دقيقة معتمدة
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
