"use client";

import { CalendarDays, Home, Medal, Trophy } from "lucide-react";
import { useApp } from "@/components/app-provider";
import { NextWorkoutCard } from "@/components/entry-cards";
import { ButtonLink, Card, EmptyState, PageHeader, SectionTitle } from "@/components/ui";
import { formatDate, formatDuration, todayISO } from "@/lib/dates";
import { personalRecords, sessionDate, sessionSetCounts, sessionVolume } from "@/lib/stats";
import { convertWeight, formatWeight, round } from "@/lib/units";

export function WorkoutSummary({ sessionId }: { sessionId: string }) {
  const app = useApp();
  const session = app.sessions.find((s) => s.id === sessionId);
  if (!session) return <div className="pt-8"><EmptyState icon={Trophy} title="Workout not found" action={<ButtonLink href="/">Home</ButtonLink>} /></div>;

  const unit = app.prefs.weightUnit;
  const { done, total } = sessionSetCounts(session);
  const volume = sessionVolume(session, unit);
  const duration = session.completedAt ? new Date(session.completedAt).getTime() - new Date(session.startedAt).getTime() : null;
  const prs = personalRecords(app.sessions, unit).events.filter((e) => e.sessionId === session.id);
  const prByExercise = new Map<string, (typeof prs)[number]>();
  for (const p of prs) if (!prByExercise.has(p.key) || p.type === "weight") prByExercise.set(p.key, p);
  const date = sessionDate(session);
  // The next thing still to do, today included (e.g. a run after this lift).
  const next = app.visibleSchedule.find((e) => e.status === "scheduled" && e.kind !== "rest" && e.date >= todayISO()) ?? null;

  return (
    <>
      <PageHeader
        title={session.status === "completed" ? "Workout complete" : "Workout in progress"}
        subtitle={`${session.title} · ${formatDate(date, { weekday: "long", month: "short", day: "numeric" })}`}
      />

      <div className="grid grid-cols-3 gap-2">
        <Stat label="Time" value={duration !== null ? formatDuration(duration) : "—"} />
        <Stat label="Sets" value={`${done}/${total}`} />
        <Stat label="Volume" value={formatWeight(volume, unit, 0)} />
      </div>

      {prByExercise.size > 0 && (
        <Card className="mt-4 border-accent/50 bg-accent/10">
          <p className="flex items-center gap-2 font-semibold">
            <Medal className="size-5 text-accent-text" /> New personal records
          </p>
          <ul className="mt-2 space-y-1 text-sm">
            {[...prByExercise.values()].map((p) => (
              <li key={p.key} className="flex justify-between gap-2">
                <span>{p.exerciseName}</span>
                <span className="font-semibold tabular">
                  {p.type === "weight" ? `${round(p.weight, 1)} ${unit} × ${p.reps}` : `e1RM ${round(p.value, 1)} ${unit}`}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <SectionTitle>Exercises</SectionTitle>
      <Card className="divide-y divide-border py-1">
        {session.exercises.map((ex) => {
          const sets = ex.sets.filter((s) => s.completed);
          return (
            <div key={ex.id} className="py-3">
              <p className="font-semibold">{ex.name}</p>
              {sets.length ? (
                <p className="mt-0.5 text-sm text-muted tabular">
                  {sets
                    .map((s) => `${s.weight != null ? round(convertWeight(s.weight, session.unit, unit), 1) : "–"} × ${s.reps ?? "–"}${s.rpe != null ? ` @${s.rpe}` : s.rir != null ? ` ${s.rir}RIR` : ""}`)
                    .join(" · ")}
                </p>
              ) : (
                <p className="text-sm text-muted">No sets completed</p>
              )}
              {ex.notes && <p className="mt-1 text-xs text-muted">{ex.notes}</p>}
            </div>
          );
        })}
      </Card>
      {session.notes && <p className="mt-3 rounded-2xl bg-surface-2 px-4 py-3 text-sm">{session.notes}</p>}

      <SectionTitle>Up next</SectionTitle>
      {next ? <NextWorkoutCard entry={next} /> : <Card><p className="text-sm text-muted">Nothing else is scheduled.</p></Card>}

      <div className="mt-6 grid grid-cols-2 gap-2">
        <ButtonLink href="/" variant="secondary" icon={Home}>Home</ButtonLink>
        <ButtonLink href="/calendar" variant="secondary" icon={CalendarDays}>Calendar</ButtonLink>
      </div>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="px-3 py-3 text-center">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 truncate text-lg font-bold tabular">{value}</p>
    </Card>
  );
}
