"use client";

import React, { useMemo, useState } from "react";
import { getSupabaseBrowserClient } from "../lib/supabase";
import { PlatformDashboardHub } from "../components/PlatformDashboardHub";
import { DARK_PREMIUM_THEME } from "../lib/platform-config";

export default function HomePage() {
  const theme = DARK_PREMIUM_THEME;
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const [userId, setUserId] = useState("student-demo-1");
  const [fullName, setFullName] = useState("مريم عامر");
  const [isDoctor, setIsDoctor] = useState(false);

  return (
    <main
      dir="rtl"
      style={{
        backgroundColor: theme.surfacePrimary,
        color: theme.textPrimary,
      }}
      className="min-h-screen px-4 py-6 sm:px-8"
    >
      <div className="mx-auto max-w-6xl space-y-5">
        <header
          style={{
            backgroundColor: theme.surfaceElevated,
            border: `1px solid ${theme.borderSubtle}`,
          }}
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5"
        >
          <div>
            <p style={{ color: theme.accentGold }} className="text-xs font-bold">
              إصدار جاهز للتشغيل والنشر الفوري
            </p>
            <h1 className="text-xl font-extrabold sm:text-2xl">
              منصة تيم متابعة دكتور عمر جمال
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="الاسم..."
              style={{
                backgroundColor: theme.surfacePrimary,
                border: `1px solid ${theme.borderSubtle}`,
                color: theme.textPrimary,
              }}
              className="w-36 rounded-xl px-3 py-1.5 outline-none"
            />
            <input
              type="text"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              placeholder="المعرف..."
              style={{
                backgroundColor: theme.surfacePrimary,
                border: `1px solid ${theme.borderSubtle}`,
                color: theme.textPrimary,
              }}
              className="w-36 rounded-xl px-3 py-1.5 outline-none"
            />
            <button
              type="button"
              onClick={() => setIsDoctor((prev) => !prev)}
              style={{
                backgroundColor: isDoctor ? theme.accentEmerald : theme.surfacePrimary,
                color: isDoctor ? "#07090F" : theme.textPrimary,
                border: `1px solid ${theme.borderSubtle}`,
              }}
              className="rounded-xl px-3.5 py-1.5 font-extrabold transition"
            >
              {isDoctor ? "وضع: دكتور" : "وضع: طالب"}
            </button>
          </div>
        </header>

        <PlatformDashboardHub
          supabase={supabase}
          currentUserId={userId || "student-demo-1"}
          currentUserName={fullName || "طالب القمة"}
          isDoctor={isDoctor}
          challengeStartDayKey="2026-12-08"
        />
      </div>
    </main>
  );
}
