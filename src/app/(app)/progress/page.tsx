"use client";

import { BarChart3, Medal, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useApp } from "@/components/app-provider";
import { ColumnChart, LineChart, type Point } from "@/components/charts";
import { Button, Card, EmptyState, Field, Input, PageHeader, SectionTitle, Select, Sheet, cn } from "@/components/ui";
import { addDays, formatDate, isISODate, startOfWeek, todayISO } from "@/lib/dates";
import { completedSetRecords, exerciseSeries, personalRecords, sessionDate, sessionSetCounts, sessionVolume } from "@/lib/stats";
import { newId, type BodyWeightLog, type CardioLog } from "@/lib/types";
import { convertDistance, convertWeight, formatDistance, formatWeight, parseDecimal, round } from "@/lib/units";

const RANGES = [
  { value: "4", label: "4W", weeks: 4 },
  { value: "12", label: "12W", weeks: 12 },
  { value: "26", label: "6M", weeks: 26 },
  { value: "all", label: "All", weeks: null },
] as const;

export default function ProgressPage() {
  const app = useApp();
  const unit = app.prefs.weightUnit;
  const dunit = app.prefs.distanceUnit;
  const today = todayISO();
  const [range, setRange] = useState<(typeof RANGES)[number]["value"]>("12");
  const [programId, setProgramId] = useState("all");
  const [exercise, setExercise] = useState<string | null>(null);
  const [logRun, setLogRun] = useState(false);

  const completed = useMemo(() => app.sessions.filter((s) => s.status === "completed"), [app.sessions]);
  const firstDate = useMemo(() => {
    const dates = [...completed.map(sessionDate), ...app.cardio.map((c) => c.date), ...app.bodyWeight.map((b) => b.date)].sort();
    return dates[0] ?? today;
  }, [completed, app.cardio, app.bodyWeight, today]);

  const weeks = RANGES.find((r) => r.value === range)!.weeks;
  const from = weeks ? addDays(startOfWeek(today), -7 * (weeks - 1)) : startOfWeek(firstDate);
  const inRange = (d: string) => d >= from && d <= today;

  const sessions = completed.filter((s) => inRange(sessionDate(s)) && (programId === "all" || s.programId === programId));
  const runs = app.cardio.filter((c) => c.kind === "run" && inRange(c.date));

  // Weekly buckets
  const weekStarts: string[] = [];
  for (let w = from; w <= today; w = addDays(w, 7)) weekStarts.push(w);
  const weekLabel = (w: string) => formatDate(w, { month: "numeric", day: "numeric" });
  const weekTitle = (w: string) => `Week of ${formatDate(w, { month: "short", day: "numeric" })}`;
  const bucket = (d: string) => startOfWeek(d);

  const workoutsPerWeek: Point[] = weekStarts.map((w) => ({
    label: weekLabel(w),
    title: weekTitle(w),
    value: sessions.filter((s) => bucket(sessionDate(s)) === w).length,
  }));
  const volumePerWeek: Point[] = weekStarts.map((w) => ({
    label: weekLabel(w),
    title: weekTitle(w),
    value: sessions.filter((s) => bucket(sessionDate(s)) === w).reduce((n, s) => n + sessionVolume(s, unit), 0),
  }));
  const distancePerWeek: Point[] = weekStarts.map((w) => ({
    label: weekLabel(w),
    title: weekTitle(w),
    value: round(runs.filter((c) => bucket(c.date) === w).reduce((n, c) => n + (c.distance ? convertDistance(c.distance, c.distanceUnit, dunit) : 0), 0), 1),
  }));

  const activeWeeks = weekStarts.filter(
    (w) => sessions.some((s) => bucket(sessionDate(s)) === w) || runs.some((c) => bucket(c.date) === w),
  ).length;
  const totalVolume = volumePerWeek.reduce((n, p) => n + p.value, 0);
  const totalDistance = distancePerWeek.reduce((n, p) => n + p.value, 0);

  // Exercises
  const records = completedSetRecords(sessions, unit);
  const exerciseOptions = [...new Map(records.map((r) => [r.key, r.exerciseName])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const selectedKey = exercise && exerciseOptions.some(([k]) => k === exercise) ? exercise : (exerciseOptions[0]?.[0] ?? null);
  const series = selectedKey ? exerciseSeries(sessions, selectedKey, unit) : [];
  const e1rmPoints: Point[] = series
    .filter((p) => p.e1rm !== null)
    .map((p) => ({ label: formatDate(p.date, { month: "numeric", day: "numeric" }), title: formatDate(p.date, { month: "short", day: "numeric", year: "numeric" }), value: round(p.e1rm!, 1) }));
  const history = records.filter((r) => r.key === selectedKey).reverse().slice(0, 30);
  const { bests } = personalRecords(app.sessions, unit);

  // Body weight
  const bw = [...app.bodyWeight].sort((a, b) => a.date.localeCompare(b.date)).filter((b) => inRange(b.date));
  const bwPoints: Point[] = bw.map((b) => ({
    label: formatDate(b.date, { month: "numeric", day: "numeric" }),
    title: formatDate(b.date, { month: "short", day: "numeric", year: "numeric" }),
    value: round(convertWeight(b.weight, b.unit, unit), 1),
  }));

  const noData = completed.length === 0 && app.cardio.length === 0 && app.bodyWeight.length === 0;

  return (
    <>
      <PageHeader title="Progress" />

      {/* Filters: one row, above everything they scope */}
      <div className="flex gap-2">
        <div role="radiogroup" aria-label="Date range" className="flex flex-1 rounded-2xl bg-surface-2 p-1">
          {RANGES.map((r) => (
            <button
              key={r.value}
              role="radio"
              aria-checked={range === r.value}
              onClick={() => setRange(r.value)}
              aria-label={r.weeks ? `Last ${r.weeks} weeks` : "All time"}
              className={cn("h-9 flex-1 whitespace-nowrap rounded-xl text-xs font-semibold", range === r.value ? "bg-segment text-text shadow-sm" : "text-muted")}
            >
              {r.label}
            </button>
          ))}
        </div>
        {app.programs.length > 0 && (
          <Select aria-label="Program" className="h-11 w-32 shrink-0 truncate pr-2 text-sm" value={programId} onChange={(e) => setProgramId(e.target.value)}>
            <option value="all">All programs</option>
            {app.programs.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
        )}
      </div>

      {noData ? (
        <div className="mt-6">
          <EmptyState icon={BarChart3} title="No training logged yet" body="Finish a workout or log a run and your progress shows up here."
            action={<Button size="sm" variant="secondary" icon={Plus} onClick={() => setLogRun(true)}>Log run</Button>}
          />
        </div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Tile label="Workouts" value={String(sessions.length)} />
            <Tile label="Active weeks" value={`${activeWeeks}/${weekStarts.length}`} />
            <Tile label="Volume" value={formatWeight(totalVolume, unit, 0)} />
            <Tile label="Running" value={formatDistance(totalDistance, dunit)} />
          </div>

          <SectionTitle>Strength workouts per week</SectionTitle>
          <Card><ColumnChart points={workoutsPerWeek} tone="strength" title="Strength workouts per week" /></Card>

          <SectionTitle>Training volume per week ({unit})</SectionTitle>
          <Card><ColumnChart points={volumePerWeek} tone="strength" title={`Training volume per week in ${unit}`} /></Card>

          <SectionTitle action={<Button size="sm" variant="ghost" icon={Plus} onClick={() => setLogRun(true)}>Log run</Button>}>
            Running per week ({dunit})
          </SectionTitle>
          <Card><ColumnChart points={distancePerWeek} tone="run" title={`Running distance per week in ${dunit}`} /></Card>

          <SectionTitle>Exercise progression</SectionTitle>
          {exerciseOptions.length === 0 ? (
            <Card><p className="text-sm text-muted">Complete sets with weight and reps to see strength trends.</p></Card>
          ) : (
            <Card className="space-y-3">
              <Select aria-label="Exercise" value={selectedKey ?? ""} onChange={(e) => setExercise(e.target.value)}>
                {exerciseOptions.map(([k, name]) => (
                  <option key={k} value={k}>{name}</option>
                ))}
              </Select>
              <p className="text-xs text-muted">Best estimated 1-rep max per session ({unit}, Epley formula)</p>
              {e1rmPoints.length >= 2 ? (
                <LineChart points={e1rmPoints} tone="strength" title="Estimated one-rep max per session" />
              ) : (
                <p className="py-4 text-center text-sm text-muted">Log this exercise in two or more sessions to see a trend.</p>
              )}
              <details className="text-sm">
                <summary className="cursor-pointer font-semibold">Weight & rep history</summary>
                <ul className="mt-2 max-h-60 divide-y divide-border overflow-y-auto">
                  {history.map((r, i) => (
                    <li key={i} className="flex justify-between py-1.5 tabular">
                      <span className="text-muted">{formatDate(r.date, { month: "short", day: "numeric" })}</span>
                      <span className="font-medium">{round(r.weight, 1)} {unit} × {r.reps}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </Card>
          )}

          {bests.length > 0 && (
            <>
              <SectionTitle>Personal records (all time)</SectionTitle>
              <Card className="divide-y divide-border py-1">
                {bests.map((b) => (
                  <button key={b.key} onClick={() => setExercise(b.key)} className="flex w-full items-center gap-3 py-2.5 text-left">
                    <Medal className="size-4 shrink-0 text-accent-text" />
                    <span className="min-w-0 flex-1 truncate font-medium">{b.name}</span>
                    <span className="text-right text-sm tabular">
                      <span className="font-semibold">{round(b.bestWeight, 1)} {unit} × {b.bestWeightReps}</span>
                      {b.bestE1rm && <span className="block text-xs text-muted">e1RM {round(b.bestE1rm, 1)}</span>}
                    </span>
                  </button>
                ))}
              </Card>
            </>
          )}
        </>
      )}

      <BodyWeightSection points={bwPoints} logs={bw} />

      {sessions.length > 0 && (
        <>
          <SectionTitle>Workout history</SectionTitle>
          <Card className="divide-y divide-border py-1">
            {[...sessions]
              .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""))
              .slice(0, 50)
              .map((s) => {
                const c = sessionSetCounts(s);
                return (
                  <Link key={s.id} href={`/workout/summary/${s.id}`} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{s.title}</p>
                      <p className="text-xs text-muted">{formatDate(sessionDate(s), { weekday: "short", month: "short", day: "numeric" })}</p>
                    </div>
                    <p className="text-right text-xs text-muted tabular">
                      {c.done} sets
                      <span className="block">{formatWeight(sessionVolume(s, unit), unit, 0)}</span>
                    </p>
                  </Link>
                );
              })}
          </Card>
        </>
      )}

      <Sheet open={logRun} onClose={() => setLogRun(false)} title="Log a run">
        {logRun && <RunForm onDone={() => setLogRun(false)} />}
      </Sheet>
    </>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <Card className="px-4 py-3">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-0.5 truncate text-xl font-bold">{value}</p>
    </Card>
  );
}

function BodyWeightSection({ points, logs }: { points: Point[]; logs: BodyWeightLog[] }) {
  const app = useApp();
  const unit = app.prefs.weightUnit;
  const [date, setDate] = useState(todayISO());
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function add() {
    const w = parseDecimal(value);
    if (w === null || w <= 0 || w >= 1000) return setError("Enter your weight, e.g. 78.4");
    if (!isISODate(date) || date > todayISO()) return setError("Choose today or an earlier date");
    setError(null);
    setBusy(true);
    const existing = app.bodyWeight.find((b) => b.date === date);
    await app.run(() => app.saveBodyWeight({ id: existing?.id ?? newId(), date, weight: w, unit }));
    setBusy(false);
    setValue("");
  }

  return (
    <>
      <SectionTitle>Body weight ({unit})</SectionTitle>
      <Card className="space-y-3">
        {points.length >= 2 ? (
          <LineChart points={points} tone="run" title={`Body weight in ${unit}`} />
        ) : (
          <p className="text-sm text-muted">Add two or more entries to see a trend.</p>
        )}
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Field label="Date">{(id) => <Input id={id} type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} />}</Field>
          </div>
          <div className="w-28">
            <Field label={`Weight (${unit})`}>{(id) => <Input id={id} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />}</Field>
          </div>
          <Button icon={Plus} loading={busy} onClick={add} aria-label="Add body weight" />
        </div>
        {error && <p className="text-xs font-medium text-danger">{error}</p>}
        {logs.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer font-semibold">Entries</summary>
            <ul className="mt-2 max-h-48 divide-y divide-border overflow-y-auto">
              {[...logs].reverse().map((b) => (
                <li key={b.id} className="flex items-center justify-between py-1 tabular">
                  <span className="text-muted">{formatDate(b.date, { month: "short", day: "numeric", year: "numeric" })}</span>
                  <span className="flex items-center gap-1 font-medium">
                    {round(convertWeight(b.weight, b.unit, unit), 1)} {unit}
                    <button aria-label="Delete entry" className="p-2 text-muted" onClick={() => app.run(() => app.deleteBodyWeight(b.id))}>
                      <Trash2 className="size-3.5" />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Card>
    </>
  );
}

function RunForm({ onDone }: { onDone: () => void }) {
  const app = useApp();
  const [date, setDate] = useState(todayISO());
  const [distance, setDistance] = useState("");
  const [minutes, setMinutes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const d = parseDecimal(distance);
    const m = parseDecimal(minutes);
    if (d === null || d <= 0 || d >= 1000) return setError(`Enter the distance in ${app.prefs.distanceUnit}`);
    if (minutes && (m === null || m <= 0)) return setError("Enter the duration in minutes");
    if (!isISODate(date)) return setError("Choose a date");
    setBusy(true);
    const log: CardioLog = { id: newId(), date, kind: "run", distance: d, distanceUnit: app.prefs.distanceUnit, durationMinutes: m, notes: null, scheduleEntryId: null };
    const ok = await app.run(async () => {
      await app.saveCardio(log);
      return true;
    });
    setBusy(false);
    if (ok) {
      app.notify("Run logged");
      onDone();
    }
  }

  return (
    <div className="space-y-4">
      <Field label="Date">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
      <Field label={`Distance (${app.prefs.distanceUnit})`}>{(id) => <Input id={id} inputMode="decimal" value={distance} onChange={(e) => setDistance(e.target.value)} />}</Field>
      <Field label="Duration (minutes)">{(id) => <Input id={id} inputMode="decimal" value={minutes} placeholder="Optional" onChange={(e) => setMinutes(e.target.value)} />}</Field>
      {error && <p className="text-sm font-medium text-danger">{error}</p>}
      <Button block size="lg" loading={busy} onClick={save}>Save run</Button>
    </div>
  );
}
