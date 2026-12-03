import { addDays, diffDays, maxDate, startOfWeek, todayISO, weekdayIndex } from "./dates";
import type {
  EntryDisplayStatus,
  ISODate,
  Program,
  ProgramWorkout,
  ScheduleEntry,
  WeeklyTemplate,
} from "./types";
import { newId } from "./types";

export class ScheduleError extends Error {}

/** Program workouts in their original order: by week, then by order within the week. */
export function orderedWorkouts(program: Pick<Program, "workouts">): ProgramWorkout[] {
  return [...program.workouts].sort((a, b) => a.weekNumber - b.weekNumber || a.order - b.order);
}

function nextGymDay(from: ISODate, gymDays: Set<number>): ISODate {
  let d = from;
  for (let i = 0; i < 7; i++) {
    if (gymDays.has(weekdayIndex(d))) return d;
    d = addDays(d, 1);
  }
  throw new ScheduleError("No gym days selected");
}

/**
 * Assigns every program workout to a calendar date.
 *
 * Program week N lines up with the Nth calendar week counted from the start
 * date's week. Workouts of a week go to that week's gym days in order. If a week
 * has more workouts than gym days left (or the start date falls mid-week), the
 * rest spill into the following gym days, and the next program week starts no
 * earlier than the Monday after the last spilled workout, so weeks never overlap
 * and the original order is always kept.
 */
export function generateProgramSchedule(
  program: Pick<Program, "id" | "workouts">,
  startDate: ISODate,
  gymDays: number[],
): ScheduleEntry[] {
  const days = new Set(gymDays);
  if (days.size === 0) throw new ScheduleError("Choose at least one gym day");
  const workouts = orderedWorkouts(program);
  if (workouts.length === 0) throw new ScheduleError("The program has no workouts");

  const byWeek = new Map<number, ProgramWorkout[]>();
  for (const w of workouts) {
    const list = byWeek.get(w.weekNumber) ?? [];
    list.push(w);
    byWeek.set(w.weekNumber, list);
  }
  const weekNumbers = [...byWeek.keys()].sort((a, b) => a - b);
  const firstWeekNumber = weekNumbers[0];
  const firstMonday = startOfWeek(startDate);

  const entries: ScheduleEntry[] = [];
  let earliestWeekStart = firstMonday;
  let sequence = 0;

  for (const weekNumber of weekNumbers) {
    const alignedStart = addDays(firstMonday, 7 * (weekNumber - firstWeekNumber));
    let day = maxDate(maxDate(alignedStart, earliestWeekStart), startDate);
    let last = day;
    for (const workout of byWeek.get(weekNumber)!) {
      day = nextGymDay(day, days);
      entries.push({
        id: newId(),
        programId: program.id,
        workoutId: workout.id,
        sequence: sequence++,
        date: day,
        originalDate: day,
        kind: "strength",
        title: workout.name,
        optional: false,
        status: "scheduled",
        sessionId: null,
        notes: null,
      });
      last = day;
      day = addDays(day, 1);
    }
    earliestWeekStart = addDays(startOfWeek(last), 7);
  }
  return entries;
}

/**
 * Creates the non-strength activities of the weekly template (runs, Pilates,
 * mobility, rest days) for every date in [from, to].
 */
export function generateTemplateActivities(
  template: WeeklyTemplate,
  from: ISODate,
  to: ISODate,
  programId: string | null = null,
): ScheduleEntry[] {
  const entries: ScheduleEntry[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    for (const activity of template[weekdayIndex(d)] ?? []) {
      if (activity.kind === "strength") continue;
      entries.push({
        id: newId(),
        programId,
        workoutId: null,
        sequence: null,
        date: d,
        originalDate: d,
        kind: activity.kind,
        title: activity.kind === "rest" ? "Rest day" : defaultTitle(activity.kind),
        optional: activity.optional,
        status: "scheduled",
        sessionId: null,
        notes: null,
      });
    }
  }
  return entries;
}

function defaultTitle(kind: ScheduleEntry["kind"]): string {
  return { strength: "Strength", run: "Run", pilates: "Pilates", mobility: "Mobility", rest: "Rest day" }[kind];
}

export function sortEntries(entries: ScheduleEntry[]): ScheduleEntry[] {
  const kindOrder = { strength: 0, run: 1, pilates: 2, mobility: 3, rest: 4 };
  return [...entries].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      kindOrder[a.kind] - kindOrder[b.kind] ||
      (a.sequence ?? 0) - (b.sequence ?? 0),
  );
}

function remainingProgramEntries(entries: ScheduleEntry[], programId: string): ScheduleEntry[] {
  return entries
    .filter((e) => e.programId === programId && e.sequence !== null && e.status === "scheduled")
    .sort((a, b) => a.sequence! - b.sequence!);
}

/**
 * Postpones a program workout by one slot: it takes the date of the next
 * scheduled workout, that one takes the following date, and so on. The last
 * workout moves to the next gym day after the current last date. Order is kept.
 * Returns only the entries whose date changed.
 */
export function postponeEntry(
  entries: ScheduleEntry[],
  entryId: string,
  gymDays: number[],
): ScheduleEntry[] {
  const target = entries.find((e) => e.id === entryId);
  if (!target) throw new ScheduleError("Workout not found");
  if (target.status !== "scheduled") throw new ScheduleError("Only scheduled workouts can be postponed");

  if (target.programId === null || target.sequence === null) {
    // Ad-hoc activity: just move it one day later.
    return [{ ...target, date: addDays(target.date, 1) }];
  }
  const chain = remainingProgramEntries(entries, target.programId).filter(
    (e) => e.sequence! >= target.sequence!,
  );
  const days = new Set(gymDays);
  if (days.size === 0) throw new ScheduleError("Choose at least one gym day");
  const lastDate = chain[chain.length - 1].date;
  const newLast = nextGymDay(addDays(lastDate, 1), days);
  return chain.map((e, i) => ({ ...e, date: i < chain.length - 1 ? chain[i + 1].date : newLast }));
}

/**
 * Re-lays every remaining scheduled workout of a program onto consecutive gym
 * days starting at `fromDate`, in original order. Used to catch up after missed
 * workouts or when resuming a paused program. Returns the changed entries.
 */
export function rebaseProgram(
  entries: ScheduleEntry[],
  programId: string,
  fromDate: ISODate,
  gymDays: number[],
): ScheduleEntry[] {
  const days = new Set(gymDays);
  if (days.size === 0) throw new ScheduleError("Choose at least one gym day");
  const chain = remainingProgramEntries(entries, programId);
  const busy = new Set(
    entries
      .filter((e) => e.programId === programId && e.sequence !== null && e.status !== "scheduled")
      .map((e) => e.date),
  );
  let day = fromDate;
  const changed: ScheduleEntry[] = [];
  for (const e of chain) {
    day = nextGymDay(day, days);
    while (busy.has(day)) day = nextGymDay(addDays(day, 1), days);
    if (e.date !== day) changed.push({ ...e, date: day });
    day = addDays(day, 1);
  }
  return changed;
}

export function displayStatus(entry: ScheduleEntry, today: ISODate = todayISO()): EntryDisplayStatus {
  if (entry.status !== "scheduled") return entry.status;
  if (entry.kind === "rest") return entry.date < today ? "completed" : entry.date === today ? "today" : "scheduled";
  if (entry.date < today) return entry.optional ? "skipped" : "missed";
  if (entry.date === today) return "today";
  return "scheduled";
}

/** Missed = scheduled program workouts dated before today. */
export function missedProgramEntries(entries: ScheduleEntry[], today: ISODate = todayISO()): ScheduleEntry[] {
  return entries.filter(
    (e) => e.status === "scheduled" && e.sequence !== null && e.kind === "strength" && e.date < today,
  );
}

export function nextUpcoming(
  entries: ScheduleEntry[],
  today: ISODate = todayISO(),
  opts: { after?: ISODate; kinds?: ScheduleEntry["kind"][] } = {},
): ScheduleEntry | null {
  const kinds = opts.kinds ?? ["strength", "run", "pilates", "mobility"];
  const after = opts.after ?? today;
  return (
    sortEntries(entries).find(
      (e) => e.status === "scheduled" && kinds.includes(e.kind) && e.date > after,
    ) ?? null
  );
}

export interface ProgramProgress {
  total: number;
  completed: number;
  skipped: number;
  percent: number;
  currentWeek: number | null;
  totalWeeks: number;
}

export function programProgress(
  program: Pick<Program, "id" | "workouts">,
  entries: ScheduleEntry[],
  today: ISODate = todayISO(),
): ProgramProgress {
  const mine = entries.filter((e) => e.programId === program.id && e.sequence !== null);
  const completed = mine.filter((e) => e.status === "completed").length;
  const skipped = mine.filter((e) => e.status === "skipped").length;
  const total = mine.length;
  const weekOf = new Map(program.workouts.map((w) => [w.id, w.weekNumber]));
  const weeks = [...new Set(program.workouts.map((w) => w.weekNumber))];

  // Current week = week of the first workout that is still to do; if all done, the last week.
  const sorted = [...mine].sort((a, b) => a.sequence! - b.sequence!);
  const upcoming = sorted.find((e) => e.status === "scheduled" && e.date >= today) ?? sorted.find((e) => e.status === "scheduled");
  const ref = upcoming ?? sorted[sorted.length - 1];
  const currentWeek = ref?.workoutId ? (weekOf.get(ref.workoutId) ?? null) : null;

  return {
    total,
    completed,
    skipped,
    percent: total === 0 ? 0 : Math.round((completed / total) * 100),
    currentWeek,
    totalWeeks: weeks.length,
  };
}

export function weeklyCompletion(entries: ScheduleEntry[], today: ISODate = todayISO()) {
  const start = startOfWeek(today);
  const inWeek = entries.filter(
    (e) => e.kind !== "rest" && !e.optional && diffDays(e.date, start) >= 0 && diffDays(e.date, start) < 7,
  );
  const completed = inWeek.filter((e) => e.status === "completed").length;
  return { completed, total: inWeek.length };
}
