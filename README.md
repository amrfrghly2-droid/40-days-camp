# 40 DAYS CAMP — starter project

Arabic-first responsive web app for a 40-day study camp (target: 50 students, one admin). Includes a landing page, email/password login, student task list with live updates, study timer/session logging, and a basic admin dashboard to add per-student tasks and review student/session data.

## Important status
This is a **starter implementation**, not a deployed or production-ready service. It needs a Supabase project, environment variables, an admin account, security review, and testing before real students use it. No student data has been created or uploaded.

## Stack
- Next.js 15 + React + TypeScript
- Supabase Auth + PostgreSQL + Row Level Security + Realtime
- Responsive Arabic RTL interface

## Setup
1. Create a Supabase project at https://supabase.com.
2. Open **SQL Editor** in Supabase and run `supabase/schema.sql`.
3. In Supabase **Project Settings → API**, copy the Project URL and anon/public key.
4. Copy `.env.example` to `.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
5. Install Node.js 20+ and run:
   ```bash
   npm install
   npm run dev
   ```
6. Open http://localhost:3000.

## Create the admin safely
1. In Supabase Authentication, create the admin user with a strong password.
2. In SQL Editor, run the following, replacing the email with the admin email:
   ```sql
   update public.profiles
   set role = 'admin', full_name = 'مدير المعسكر'
   where email = 'admin@example.com';
   ```
3. Create student accounts from Supabase Authentication → Users (or implement an admin-only invitation function before public launch). The auth trigger automatically creates each student's profile with the `student` role.
4. To set student names:
   ```sql
   update public.profiles set full_name = 'اسم الطالبة' where email = 'student@example.com';
   ```

Never expose the Supabase `service_role` key in the browser or commit it to this project. Only the anon/public key belongs in `.env.local`.

## Current functionality
- Student login and role-based redirect.
- Student sees only their own assigned tasks and can mark them complete/pending.
- Study timer records subject, session type and duration.
- Admin can view registered student profiles, assign tasks, and review recent study sessions.
- Task changes are subscribed through Supabase Realtime.
- Habit tracking tables are prepared in the database but the UI is not yet connected.

## Before public launch — required next work
- Add admin-only server-side user invitation/creation (do not allow public role changes).
- Move timer session creation to a server-validated flow with start/end session records; current browser timer is a convenience timer, not tamper-proof proof of study.
- Restrict student task updates to `status` and `completed_at` only using a database function/column-level grants or RPC; review RLS policies with a security professional.
- Add daily habit UI with privacy choices; habits are private to each student by default.
- Add leaderboards with transparent scoring rules and safeguards against duplicate/false sessions.
- Add teams, announcements, daily reports, weekly summaries, CSV export, and student support tickets.
- Add rate limits, backups, privacy notice, retention policy, and test accounts.
- Test with 5–10 volunteers before onboarding all 50 students.

## Data model
`profiles`, `tasks`, `study_sessions`, `daily_habits`, `teams`, `team_members`, `announcements`.

## Deployment
Deploy the Next.js app to Vercel (or another Next.js host), add the same two public environment variables, and set the deployed URL in Supabase Auth → URL Configuration. Configure allowed redirect URLs before enabling email confirmation.
