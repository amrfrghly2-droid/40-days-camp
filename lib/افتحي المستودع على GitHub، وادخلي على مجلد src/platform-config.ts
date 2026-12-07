export type StudyDayKey = string; // YYYY-MM-DD based on 05:00 AM Cairo reset

export interface PlatformTheme {
  surfacePrimary: string;
  surfaceElevated: string;
  surfaceGlass: string;
  borderSubtle: string;
  accentGold: string;
  accentEmerald: string;
  accentCyan: string;
  accentRose: string;
  textPrimary: string;
  textMuted: string;
}

export const DARK_PREMIUM_THEME: PlatformTheme = {
  surfacePrimary: "#07090F",
  surfaceElevated: "#0E1320",
  surfaceGlass: "rgba(18, 25, 43, 0.72)",
  borderSubtle: "rgba(148, 163, 184, 0.16)",
  accentGold: "#F5B942",
  accentEmerald: "#10B981",
  accentCyan: "#22D3EE",
  accentRose: "#FB7185",
  textPrimary: "#F8FAFC",
  textMuted: "#94A3B8",
};

export interface BadgeDefinition {
  id: string;
  title: string;
  description: string;
  minApprovedHours: number;
  icon: string;
}

export const PLATFORM_BADGES: BadgeDefinition[] = [
  {
    id: "first_step",
    title: "بداية الثبات",
    description: "أول ساعة تركيز معتمدة من الدكتور",
    minApprovedHours: 1,
    icon: "✦",
  },
  {
    id: "focus_builder",
    title: "صانع الإنجاز",
    description: "الوصول إلى 25 ساعة تركيز معتمدة",
    minApprovedHours: 25,
    icon: "⚡",
  },
  {
    id: "hundred_club",
    title: "فرسان المئة ساعة",
    description: "إتمام 100 ساعة معتمدة في التحدي",
    minApprovedHours: 100,
    icon: "👑",
  },
];

export interface AuditLogEntry {
  id: string;
  actorRole: "doctor" | "student" | "system";
  actorName: string;
  actionType:
    | "approve_task_hours"
    | "approve_session_hours"
    | "update_challenge_target"
    | "award_badge"
    | "sync_time";
  targetId: string;
  details: string;
  createdAtIso: string;
}

export const CHALLENGE_100_CONFIG = {
  targetHours: 100,
  durationDays: 12,
  resetHourCairo: 5, // 05:00 AM Cairo time
};
