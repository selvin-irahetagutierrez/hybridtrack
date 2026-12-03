import { todayISO } from "./dates";
import type { ISODate, SetLog, WeightUnit, WorkoutSession } from "./types";
import { convertWeight, round } from "./units";

/** Estimated one-rep max (Epley). Null when it can't be estimated sensibly. */
export function estimateOneRepMax(weight: number, reps: number): number | null {
  if (!(weight > 0) || !(reps >= 1) || reps > 15) return null;
  return reps === 1 ? weight : weight * (1 + reps / 30);
}

export function exerciseKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function sessionDate(s: Pick<WorkoutSession, "completedAt" | "startedAt">): ISODate {
  return todayISO(new Date(s.completedAt ?? s.startedAt));
}

export interface SetRecord {
  sessionId: string;
  date: ISODate;
  timestamp: string;
  exerciseName: string;
  key: string;
  weight: number;
  reps: number;
  e1rm: number | null;
}

/** Completed, loaded sets from completed sessions, converted to `unit`, oldest first. */
export function completedSetRecords(sessions: WorkoutSession[], unit: WeightUnit): SetRecord[] {
  const out: SetRecord[] = [];
  const done = sessions
    .filter((s) => s.status === "completed")
    .sort((a, b) => (a.completedAt ?? a.startedAt).localeCompare(b.completedAt ?? b.startedAt));
  for (const s of done) {
    for (const ex of s.exercises) {
      for (const set of ex.sets) {
        if (!set.completed || set.weight === null || set.reps === null || set.reps <= 0) continue;
        const weight = convertWeight(set.weight, s.unit, unit);
        out.push({
          sessionId: s.id,
          date: sessionDate(s),
          timestamp: set.completedAt ?? s.completedAt ?? s.startedAt,
          exerciseName: ex.name,
          key: exerciseKey(ex.name),
          weight,
          reps: set.reps,
          e1rm: estimateOneRepMax(weight, set.reps),
        });
      }
    }
  }
  return out;
}

export interface ExerciseBest {
  key: string;
  name: string;
  bestWeight: number;
  bestWeightReps: number;
  bestWeightDate: ISODate;
  bestE1rm: number | null;
  bestE1rmDate: ISODate | null;
}

export interface PREvent {
  sessionId: string;
  date: ISODate;
  exerciseName: string;
  key: string;
  type: "weight" | "e1rm";
  weight: number;
  reps: number;
  value: number;
  previous: number;
}

/**
 * Walks history in order. A PR is a set that beats the previous best for that
 * exercise; the first time an exercise is logged sets a baseline, not a PR.
 */
export function personalRecords(sessions: WorkoutSession[], unit: WeightUnit) {
  const bests = new Map<string, ExerciseBest>();
  const events: PREvent[] = [];
  for (const r of completedSetRecords(sessions, unit)) {
    const best = bests.get(r.key);
    if (!best) {
      bests.set(r.key, {
        key: r.key,
        name: r.exerciseName,
        bestWeight: r.weight,
        bestWeightReps: r.reps,
        bestWeightDate: r.date,
        bestE1rm: r.e1rm,
        bestE1rmDate: r.e1rm ? r.date : null,
      });
      continue;
    }
    const eps = 1e-6;
    if (r.weight > best.bestWeight + eps) {
      events.push({ ...base(r), type: "weight", value: r.weight, previous: best.bestWeight });
      best.bestWeight = r.weight;
      best.bestWeightReps = r.reps;
      best.bestWeightDate = r.date;
    }
    if (r.e1rm !== null && (best.bestE1rm === null || r.e1rm > best.bestE1rm + eps)) {
      if (best.bestE1rm !== null) events.push({ ...base(r), type: "e1rm", value: r.e1rm, previous: best.bestE1rm });
      best.bestE1rm = r.e1rm;
      best.bestE1rmDate = r.date;
    }
  }
  return { bests: [...bests.values()].sort((a, b) => a.name.localeCompare(b.name)), events };
}

function base(r: SetRecord) {
  return { sessionId: r.sessionId, date: r.date, exerciseName: r.exerciseName, key: r.key, weight: r.weight, reps: r.reps };
}

/** One PR per exercise and session (weight PRs win over e1RM PRs), newest first. */
export function recentPRs(sessions: WorkoutSession[], unit: WeightUnit, limit = 5): PREvent[] {
  const { events } = personalRecords(sessions, unit);
  const seen = new Set<string>();
  const out: PREvent[] = [];
  for (const e of [...events].reverse().sort((a, b) => (a.type === b.type ? 0 : a.type === "weight" ? -1 : 1))) {
    const id = `${e.sessionId}:${e.key}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(e);
  }
  return out.sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}

export function sessionVolume(session: WorkoutSession, unit: WeightUnit): number {
  let v = 0;
  for (const ex of session.exercises)
    for (const s of ex.sets)
      if (s.completed && s.weight !== null && s.reps !== null) v += convertWeight(s.weight, session.unit, unit) * s.reps;
  return round(v, 0);
}

export function sessionSetCounts(session: WorkoutSession) {
  let done = 0;
  let total = 0;
  for (const ex of session.exercises) {
    total += ex.sets.length;
    done += ex.sets.filter((s) => s.completed).length;
  }
  return { done, total };
}

export interface PreviousPerformance {
  date: ISODate;
  unit: WeightUnit;
  sets: SetLog[];
}

/** The most recent completed session (other than `excludeSessionId`) that logged this exercise. */
export function previousPerformance(
  sessions: WorkoutSession[],
  exerciseName: string,
  excludeSessionId?: string,
): PreviousPerformance | null {
  const key = exerciseKey(exerciseName);
  const candidates = sessions
    .filter((s) => s.status === "completed" && s.id !== excludeSessionId)
    .sort((a, b) => (b.completedAt ?? b.startedAt).localeCompare(a.completedAt ?? a.startedAt));
  for (const s of candidates) {
    const ex = s.exercises.find((e) => exerciseKey(e.name) === key);
    const sets = ex?.sets.filter((set) => set.completed) ?? [];
    if (sets.length) return { date: sessionDate(s), unit: s.unit, sets };
  }
  return null;
}

/** Strength progression series for one exercise: best e1RM and top weight per session. */
export function exerciseSeries(sessions: WorkoutSession[], key: string, unit: WeightUnit) {
  const bySession = new Map<string, { date: ISODate; e1rm: number | null; top: number; volume: number }>();
  for (const r of completedSetRecords(sessions, unit)) {
    if (r.key !== key) continue;
    const p = bySession.get(r.sessionId) ?? { date: r.date, e1rm: null, top: 0, volume: 0 };
    p.top = Math.max(p.top, r.weight);
    if (r.e1rm !== null) p.e1rm = Math.max(p.e1rm ?? 0, r.e1rm);
    p.volume += r.weight * r.reps;
    bySession.set(r.sessionId, p);
  }
  return [...bySession.values()].sort((a, b) => a.date.localeCompare(b.date));
}
