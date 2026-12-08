"use client";

import React, { useState } from "react";
import { AuditLogEntry, DARK_PREMIUM_THEME } from "../lib/platform-config";
import { createAuditLogEntry, FocusIntervalInput } from "../lib/time-and-challenge";

export interface StudentReviewItem {
  id: string;
  studentName: string;
  pendingMinutes: number;
  approvedMinutes: number;
  lastActiveText: string;
}

interface DoctorReviewPanelProps {
  students: StudentReviewItem[];
  onApproveStudentMinutes: (studentId: string, minutesToApprove: number) => void;
  onRecordAuditLog: (entry: AuditLogEntry) => void;
}

export function DoctorReviewPanel({
  students,
  onApproveStudentMinutes,
  onRecordAuditLog,
}: DoctorReviewPanelProps) {
  const theme = DARK_PREMIUM_THEME;
  const [customMinutesById, setCustomMinutesById] = useState<Record<string, string>>({});
  const [searchQuery, setSearchQuery] = useState("");

  const filteredStudents = students.filter((s) =>
    s.studentName.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  const handleApprove = (student: StudentReviewItem) => {
    const rawCustom = Number(customMinutesById[student.id]);
    const minutesToApprove =
      !Number.isNaN(rawCustom) && rawCustom > 0 ? rawCustom : student.pendingMinutes;

    if (minutesToApprove <= 0) return;

    onApproveStudentMinutes(student.id, minutesToApprove);

    const logEntry = createAuditLogEntry({
      actorRole: "doctor",
      actorName: "دكتور عمر جمال",
      actionType: "approve_session_hours",
      targetId: student.id,
      details: `اعتمد ${minutesToApprove} دقيقة (${(minutesToApprove / 60).toFixed(
        2
      )} ساعة) للطالب ${student.studentName}`,
    });

    onRecordAuditLog(logEntry);
    setCustomMinutesById((prev) => ({ ...prev, [student.id]: "" }));
  };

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p style={{ color: theme.accentGold }} className="text-xs font-bold">
            صلاحيات الإشراف والمراجعة
          </p>
          <h2 className="text-lg font-extrabold">لوحة اعتماد ساعات الطلاب</h2>
        </div>

        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="ابحث باسم الطالب..."
          style={{
            backgroundColor: theme.surfacePrimary,
            border: `1px solid ${theme.borderSubtle}`,
            color: theme.textPrimary,
          }}
          className="w-full rounded-xl px-3.5 py-2 text-xs outline-none sm:w-64"
        />
      </div>

      {filteredStudents.length === 0 ? (
        <div
          style={{
            backgroundColor: theme.surfacePrimary,
            border: `1px solid ${theme.borderSubtle}`,
            color: theme.textMuted,
          }}
          className="rounded-xl p-4 text-xs"
        >
          لا يوجد طلاب مطابقون للبحث حالياً.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredStudents.map((student) => (
            <div
              key={student.id}
              style={{
                backgroundColor: theme.surfaceGlass,
                border: `1px solid ${theme.borderSubtle}`,
                borderRadius: "16px",
                padding: "14px",
              }}
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="text-sm font-bold">{student.studentName}</div>
                <div style={{ color: theme.textMuted }} className="text-xs">
                  معتمد:{" "}
                  <strong style={{ color: theme.accentEmerald }}>
                    {(student.approvedMinutes / 60).toFixed(2)} س
                  </strong>{" "}
                  · قيد الاعتماد:{" "}
                  <strong style={{ color: theme.accentGold }}>
                    {student.pendingMinutes} دقيقة
                  </strong>{" "}
                  · آخر نشاط: {student.lastActiveText}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={1}
                  placeholder="دقائق مخصصة"
                  value={customMinutesById[student.id] ?? ""}
                  onChange={(e) =>
                    setCustomMinutesById((prev) => ({
                      ...prev,
                      [student.id]: e.target.value,
                    }))
                  }
                  style={{
                    backgroundColor: theme.surfacePrimary,
                    border: `1px solid ${theme.borderSubtle}`,
                    color: theme.textPrimary,
                  }}
                  className="w-28 rounded-xl px-3 py-1.5 text-xs outline-none"
                />

                <button
                  type="button"
                  onClick={() => handleApprove(student)}
                  style={{
                    backgroundColor: theme.accentEmerald,
                    color: "#07090F",
                  }}
                  className="rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition hover:opacity-90"
                >
                  اعتماد الساعات
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export type { FocusIntervalInput };
