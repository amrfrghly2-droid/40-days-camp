"use client";

import React, { useMemo, useState } from "react";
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
  rankPosition?: number;
  todayStudyDayMinutes?: number;
  cumulativePoints?: number;
};

export type Challenge100SessionItem = {
  id: string;
  subject?: string | null;
  minutes: number;
  status?: string | null;
  approvalStatus?: string | null;
  studyDay?: string | null;
  createdAt?: string | null;
  submittedToDoctor?: boolean;
};

export type SubmitToDoctorPayload = {
  studentId?: string;
  sessionId?: string;
  subject: string;
  minutes: number;
  note: string;
};

export interface Challenge100TrackerWidgetProps {
  approvedMinutes?: number;
  startDayKey?: string;
  challenge100StartKey?: string;
  currentStudyDayKey?: string;
  auditLogs?: AuditLogEntry[];
  elapsedDays?: number;
  totalDays?: number;
  remainingDays?: number;
  targetHours?: number;
  breakerName?: string;
  myTodayStudyDayMinutes?: number;
  myCumulativePoints?: number;
  onResetChallengeWindow?: () => Promise<void> | void;
  myHours?: string | number;
  myRemainingHours?: string | number;
  myPct?: number;
  expectedHoursByToday?: string | number;
  onTrack?: boolean;
  isDoctor?: boolean;
  ranked?: Challenge100RankedStudent[];
  breakerStudentId?: string;
  onSetFirstBreaker?: (studentId: string) => void;
  sessions?: Challenge100SessionItem[];
  todayStudyDayMinutes?: number;
  cumulativePoints?: number;
  myRankPosition?: number;
  studentId?: string;
  onSubmitToDoctor?: (payload: SubmitToDoctorPayload) => Promise<void> | void;
}

function formatExactMinutesAndHours(rawMinutes: number): {
  exactMinutesText: string;
  hoursDecimal: string;
  hoursAndMinutesText: string;
} {
  const safeMins = Math.max(0, Number.isFinite(rawMinutes) ? rawMinutes : 0);
  const roundedTwo = Number(safeMins.toFixed(2));
  const isWhole = Math.abs(roundedTwo - Math.round(roundedTwo)) < 0.001;
  const exactMinutesText = isWhole ? String(Math.round(roundedTwo)) : roundedTwo.toFixed(2);
  const hoursDecimal = (safeMins / 60).toFixed(2);

  const wholeHours = Math.floor(safeMins / 60);
  const remMins = Math.round(safeMins - wholeHours * 60);
  const hoursAndMinutesText =
    wholeHours > 0
      ? remMins > 0
        ? `${wholeHours} س و ${remMins} د`
        : `${wholeHours} س`
      : `${remMins} د`;

  return { exactMinutesText, hoursDecimal, hoursAndMinutesText };
}

function getSessionStatusLabel(session: Challenge100SessionItem): {
  label: string;
  color: string;
  bg: string;
  border: string;
} {
  const raw = `${session.approvalStatus || ""} ${session.status || ""}`.toLowerCase();
  if (
    raw.includes("approved") ||
    raw.includes("verified") ||
    raw.includes("completed") ||
    raw.includes("accepted") ||
    raw.includes("done")
  ) {
    return {
      label: "معتمدة ✅",
      color: "#10B981",
      bg: "rgba(16, 185, 129, 0.14)",
      border: "rgba(16, 185, 129, 0.35)",
    };
  }
  if (raw.includes("submitted") || raw.includes("pending") || raw.includes("review")) {
    return {
      label: "قيد المراجعة ⏳",
      color: "#F5B942",
      bg: "rgba(245, 185, 66, 0.14)",
      border: "rgba(245, 185, 66, 0.35)",
    };
  }
  if (raw.includes("reject")) {
    return {
      label: "مرفوضة ❌",
      color: "#F87171",
      bg: "rgba(248, 113, 113, 0.14)",
      border: "rgba(248, 113, 113, 0.35)",
    };
  }
  return {
    label: session.status || "مسجّلة",
    color: "#94A3B8",
    bg: "rgba(148, 163, 184, 0.12)",
    border: "rgba(148, 163, 184, 0.25)",
  };
}

export function Challenge100TrackerWidget({
  approvedMinutes,
  startDayKey = "2026-12-08",
  challenge100StartKey,
  currentStudyDayKey,
  auditLogs = [],
  elapsedDays,
  totalDays,
  remainingDays,
  targetHours,
  breakerName,
  myTodayStudyDayMinutes,
  myCumulativePoints,
  onResetChallengeWindow,
  myHours,
  myRemainingHours,
  myPct,
  expectedHoursByToday,
  onTrack,
  isDoctor = false,
  ranked = [],
  breakerStudentId = "",
  onSetFirstBreaker,
  sessions = [],
  todayStudyDayMinutes = 0,
  cumulativePoints = 0,
  myRankPosition,
  studentId,
  onSubmitToDoctor,
}: Challenge100TrackerWidgetProps) {
  const effectiveCurrentDayKey = currentStudyDayKey || getStudyDayKey(new Date());
  const effectiveStartDayKey = challenge100StartKey || startDayKey;
  const effectiveTodayMinutes = myTodayStudyDayMinutes ?? todayStudyDayMinutes;
  const effectiveCumulativePoints = myCumulativePoints ?? cumulativePoints;
  const currentDayKey = effectiveCurrentDayKey;

  const [composerOpen, setComposerOpen] = useState(false);
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const [subject, setSubject] = useState<string>("");
  const [minutesInput, setMinutesInput] = useState<string>("");
  const [noteInput, setNoteInput] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitMessage, setSubmitMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const effectiveApprovedMinutes = useMemo(() => {
    if (typeof approvedMinutes === "number" && Number.isFinite(approvedMinutes)) {
      return Math.max(0, approvedMinutes);
    }
    if (myHours !== undefined && myHours !== null && String(myHours).trim() !== "") {
      const parsedHours = Number(myHours);
      if (Number.isFinite(parsedHours)) {
        return Math.max(0, Math.round(parsedHours * 60));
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

  const exactTotals = useMemo(
    () => formatExactMinutesAndHours(effectiveApprovedMinutes),
    [effectiveApprovedMinutes]
  );

  const todayStats = useMemo(
    () => formatExactMinutesAndHours(effectiveTodayMinutes),
    [effectiveTodayMinutes]
  );

  const earnedBadges = useMemo(
    () => getEarnedBadges(Number(exactTotals.hoursDecimal)),
    [exactTotals.hoursDecimal]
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
      : exactTotals.hoursDecimal;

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

  const displayDaysRemaining =
    typeof elapsedDays === "number" &&
    typeof totalDays === "number" &&
    Number.isFinite(elapsedDays) &&
    Number.isFinite(totalDays)
      ? Math.max(0, totalDays - elapsedDays)
      : summary.daysRemaining;

  const displayExpectedOrRemaining =
    expectedHoursByToday !== undefined && expectedHoursByToday !== null && String(expectedHoursByToday).trim() !== ""
      ? `${expectedHoursByToday} س (متوقع)`
      : `${summary.requiredDailyHoursRemaining} س/يوم`;

  const orderedRanked = useMemo(() => {
    return [...ranked].sort((a, b) => {
      if (typeof a.rankPosition === "number" && typeof b.rankPosition === "number") {
        return a.rankPosition - b.rankPosition;
      }
      if (b.totalMins !== a.totalMins) return b.totalMins - a.totalMins;
      return a.name.localeCompare(b.name, "ar");
    });
  }, [ranked]);

  const handleSelectSessionForSubmit = (session: Challenge100SessionItem) => {
    setComposerOpen(true);
    setSubmitMessage(null);
    setSelectedSessionId(session.id);
    setSubject(session.subject || "جلسة مذاكرة");
    setMinutesInput(String(session.minutes || ""));
    setNoteInput(
      `تسليم جلسة (${session.subject || "مذاكرة"}) - ${session.minutes} دقيقة${
        session.studyDay ? ` - يوم ${session.studyDay}` : ""
      }`
    );
  };

  const handleQuickSendSession = async (session: Challenge100SessionItem) => {
    if (!onSubmitToDoctor || submitting) return;
    setSubmitting(true);
    setSubmitMessage(null);
    try {
      await onSubmitToDoctor({
        studentId,
        sessionId: session.id,
        subject: session.subject || "جلسة مذاكرة",
        minutes: Number(session.minutes) || 0,
        note: `تسليم جلسة فعلية (${session.subject || "مذاكرة"}) بمدة ${session.minutes} دقيقة للدكتور`,
      });
      setSubmitMessage({
        type: "success",
        text: `تم إرسال جلسة "${session.subject || "مذاكرة"}" (${session.minutes} دقيقة) للدكتور بنجاح ✅`,
      });
    } catch (err) {
      setSubmitMessage({
        type: "error",
        text: err instanceof Error ? err.message : "تعذر إرسال الجلسة للدكتور، حاولي مرة أخرى.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmitToDoctor || submitting) return;

    const parsedMins = Number(minutesInput);
    if (!Number.isFinite(parsedMins) || parsedMins <= 0) {
      setSubmitMessage({
        type: "error",
        text: "اكتبي عدد دقائق صحيح أكبر من صفر.",
      });
      return;
    }

    setSubmitting(true);
    setSubmitMessage(null);
    try {
      await onSubmitToDoctor({
        studentId,
        sessionId: selectedSessionId || undefined,
        subject: subject.trim() || "مهمة / جلسة مذاكرة",
        minutes: parsedMins,
        note: noteInput.trim() || `تسليم مهمة/جلسة بمدة ${parsedMins} دقيقة للدكتور`,
      });
      setSubmitMessage({
        type: "success",
        text: "تم إرسال المهمة/الجلسة للدكتور بنجاح ✅",
      });
      setSelectedSessionId("");
      setSubject("");
      setMinutesInput("");
      setNoteInput("");
      setComposerOpen(false);
    } catch (err) {
      setSubmitMessage({
        type: "error",
        text: err instanceof Error ? err.message : "حدث خطأ أثناء الإرسال للدكتور.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="dp-challenge-card" dir="rtl" aria-label="تحدي 100 ساعة والشارات">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "10px",
          marginBottom: "10px",
        }}
      >
        <div>
          <span style={{ color: "#F5B942", fontSize: "0.8rem", fontWeight: 800 }}>
            تحدي 100 ساعة · يوم المذاكرة يبدأ 5:00 ص القاهرة ({currentDayKey})
            {typeof elapsedDays === "number" && typeof totalDays === "number"
              ? ` · اليوم ${displayElapsedDays}/${displayTotalDays}`
              : ""}
            {typeof myRankPosition === "number" && myRankPosition > 0
              ? ` · ترتيبك #${myRankPosition}`
              : ""}
          </span>
          <h3 style={{ margin: "4px 0 0", fontSize: "1.12rem", fontWeight: 900, color: "#F8FAFC" }}>
            متابعة التحدي والجلسات الفعلية والشارات
          </h3>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          {isDoctor && onResetChallengeWindow && (
            <button
              type="button"
              onClick={() => {
                const confirmed = typeof window !== "undefined"
                  ? window.confirm("هل تريد إعادة ضبط بداية تحدي الـ100 ساعة؟")
                  : false;
                if (confirmed) void onResetChallengeWindow();
              }}
              style={{
                padding: "7px 12px",
                borderRadius: "999px",
                border: "1px solid rgba(248, 113, 113, 0.45)",
                background: "rgba(248, 113, 113, 0.12)",
                color: "#FCA5A5",
                fontSize: "0.78rem",
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              إعادة ضبط التحدي
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSubmitMessage(null);
              setComposerOpen((prev) => !prev);
            }}
            style={{
              padding: "7px 14px",
              borderRadius: "999px",
              border: "1px solid rgba(245, 185, 66, 0.55)",
              background: "linear-gradient(135deg, rgba(245, 158, 11, 0.22), rgba(16, 185, 129, 0.18))",
              color: "#FBBF24",
              fontSize: "0.8rem",
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            {composerOpen ? "إغلاق رسالة الدكتور ✕" : "📩 رسالة للدكتور (تسليم مهمة/جلسة)"}
          </button>
          <span className="dp-badge-chip">{displayProgressPercent}% مكتمل</span>
        </div>
      </div>

      {submitMessage && (
        <div
          style={{
            marginBottom: "12px",
            padding: "10px 14px",
            borderRadius: "10px",
            fontSize: "0.84rem",
            fontWeight: 700,
            background:
              submitMessage.type === "success"
                ? "rgba(16, 185, 129, 0.14)"
                : "rgba(248, 113, 113, 0.14)",
            color: submitMessage.type === "success" ? "#34D399" : "#FCA5A5",
            border: `1px solid ${
              submitMessage.type === "success"
                ? "rgba(16, 185, 129, 0.4)"
                : "rgba(248, 113, 113, 0.4)"
            }`,
          }}
        >
          {submitMessage.text}
        </div>
      )}

      {composerOpen && (
        <form
          onSubmit={handleFormSubmit}
          style={{
            marginBottom: "14px",
            padding: "14px",
            borderRadius: "12px",
            background: "rgba(7, 18, 14, 0.85)",
            border: "1px solid rgba(16, 185, 129, 0.35)",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
          <div style={{ fontSize: "0.88rem", fontWeight: 800, color: "#F5B942" }}>
            تسليم مهمة أو جلسة مذاكرة مباشرةً للدكتور
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: "10px",
            }}
          >
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="المادة أو اسم المهمة (مثال: فيزياء)"
              style={{
                padding: "8px 12px",
                borderRadius: "8px",
                background: "#0b1d17",
                color: "#F8FAFC",
                border: "1px solid #1e4235",
                fontSize: "0.84rem",
              }}
            />
            <input
              type="number"
              min={1}
              step="any"
              value={minutesInput}
              onChange={(e) => setMinutesInput(e.target.value)}
              placeholder="عدد الدقائق الفعلية (مثال: 120)"
              style={{
                padding: "8px 12px",
                borderRadius: "8px",
                background: "#0b1d17",
                color: "#F8FAFC",
                border: "1px solid #1e4235",
                fontSize: "0.84rem",
              }}
            />
          </div>

          <textarea
            rows={2}
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="اكتبي رسالتك أو تفاصيل المهمة/الجلسة للدكتور..."
            style={{
              padding: "8px 12px",
              borderRadius: "8px",
              background: "#0b1d17",
              color: "#F8FAFC",
              border: "1px solid #1e4235",
              fontSize: "0.84rem",
              resize: "vertical",
            }}
          />

          <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
            <button
              type="submit"
              disabled={submitting || !onSubmitToDoctor}
              style={{
                padding: "8px 16px",
                borderRadius: "8px",
                border: "none",
                background: "#10B981",
                color: "#04100b",
                fontWeight: 800,
                fontSize: "0.84rem",
                cursor: submitting || !onSubmitToDoctor ? "not-allowed" : "pointer",
                opacity: submitting || !onSubmitToDoctor ? 0.65 : 1,
              }}
            >
              {submitting ? "جاري الإرسال..." : "إرسال للدكتور الآن"}
            </button>
          </div>
        </form>
      )}

      <div className="dp-progress-track">
        <div className="dp-progress-fill" style={{ width: `${displayProgressPercent}%` }} />
      </div>

      <div className="dp-grid-4">
        <div className="dp-metric-box">
          <small>الساعات المعتمدة ({exactTotals.exactMinutesText} د)</small>
          <strong style={{ color: "#10B981" }}>
            {displayApprovedHours} س ({exactTotals.hoursAndMinutesText})
          </strong>
        </div>
        <div className="dp-metric-box">
          <small>المتبقي للـ 100 ساعة</small>
          <strong style={{ color: "#F5B942" }}>{displayRemainingHours} س</strong>
        </div>
        <div className="dp-metric-box">
          <small>الأيام ({displayElapsedDays}/{displayTotalDays})</small>
          <strong style={{ color: "#22D3EE" }}>
            {displayDaysRemaining} متبقية / {displayTotalDays}
          </strong>
        </div>
        <div className="dp-metric-box">
          <small>
            {typeof onTrack === "boolean"
              ? onTrack
                ? "على المعدل ✅"
                : "محتاجة تزوّدي ⚡"
              : "المعدل اليومي المطلوب"}
          </small>
          <strong style={{ color: "#F8FAFC" }}>{displayExpectedOrRemaining}</strong>
        </div>
      </div>

      <div
        style={{
          marginTop: "12px",
          padding: "10px 14px",
          borderRadius: "12px",
          background: "rgba(15, 23, 42, 0.55)",
          border: "1px solid rgba(16, 185, 129, 0.22)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "10px",
          fontSize: "0.82rem",
          color: "#E2E8F0",
        }}
      >
        <span>
          ⏱️ <strong>دقائق اليوم (من 5:00 ص):</strong>{" "}
          <span style={{ color: "#10B981", fontWeight: 800 }}>
            {todayStats.exactMinutesText} دقيقة ({todayStats.hoursAndMinutesText})
          </span>
        </span>
        <span>
          📚 <strong>الجلسات الفعلية المسجلة:</strong>{" "}
          <span style={{ color: "#22D3EE", fontWeight: 800 }}>{sessions.length} جلسة</span>
        </span>
        <span>
          🏆 <strong>النقاط التراكمية:</strong>{" "}
          <span style={{ color: "#F5B942", fontWeight: 800 }}>{effectiveCumulativePoints} نقطة</span>
        </span>
      </div>

      <div
        style={{
          marginTop: "16px",
          padding: "14px",
          borderRadius: "14px",
          background: "rgba(7, 18, 14, 0.78)",
          border: "1px solid rgba(245, 185, 66, 0.30)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
          <div style={{ color: "#F5B942", fontWeight: 900, fontSize: "0.98rem" }}>🏆 ترتيب المتسابقين — تحدي 100 ساعة</div>
          <span style={{ color: "#94A3B8", fontSize: "0.76rem" }}>{orderedRanked.length} مشترك</span>
        </div>
        {orderedRanked.length === 0 ? (
          <div style={{ color: "#94A3B8", fontSize: "0.84rem", textAlign: "center", padding: "16px 8px" }}>
            لم تُسجّل ساعات معتمدة في التحدي حتى الآن.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {orderedRanked.map((st, idx) => {
              const position = st.rankPosition ?? idx + 1;
              const isMe = Boolean(studentId && st.studentId === studentId);
              const medal = position === 1 ? "🥇" : position === 2 ? "🥈" : position === 3 ? "🥉" : `#${position}`;
              const progress = Math.max(0, Math.min(100, Number(st.pct) || 0));
              const wholeHours = Math.floor((Number(st.totalMins) || 0) / 60);
              const remainingMinutes = Math.max(0, Math.round((Number(st.totalMins) || 0) - wholeHours * 60));
              return (
                <div
                  key={st.studentId}
                  style={{
                    padding: "10px 12px",
                    borderRadius: "11px",
                    background: isMe ? "rgba(16, 185, 129, 0.13)" : "rgba(15, 23, 42, 0.58)",
                    border: isMe ? "1px solid rgba(16, 185, 129, 0.55)" : "1px solid rgba(148, 163, 184, 0.14)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "9px", minWidth: 0 }}>
                      <span style={{ minWidth: "34px", color: position <= 3 ? "#FBBF24" : "#94A3B8", fontWeight: 900, textAlign: "center" }}>{medal}</span>
                      <strong style={{ color: isMe ? "#6EE7B7" : "#F8FAFC", fontSize: "0.86rem" }}>{st.name || "طالبة"}{isMe ? " (أنتِ)" : ""}</strong>
                      {st.reached100 && <span style={{ color: "#FBBF24", fontSize: "0.72rem", fontWeight: 800 }}>أتمّت 100 ساعة 🎉</span>}
                    </div>
                    <span style={{ color: "#34D399", fontWeight: 900, fontSize: "0.82rem", whiteSpace: "nowrap" }}>
                      {wholeHours} س {remainingMinutes} د · {progress}%
                    </span>
                  </div>
                  <div style={{ height: "6px", borderRadius: "99px", background: "rgba(148, 163, 184, 0.16)", overflow: "hidden", marginTop: "8px" }}>
                    <div style={{ width: `${progress}%`, height: "100%", borderRadius: "99px", background: "linear-gradient(90deg, #10B981, #F5B942)" }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {sessions.length > 0 && (
        <div
          style={{
            marginTop: "14px",
            padding: "12px 14px",
            borderRadius: "12px",
            background: "rgba(7, 18, 14, 0.65)",
            border: "1px solid rgba(148, 163, 184, 0.16)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "10px",
              flexWrap: "wrap",
              gap: "8px",
            }}
          >
            <span style={{ fontSize: "0.86rem", fontWeight: 800, color: "#F8FAFC" }}>
              الجلسات الفعلية ({sessions.length})
            </span>
            <span style={{ fontSize: "0.76rem", color: "#94A3B8" }}>
              مرتبطة بقاعدة البيانات · الدقائق الفعلية بدون تصفير للنقاط
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {sessions.slice(0, 6).map((sess) => {
              const st = getSessionStatusLabel(sess);
              const sessFormat = formatExactMinutesAndHours(sess.minutes);
              return (
                <div
                  key={sess.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "8px",
                    padding: "8px 12px",
                    borderRadius: "10px",
                    background: "rgba(15, 23, 42, 0.65)",
                    border: "1px solid rgba(148, 163, 184, 0.12)",
                    fontSize: "0.82rem",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <strong style={{ color: "#F8FAFC" }}>{sess.subject || "جلسة مذاكرة"}</strong>
                    <span style={{ color: "#10B981", fontWeight: 800 }}>
                      {sessFormat.exactMinutesText} د ({sessFormat.hoursDecimal} س)
                    </span>
                    <span
                      style={{
                        padding: "2px 8px",
                        borderRadius: "999px",
                        fontSize: "0.72rem",
                        fontWeight: 700,
                        color: st.color,
                        background: st.bg,
                        border: `1px solid ${st.border}`,
                      }}
                    >
                      {st.label}
                    </span>
                    {sess.studyDay && (
                      <span style={{ color: "#94A3B8", fontSize: "0.74rem" }}>
                        يوم: {sess.studyDay}
                      </span>
                    )}
                  </div>

                  {onSubmitToDoctor && (
                    <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                      <button
                        type="button"
                        onClick={() => handleSelectSessionForSubmit(sess)}
                        style={{
                          padding: "4px 10px",
                          borderRadius: "7px",
                          border: "1px solid rgba(148, 163, 184, 0.28)",
                          background: "transparent",
                          color: "#E2E8F0",
                          fontSize: "0.74rem",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        إرسال بملاحظة
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleQuickSendSession(sess)}
                        style={{
                          padding: "4px 10px",
                          borderRadius: "7px",
                          border: "1px solid rgba(245, 185, 66, 0.45)",
                          background: "rgba(245, 185, 66, 0.16)",
                          color: "#FBBF24",
                          fontSize: "0.74rem",
                          fontWeight: 800,
                          cursor: submitting ? "not-allowed" : "pointer",
                        }}
                      >
                        رسالة للدكتور
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {isDoctor && orderedRanked.length > 0 && onSetFirstBreaker && (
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
            {orderedRanked.map((st, idx) => {
              const pos = st.rankPosition ?? idx + 1;
              const ptsPart =
                typeof st.cumulativePoints === "number" ? ` · ${st.cumulativePoints} نقطة` : "";
              return (
                <option key={st.studentId} value={st.studentId}>
                  #{pos} {st.name} ({st.hoursDecimal} س / {st.totalMins} د{ptsPart})
                </option>
              );
            })}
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
                border: `1px solid ${
                  unlocked ? "rgba(16, 185, 129, 0.4)" : "rgba(148, 163, 184, 0.16)"
                }`,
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
