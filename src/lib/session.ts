import type {
  ExercisePrescription,
  ProgramWorkout,
  ScheduleEntry,
  SessionExercise,
  SetLog,
  WeightUnit,
  WorkoutSession,
} from "./types";
import { newId } from "./types";

function emptySet(setNumber: number, targetReps: string | null): SetLog {
  return {
    id: newId(),
    setNumber,
    targetReps,
    weight: null,
    reps: null,
    rpe: null,
    rir: null,
    completed: false,
    completedAt: null,
    notes: null,
  };
}

function exerciseFromPrescription(p: ExercisePrescription, order: number): SessionExercise {
  // When the program does not say how many sets, start with one and let the user add more.
  const count = p.sets ?? 1;
  return {
    id: newId(),
    name: p.name,
    order,
    prescription: p,
    notes: null,
    sets: Array.from({ length: count }, (_, i) => emptySet(i + 1, p.reps)),
  };
}

export function createSession(opts: {
  workout: ProgramWorkout | null;
  entry: ScheduleEntry | null;
  unit: WeightUnit;
  title?: string;
  now?: Date;
}): WorkoutSession {
  const now = (opts.now ?? new Date()).toISOString();
  return {
    id: newId(),
    scheduleEntryId: opts.entry?.id ?? null,
    programId: opts.entry?.programId ?? null,
    workoutId: opts.workout?.id ?? null,
    title: opts.title ?? opts.workout?.name ?? opts.entry?.title ?? "Workout",
    weekNumber: opts.workout?.weekNumber ?? null,
    status: "active",
    startedAt: now,
    completedAt: null,
    updatedAt: now,
    notes: null,
    unit: opts.unit,
    exercises: (opts.workout?.exercises ?? []).map((p, i) => exerciseFromPrescription(p, i + 1)),
  };
}

export type SetPatch = Partial<Pick<SetLog, "weight" | "reps" | "rpe" | "rir" | "notes">>;

export type SessionAction =
  | { type: "updateSet"; exerciseId: string; setId: string; patch: SetPatch }
  /** `fill` supplies values to use for blank fields when a set is marked complete. */
  | { type: "toggleSet"; exerciseId: string; setId: string; fill?: { weight?: number | null; reps?: number | null } }
  | { type: "addSet"; exerciseId: string }
  | { type: "removeSet"; exerciseId: string; setId: string }
  | { type: "exerciseNotes"; exerciseId: string; notes: string }
  | { type: "sessionNotes"; notes: string }
  | { type: "addExercise"; name: string }
  | { type: "finish" };

function mapExercise(s: WorkoutSession, id: string, fn: (e: SessionExercise) => SessionExercise): SessionExercise[] {
  return s.exercises.map((e) => (e.id === id ? fn(e) : e));
}

function renumber(sets: SetLog[]): SetLog[] {
  return sets.map((s, i) => ({ ...s, setNumber: i + 1 }));
}

export function sessionReducer(s: WorkoutSession, a: SessionAction, now: Date = new Date()): WorkoutSession {
  const stamp = now.toISOString();
  let exercises = s.exercises;
  let extra: Partial<WorkoutSession> = {};
  switch (a.type) {
    case "updateSet":
      exercises = mapExercise(s, a.exerciseId, (e) => ({
        ...e,
        sets: e.sets.map((set) => (set.id === a.setId ? { ...set, ...a.patch } : set)),
      }));
      break;
    case "toggleSet":
      exercises = mapExercise(s, a.exerciseId, (e) => ({
        ...e,
        sets: e.sets.map((set) => {
          if (set.id !== a.setId) return set;
          if (set.completed) return { ...set, completed: false, completedAt: null };
          return {
            ...set,
            weight: set.weight ?? a.fill?.weight ?? null,
            reps: set.reps ?? a.fill?.reps ?? null,
            completed: true,
            completedAt: stamp,
          };
        }),
      }));
      break;
    case "addSet":
      exercises = mapExercise(s, a.exerciseId, (e) => {
        const last = e.sets[e.sets.length - 1];
        return { ...e, sets: [...e.sets, emptySet(e.sets.length + 1, last?.targetReps ?? e.prescription?.reps ?? null)] };
      });
      break;
    case "removeSet":
      exercises = mapExercise(s, a.exerciseId, (e) => ({ ...e, sets: renumber(e.sets.filter((x) => x.id !== a.setId)) }));
      break;
    case "exerciseNotes":
      exercises = mapExercise(s, a.exerciseId, (e) => ({ ...e, notes: a.notes || null }));
      break;
    case "sessionNotes":
      extra = { notes: a.notes || null };
      break;
    case "addExercise": {
      const name = a.name.trim();
      if (!name) return s;
      exercises = [
        ...s.exercises,
        { id: newId(), name, order: s.exercises.length + 1, prescription: null, notes: null, sets: [emptySet(1, null)] },
      ];
      break;
    }
    case "finish":
      extra = { status: "completed", completedAt: stamp };
      break;
  }
  return { ...s, ...extra, exercises, updatedAt: stamp };
}

export function sessionProgress(s: WorkoutSession) {
  let done = 0;
  let total = 0;
  for (const e of s.exercises) {
    total += e.sets.length;
    done += e.sets.filter((x) => x.completed).length;
  }
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) };
}

/** Lower bound of a rep target like "8-10" → 8. Null for "AMRAP", "30s", etc. */
export function targetRepsNumber(target: string | null): number | null {
  if (!target) return null;
  const m = /^(\d{1,3})(?:-\d{1,3})?$/.exec(target.trim());
  return m ? Number(m[1]) : null;
}
