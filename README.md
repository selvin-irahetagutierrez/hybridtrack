# HybridTrack

A mobile-first training app for hybrid athletes. You **upload the workout program you already follow as a PDF**; HybridTrack extracts it, lets you review and fix every detail, lays it onto your calendar around your runs and rest days, and tracks every set.

It never generates or invents training: anything it can't read with confidence is flagged for you to check.

## Features

| Area | What you get |
|---|---|
| **PDF import** | Text PDFs read in the browser with pdf.js (`unpdf`); scanned PDFs via on-device OCR (`tesseract.js`). Extracts program name, duration, weeks (incl. deload and week ranges like "Weeks 1–4"), workouts, exercises, sets × reps, RPE, RIR, rest, notes and progression rules. Tables with header rows are read by column. |
| **Review screen** | Edit everything before importing. Missing values are flagged (never guessed); unclassifiable lines are listed with "Exercise / Note / Dismiss" actions. "Repeat weeks" only when you ask. |
| **Calendar** | Start date + gym days → each program week maps to a calendar week. Week and month views. Move, **postpone** (shifts this and later workouts one slot, order kept), **skip** (sequence continues), catch up after missed workouts, add runs/Pilates/mobility/rest. |
| **Live workout** | Every exercise with prescription and previous performance; per-set weight, reps, RPE/RIR, notes; adjustable rest timer; progress bar. Saved to the device on every change and synced to the database shortly after: refresh-proof. |
| **Summary** | Duration, sets, volume, new PRs, and the next scheduled session. |
| **Dashboard** | Today, up next, current week, program %, weekly completion, strength & running summaries, recent PRs. |
| **Progress** | Weekly workouts, volume and running distance, e1RM progression per exercise, weight × rep history, PRs, body weight, workout history. Range and program filters; tap/hover tooltips; table view for every chart. |
| **Programs** | Multiple programs: draft → active → paused/resumed → archived/completed. History is kept across programs. Separate running and strength programs are supported. |
| **App** | Dark/light/auto theme, kg/lb, km/mi, editable weekly template (preset to Mon strength · Tue run · Wed strength · Thu rest · Fri strength + run · Sat strength + optional Pilates · Sun run), installable PWA. |

## Tech stack

Next.js 16 (App Router, Cache Components) · TypeScript · Tailwind CSS 4 · Supabase (Auth, Postgres with RLS, private Storage) · unpdf · tesseract.js · zod · Vitest · Playwright.

## Quick start (demo mode, no account needed)

```bash
npm install
npm run dev
```

Open http://localhost:3000. Without Supabase keys the app runs in **demo mode**: everything works, data is stored in this browser's localStorage only, and the original PDF isn't kept. Try it with the included sample: `samples/sample-program.pdf` (re-create with `npm run sample:pdf`).

To use it on your iPhone during development, open `http://<your-computer's-LAN-IP>:3000` on the same Wi-Fi.

## Setting up Supabase (accounts, sync, private PDF storage)

1. Create a free project at [supabase.com](https://supabase.com) (Free plan: 500 MB database, 1 GB file storage, 50k monthly active users).
2. In **SQL Editor**, paste and run `supabase/migrations/0001_init.sql`. It creates the tables, row-level-security policies and the private `program-pdfs` bucket.
3. **Authentication → URL Configuration**: set *Site URL* to your app URL (e.g. `http://localhost:3000`, later your Vercel URL) and add `<url>/auth/callback` to *Redirect URLs*.
4. **Project Settings → API**: copy the project URL and the publishable (or legacy anon) key into `.env.local`:

   ```bash
   cp .env.example .env.local   # then edit the two values
   ```

5. Restart `npm run dev`. You'll now see the sign-in screen.

> Email confirmation is on by default in Supabase. You can turn it off under *Authentication → Sign In / Providers → Email* while testing. The built-in email sender is rate-limited (a few emails per hour); for real use, add your own SMTP under *Authentication → SMTP*.

## Deploying to Vercel (free Hobby plan)

1. Push this folder to a GitHub repository.
2. In Vercel: **Add New → Project**, import the repo (framework is detected automatically).
3. Add the environment variables `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
4. Deploy, then add the Vercel URL (and `/auth/callback`) to Supabase's URL configuration (step 3 above).
5. On your iPhone, open the site in Safari → Share → **Add to Home Screen**.

## Costs

Everything runs on free tiers: Supabase Free, Vercel Hobby (personal, non-commercial use), and open-source libraries. OCR runs on your device; the first scan downloads its language model (~10 MB) from a public CDN. **No paid services are used.** If you later want AI-assisted extraction for unusual PDF layouts, that would be a paid API (typically a few cents per PDF) and would only be added with your approval.

Note: Supabase pauses free projects after a week of inactivity; open the dashboard to resume one.

## Security model

- **Authentication:** Supabase Auth (email + password or magic link). Sessions live in HTTP-only cookies managed by `@supabase/ssr`; `src/proxy.ts` refreshes them and redirects signed-out visitors.
- **Data isolation:** every table has row-level security (`user_id = auth.uid()`), and composite foreign keys `(id, user_id)` stop rows from referencing another user's data. The browser talks to Supabase directly, and Postgres enforces access.
- **Private files:** PDFs are stored at `program-pdfs/<user id>/<random id>.pdf` in a private bucket; storage policies allow access only to the owner, and viewing uses 5-minute signed URLs.
- **Keys:** only the publishable/anon key reaches the browser (that's its purpose). No service-role key is used anywhere.
- **Validation:** program data is validated with zod before saving; the database adds CHECK constraints on lengths and numeric ranges; uploads are checked for the `%PDF-` signature and a 20 MB limit.
- **PDF privacy:** PDFs are parsed on your device and are never sent to a third-party or AI service.

## How PDF extraction works

`src/lib/pdf/lines.ts` rebuilds lines and table cells from text positions; `src/lib/pdf/parse.ts` classifies each line (week header, workout header, table header, exercise, note, progression, deload) with rules. Exercise lines understand formats like `4 x 6-8 @ RPE 8, rest 2-3 min`, `3 sets of 10 reps each leg, 2 RIR`, `3×AMRAP`, `Plank 3 x 45s`, name-on-one-line/sets-on-the-next, and header tables (`Exercise | Sets | Reps | RPE | Rest | Notes`). Values without a clear source are left blank and flagged.

Limits: very unusual layouts (multi-column pages, images of tables) may need more manual review; OCR quality depends on the scan.

## Testing

```bash
npm test            # unit tests: parser, scheduler, stats, session logic, units
npm run typecheck
npm run lint
npm run test:e2e    # builds, then runs the full MVP flow in Chromium at iPhone size (demo mode)
```

The first e2e run needs a browser: `npx playwright install chromium`.

The e2e test covers: upload PDF → review & fix flagged data → generate calendar → start today's workout → log sets → refresh mid-workout (nothing lost) → finish → summary with the next session → history persists after reload.

## Project structure

```
src/
  app/
    (app)/              signed-in screens: home, calendar, programs, progress, profile, workout
    auth/callback/      email-link sign-in
    login/
    manifest.ts         PWA manifest (+ icons in icon-*.png/, apple-icon.tsx)
  components/           UI kit, app provider (data + mutations), program editor, charts…
  lib/
    pdf/                text extraction, line reconstruction, parser (+ tests)
    data/               Repo interface with Supabase and local (demo) implementations
    schedule.ts         calendar generation, postpone, catch-up (+ tests)
    session.ts          live workout state (+ tests)
    stats.ts            e1RM, PRs, volume, previous performance (+ tests)
  proxy.ts              session refresh and route protection
supabase/migrations/    database schema, RLS and storage policies
e2e/                    Playwright tests and a dependency-free PDF generator
```

## Roadmap

- Structured running-plan import (intervals, paces) and a run-session tracker
- Offline write queue for workouts started with no connection
- Export (CSV) of workout history
- Optional AI-assisted extraction for complex PDFs (paid, opt-in)
