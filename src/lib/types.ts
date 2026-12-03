import { z } from "zod";

/** ISO calendar date, YYYY-MM-DD (no time zone). */
export type ISODate = string;

export const ACTIVITY_KINDS = ["strength", "run", "pilates", "mobility", "rest"] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export const ACTIVITY_LABELS: Record<ActivityKind, string> = {
  strength: "Strength",
  run: "Run",
  pilates: "Pilates",
  mobility: "Mobility",
  rest: "Rest",
};

export type WeightUnit = "kg" | "lb";
export type DistanceUnit = "km" | "mi";

/* ------------------------------------------------------------------ */
/* Programs                                                            */
/* ------------------------------------------------------------------ */

export const exercisePrescriptionSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, "Exercise name is required").max(120),
  sets: z.number().int().min(1).max(50).nullable(),
  reps: z.string().trim().max(40).nullable(),
  rpe: z.string().trim().max(20).nullable(),
  rir: z.string().trim().max(20).nullable(),
  rest: z.string().trim().max(40).nullable(),
  restSeconds: z.number().int().min(0).max(3600).nullable(),
  notes: z.string().max(1000).nullable(),
  /** Extraction warnings the user should verify. Empty = nothing flagged. */
  flags: z.array(z.string()),
  sourceLine: z.string().optional(),
});
export type ExercisePrescription = z.infer<typeof exercisePrescriptionSchema>;

export const programWorkoutSchema = z.object({
  id: z.string().min(1),
  weekNumber: z.number().int().min(1).max(104),
  /** Order of the workout inside its week, starting at 1. */
  order: z.number().int().min(1),
  name: z.string().trim().min(1, "Workout name is required").max(120),
  notes: z.string().max(2000).nullable(),
  exercises: z.array(exercisePrescriptionSchema),
  flags: z.array(z.string()),
});
export type ProgramWorkout = z.infer<typeof programWorkoutSchema>;

export const programWeekSchema = z.object({
  weekNumber: z.number().int().min(1).max(104),
  isDeload: z.boolean(),
  notes: z.string().max(2000).nullable(),
});
export type ProgramWeek = z.infer<typeof programWeekSchema>;

export const PROGRAM_STATUSES = ["draft", "active", "paused", "archived", "completed"] as const;
export type ProgramStatus = (typeof PROGRAM_STATUSES)[number];
export const PROGRAM_KINDS = ["strength", "running", "hybrid"] as const;
export type ProgramKind = (typeof PROGRAM_KINDS)[number];

export const programSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, "Program name is required").max(120),
  kind: z.enum(PROGRAM_KINDS),
  status: z.enum(PROGRAM_STATUSES),
  durationWeeks: z.number().int().min(1).max(104).nullable(),
  startDate: z.string().nullable(),
  /** Monday-first weekday indexes (0 = Monday … 6 = Sunday). */
  gymDays: z.array(z.number().int().min(0).max(6)),
  weeks: z.array(programWeekSchema),
  workouts: z.array(programWorkoutSchema).min(1, "A program needs at least one workout"),
  progressionNotes: z.string().max(5000).nullable(),
  notes: z.string().max(5000).nullable(),
  sourcePdfPath: z.string().nullable(),
  sourceFileName: z.string().nullable(),
  extractionWarnings: z.array(z.string()),
  createdAt: z.string(),
  pausedAt: z.string().nullable(),
});
export type Program = z.infer<typeof programSchema>;

/* ------------------------------------------------------------------ */
/* Calendar                                                            */
/* ------------------------------------------------------------------ */

export type ScheduleStatus = "scheduled" | "completed" | "skipped";

export interface ScheduleEntry {
  id: string;
  programId: string | null;
  workoutId: string | null;
  /** Position in the program's original workout order (0-based). Null for ad-hoc activities. */
  sequence: number | null;
  date: ISODate;
  /** The date the scheduler first assigned, kept when rescheduling. */
  originalDate: ISODate | null;
  kind: ActivityKind;
  title: string;
  optional: boolean;
  status: ScheduleStatus;
  sessionId: string | null;
  notes: string | null;
}

/** Display status: "missed" is derived, never stored. */
export type EntryDisplayStatus = ScheduleStatus | "missed" | "today";

/* ------------------------------------------------------------------ */
/* Workout sessions                                                    */
/* ------------------------------------------------------------------ */

export interface SetLog {
  id: string;
  setNumber: number;
  targetReps: string | null;
  weight: number | null;
  reps: number | null;
  rpe: number | null;
  rir: number | null;
  completed: boolean;
  completedAt: string | null;
  notes: string | null;
}

export interface SessionExercise {
  id: string;
  name: string;
  order: number;
  prescription: ExercisePrescription | null;
  notes: string | null;
  sets: SetLog[];
}

export type SessionStatus = "active" | "completed" | "abandoned";

export interface WorkoutSession {
  id: string;
  scheduleEntryId: string | null;
  programId: string | null;
  workoutId: string | null;
  title: string;
  weekNumber: number | null;
  status: SessionStatus;
  startedAt: string;
  completedAt: string | null;
  updatedAt: string;
  notes: string | null;
  /** Unit the weights in this session were entered in. */
  unit: WeightUnit;
  exercises: SessionExercise[];
}

/* ------------------------------------------------------------------ */
/* Other logs and preferences                                          */
/* ------------------------------------------------------------------ */

export interface CardioLog {
  id: string;
  date: ISODate;
  kind: "run" | "pilates" | "mobility";
  distance: number | null;
  distanceUnit: DistanceUnit;
  durationMinutes: number | null;
  notes: string | null;
  scheduleEntryId: string | null;
}

export interface BodyWeightLog {
  id: string;
  date: ISODate;
  weight: number;
  unit: WeightUnit;
}

export interface TemplateActivity {
  kind: ActivityKind;
  optional: boolean;
}

/** Seven days, Monday first. */
export type WeeklyTemplate = TemplateActivity[][];

export interface Preferences {
  weightUnit: WeightUnit;
  distanceUnit: DistanceUnit;
  theme: "system" | "light" | "dark";
  defaultRestSeconds: number;
  weeklyTemplate: WeeklyTemplate;
}

export const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const WEEKDAY_LONG = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

/** The user's stated hybrid-athlete week. Editable on the Profile page. */
export const DEFAULT_TEMPLATE: WeeklyTemplate = [
  [{ kind: "strength", optional: false }],
  [{ kind: "run", optional: false }],
  [{ kind: "strength", optional: false }],
  [{ kind: "rest", optional: false }],
  [
    { kind: "strength", optional: false },
    { kind: "run", optional: false },
  ],
  [
    { kind: "strength", optional: false },
    { kind: "pilates", optional: true },
  ],
  [{ kind: "run", optional: false }],
];

export const DEFAULT_PREFERENCES: Preferences = {
  weightUnit: "kg",
  distanceUnit: "km",
  theme: "system",
  defaultRestSeconds: 120,
  weeklyTemplate: DEFAULT_TEMPLATE,
};

export function gymDaysFromTemplate(t: WeeklyTemplate): number[] {
  return t.flatMap((day, i) => (day.some((a) => a.kind === "strength") ? [i] : []));
}

export function newId(): string {
  return crypto.randomUUID();
}
