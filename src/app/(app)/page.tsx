"use client";

import { BedDouble, Check, Dumbbell, FileUp, Footprints, Medal, Play } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/components/app-provider";
import { EntrySheet, NextWorkoutCard, entrySubtitle, useEntryDetails } from "@/components/entry-cards";
import { LogoMark } from "@/components/logo";
import { MissedBanner } from "@/components/missed-banner";
import { Button, ButtonLink, Card, EmptyState, KindIcon, ProgressBar, SectionTitle, StatusBadge } from "@/components/ui";
import { diffDays, formatDate, startOfWeek, todayISO } from "@/lib/dates";
import { displayStatus, programProgress, weeklyCompletion } from "@/lib/schedule";
import { recentPRs, sessionDate, sessionVolume } from "@/lib/stats";
import type { ScheduleEntry } from "@/lib/types";
import { convertDistance, formatDistance, formatWeight, round } from "@/lib/units";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default function HomePage() {
  const app = useApp();
  const today = todayISO();
  const [open, setOpen] = useState<ScheduleEntry | null>(null);
  const openEntry = open ? (app.schedule.find((e) => e.id === open.id) ?? null) : null;

  const todays = app.visibleSchedule.filter((e) => e.date === today);
  const next = app.visibleSchedule.find((e) => e.date > today && e.status === "scheduled" && e.kind !== "rest");
  const active = app.programs.filter((p) => p.status === "active");
  const activeSession = app.sessions.find((s) => s.status === "active");
  const week = weeklyCompletion(app.visibleSchedule, today);

  const weekStart = startOfWeek(today);
  const inThisWeek = (d: string) => diffDays(d, weekStart) >= 0 && diffDays(d, weekStart) < 7;
  const unit = app.prefs.weightUnit;
  const dunit = app.prefs.distanceUnit;
  const strengthWeek = app.sessions.filter((s) => s.status === "completed" && inThisWeek(sessionDate(s)));
  const volumeWeek = strengthWeek.reduce((n, s) => n + sessionVolume(s, unit), 0);
  const runsWeek = app.cardio.filter((c) => c.kind === "run" && inThisWeek(c.date));
  const distWeek = runsWeek.reduce((n, c) => n + (c.distance ? convertDistance(c.distance, c.distanceUnit, dunit) : 0), 0);
  const prs = recentPRs(app.sessions, unit, 3);

  return (
    <>
      <header className="flex items-center justify-between pb-5 pt-4">
        <div>
          <p className="text-sm font-medium text-muted">{formatDate(today, { weekday: "long", month: "long", day: "numeric" })}</p>
          <h1 className="text-[28px] font-bold tracking-tight">{greeting()}</h1>
        </div>
        <LogoMark className="size-10" />
      </header>

      {app.programs.length === 0 ? (
        <EmptyState
          icon={FileUp}
          title="Start with your program"
          body="Import the PDF of a training program you already follow. HybridTrack turns it into a calendar and tracks every set."
          action={<ButtonLink href="/programs/import" icon={FileUp}>Import a PDF</ButtonLink>}
        />
      ) : (
        <>
          <MissedBanner />

          {activeSession && activeSession.scheduleEntryId && !todays.some((e) => e.id === activeSession.scheduleEntryId) && (
            <Link href={`/workout/${activeSession.scheduleEntryId}`} className="mb-4 block">
              <Card className="flex items-center gap-3 border-accent">
                <Play className="size-5" />
                <span className="flex-1 font-semibold">Resume {activeSession.title}</span>
              </Card>
            </Link>
          )}

          <SectionTitle>Today</SectionTitle>
          {todays.length === 0 ? (
            <Card className="flex items-center gap-3">
              <KindIcon kind="rest" />
              <p className="text-muted">Nothing scheduled today.</p>
            </Card>
          ) : (
            <div className="space-y-3">
              {todays.map((e) => (
                <TodayCard key={e.id} entry={e} onOpen={() => setOpen(e)} />
              ))}
            </div>
          )}

          {next && (
            <>
              <SectionTitle>Up next</SectionTitle>
              <NextWorkoutCard entry={next} />
            </>
          )}

          {active.map((p) => {
            const prog = programProgress(p, app.schedule);
            return (
              <Link key={p.id} href={`/programs/${p.id}`} className="mt-3 block">
                <Card className="space-y-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate font-semibold">{p.name}</p>
                    <p className="shrink-0 text-sm font-semibold text-accent-text">{prog.percent}%</p>
                  </div>
                  <ProgressBar value={prog.percent} label="Program completion" />
                  <p className="text-sm text-muted tabular">
                    {prog.currentWeek ? `Week ${prog.currentWeek} of ${prog.totalWeeks}` : `${prog.totalWeeks} weeks`} · {prog.completed}/{prog.total} workouts
                    {p.weeks.find((w) => w.weekNumber === prog.currentWeek)?.isDeload && " · Deload week"}
                  </p>
                </Card>
              </Link>
            );
          })}

          <SectionTitle>This week</SectionTitle>
          <Card className="space-y-2.5">
            <div className="flex items-baseline justify-between">
              <p className="font-semibold">Planned sessions</p>
              <p className="text-sm text-muted tabular">
                {week.completed}/{week.total}
              </p>
            </div>
            <ProgressBar value={week.total ? (week.completed / week.total) * 100 : 0} label="Weekly completion" />
          </Card>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Card>
              <Dumbbell className="size-5 text-accent-text" />
              <p className="mt-2 text-2xl font-bold tabular">{strengthWeek.length}</p>
              <p className="text-xs text-muted">strength sessions</p>
              <p className="mt-1 text-xs font-medium tabular">{formatWeight(volumeWeek, unit, 0)} volume</p>
            </Card>
            <Card>
              <Footprints className="size-5 text-run" />
              <p className="mt-2 text-2xl font-bold tabular">{formatDistance(distWeek, dunit)}</p>
              <p className="text-xs text-muted">running</p>
              <p className="mt-1 text-xs font-medium tabular">{runsWeek.length} run{runsWeek.length === 1 ? "" : "s"}</p>
            </Card>
          </div>

          {prs.length > 0 && (
            <>
              <SectionTitle>Recent personal records</SectionTitle>
              <Card className="divide-y divide-border py-1">
                {prs.map((p) => (
                  <div key={`${p.sessionId}${p.key}`} className="flex items-center gap-3 py-2.5">
                    <Medal className="size-5 shrink-0 text-accent-text" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{p.exerciseName}</p>
                      <p className="text-xs text-muted">{formatDate(p.date, { month: "short", day: "numeric" })}</p>
                    </div>
                    <p className="font-semibold tabular">
                      {p.type === "weight" ? `${round(p.weight, 1)} ${unit} × ${p.reps}` : `e1RM ${round(p.value, 1)}`}
                    </p>
                  </div>
                ))}
              </Card>
            </>
          )}
        </>
      )}

      <EntrySheet entry={openEntry} onClose={() => setOpen(null)} />
    </>
  );
}

function TodayCard({ entry, onOpen }: { entry: ScheduleEntry; onOpen: () => void }) {
  const d = useEntryDetails(entry);
  const status = displayStatus(entry);
  if (entry.kind === "rest") {
    return (
      <Card className="flex items-center gap-3">
        <KindIcon kind="rest" />
        <div className="flex-1">
          <p className="font-semibold">Rest day</p>
          <p className="text-sm text-muted">Recover well.</p>
        </div>
        <BedDouble className="size-5 text-muted" />
      </Card>
    );
  }
  if (entry.kind === "strength") {
    return (
      <Card className="space-y-4 bg-text text-bg">
        <div className="flex items-start gap-3">
          <KindIcon kind="strength" size="lg" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xl font-bold">{entry.title}</p>
            <p className="text-sm opacity-70">{entrySubtitle(entry, d)}</p>
          </div>
          {status === "completed" && (
            <span className="rounded-full bg-accent px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-accent-ink">Done</span>
          )}
        </div>
        {d.workout && entry.status === "scheduled" && (
          <p className="line-clamp-2 text-sm opacity-80">{d.workout.exercises.map((e) => e.name).join(" · ")}</p>
        )}
        {entry.status === "scheduled" ? (
          <ButtonLink href={`/workout/${entry.id}`} block size="lg" icon={Play}>
            {d.session?.status === "active" ? "Resume workout" : "Start workout"}
          </ButtonLink>
        ) : entry.status === "completed" && entry.sessionId ? (
          <ButtonLink href={`/workout/summary/${entry.sessionId}`} block variant="secondary" icon={Check}>
            View summary
          </ButtonLink>
        ) : (
          <Button block variant="secondary" onClick={onOpen}>Options</Button>
        )}
      </Card>
    );
  }
  return (
    <button onClick={onOpen} className="block w-full text-left active:scale-[0.99]">
      <Card className="flex items-center gap-3">
        <KindIcon kind={entry.kind} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{entry.title}</p>
          <p className="text-sm text-muted">{entry.optional ? "Optional" : "Tap to log"}</p>
        </div>
        <StatusBadge status={status} />
      </Card>
    </button>
  );
}
