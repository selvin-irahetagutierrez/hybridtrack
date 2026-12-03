import type { ExercisePrescription, ProgramWeek, ProgramWorkout } from "../types";
import { newId } from "../types";
import type { TextLine } from "./lines";

/*
 * Rule-based extraction of a workout program from PDF text lines.
 *
 * Principle: never invent. Every value comes from the document. Anything the
 * rules can't place with confidence is either flagged on the item it belongs
 * to or returned in `unrecognized` so the user decides on the review screen.
 */

export interface UnrecognizedLine {
  id: string;
  text: string;
  page: number;
  /** The workout the line appeared in, if any. */
  workoutId: string | null;
}

export interface ParsedProgram {
  name: string | null;
  durationWeeks: number | null;
  weeks: ProgramWeek[];
  workouts: ProgramWorkout[];
  progressionNotes: string[];
  generalNotes: string[];
  unrecognized: UnrecognizedLine[];
  warnings: string[];
}

export const FLAG = {
  setsMissing: "Sets not found",
  repsMissing: "Reps not found",
  restUnit: "Rest time has no unit — enter seconds manually",
  tableNoHeader: "Read from table columns without headings — check sets/reps",
  tableMisaligned: "Table columns did not line up — check every value",
  workoutNameMissing: "Workout name not found in the PDF",
  noExercises: "No exercises found for this workout",
  restInNotes: "Rest instructions found in the workout notes — check each exercise",
} as const;

/* ------------------------------------------------------------------ */
/* Patterns                                                            */
/* ------------------------------------------------------------------ */

const DASH = String.raw`[-–—]`;
const RANGE = (n: string) => String.raw`\d{1,${n}}(?:\s*${DASH}\s*\d{1,${n}})?`;
const REP_UNIT = String.raw`(?:\s*(?:reps?|s|secs?|seconds|m|mins?|minutes))?`;

const SETS_X_REPS = new RegExp(
  String.raw`(?<![\w.])(\d{1,2})\s*(?:sets?\s*)?[x×X*]\s*(${RANGE("3")}${REP_UNIT}|amrap|max|failure)(?![\w])`,
  "i",
);
const SETS_OF_REPS = new RegExp(
  String.raw`(?<![\w.])(\d{1,2})\s*sets?\s*(?:of|x|×|:)?\s*(${RANGE("3")}|amrap|max)\s*(?:reps?)?(?![\w])`,
  "i",
);
const SETS_ONLY = /(?<![\w.])(\d{1,2})\s*sets?\b/i;
const REPS_ONLY = new RegExp(String.raw`(?<![\w.])(${RANGE("3")})\s*reps?\b`, "i");
const RPE_RE = new RegExp(String.raw`\bRPE\s*[:@]?\s*(\d{1,2}(?:\.\d)?(?:\s*${DASH}\s*\d{1,2}(?:\.\d)?)?)`, "i");
const AT_RPE_RE = new RegExp(String.raw`@\s*(\d{1,2}(?:\.\d)?(?:\s*${DASH}\s*\d{1,2}(?:\.\d)?)?)(?!\s*(?:%|kg|lbs?|\d))`);
const RIR_AFTER_RE = new RegExp(String.raw`\bRIR\s*[:@]?\s*(\d(?:\s*${DASH}\s*\d)?)(?![\d.])`, "i");
const RIR_BEFORE_RE = new RegExp(String.raw`(?<![\w.])(\d(?:\s*${DASH}\s*\d)?)\s*RIR\b`, "i");
const REST_RE = new RegExp(
  String.raw`\brest(?:\s*(?:time|period|interval))?\s*[:\-–]?\s*(\d{1,3}(?:\.\d+)?(?:\s*${DASH}\s*\d{1,3}(?:\.\d+)?)?)\s*(secs?|seconds|s|mins?|minutes|m|'|")?`,
  "i",
);
const REST_CELL_RE = new RegExp(
  String.raw`^(\d{1,3}(?:\.\d+)?(?:\s*${DASH}\s*\d{1,3}(?:\.\d+)?)?)\s*(secs?|seconds|s|mins?|minutes|m|'|")?$`,
  "i",
);

const DAY_NAMES = String.raw`(?:mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)`;
const WEEK_RE = new RegExp(
  String.raw`^(?:week|wk)s?\.?\s*(\d{1,2})(?:\s*(?:${DASH}|to|&|and)\s*(\d{1,2}))?\b\s*[:\-–—|)(.]*\s*(.*)$`,
  "i",
);
const WORKOUT_RE = new RegExp(
  String.raw`^(?:(?:training\s*)?day\s*\d{1,2}\b|${DAY_NAMES}\b|workout\s*[a-z0-9]{1,3}\b|session\s*\d{1,2}\b)`,
  "i",
);
const SPLIT_RE =
  /^(?:upper|lower|push|pull|legs?|full[ -]?body|chest|back|arms|shoulders|glutes|posterior chain|conditioning)(?:\s+(?:body|day|focus|[a-d]|[1-4]|&\s*\w+)){0,3}\s*:?\s*$/i;
const REST_DAY_RE = /^(?:rest|off|recovery|rest\s*day|active\s*recovery)\.?$/i;
const NOTE_RE = /^(?:notes?|cues?|tips?|coach(?:ing)?(?:\s*notes?)?|comments?)\s*[:\-–]\s*(.*)$/i;
const PROGRESSION_RE =
  /\b(?:progress(?:ion)?|increase|overload|double progression|add\s+\d+(?:\.\d+)?\s*(?:kg|lbs?|pounds|%|reps?))\b/i;
const DELOAD_RE = /\bdeload\b/i;
const DURATION_RE = /\b(\d{1,2})\s*[- ]?\s*weeks?\b/i;
const BULLET_RE = /^(?:[•*◦▪●○■□–—-]|\d{1,2}[.)]|[A-Ha-h]\d{1,2}[.):]?)\s+/;

/* ------------------------------------------------------------------ */
/* Exercise line parsing                                               */
/* ------------------------------------------------------------------ */

export interface ExerciseFields {
  name: string | null;
  sets: number | null;
  reps: string | null;
  rpe: string | null;
  rir: string | null;
  rest: string | null;
  restSeconds: number | null;
  notes: string | null;
  flags: string[];
}

function normRange(s: string): string {
  return s.replace(/\s*[-–—]\s*/g, "-").replace(/\s+/g, " ").trim();
}

function normReps(s: string): string {
  const v = normRange(s);
  if (/^(amrap|max|failure)$/i.test(v)) return v.toUpperCase() === "AMRAP" ? "AMRAP" : v.toLowerCase();
  return v.replace(/\s*reps?$/i, "");
}

/** Lower bound of a rest value in seconds, or null if the unit is unknown. */
export function restToSeconds(value: string, unit: string | undefined): number | null {
  const first = Number(value.split(/[-–—]/)[0].trim());
  if (!Number.isFinite(first) || !unit) return null;
  const u = unit.toLowerCase();
  if (u === "'" || u.startsWith("m")) return Math.round(first * 60);
  return Math.round(first);
}

function validRpe(v: string): boolean {
  return v.split("-").every((p) => Number(p) >= 1 && Number(p) <= 10);
}

function cleanName(s: string): string {
  return s
    .replace(BULLET_RE, "")
    .replace(/[\s:|,;–—-]+$/g, "")
    .replace(/^[\s:|,;–—-]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function hasLetters(s: string, min = 2): boolean {
  return (s.match(/[a-z]/gi) ?? []).length >= min;
}

/** Finds RPE, RIR and rest values in a piece of text. */
export function findIntensity(text: string) {
  const hits: { index: number; length: number }[] = [];
  const flags: string[] = [];
  let rpe: string | null = null;
  const rpeM = RPE_RE.exec(text) ?? AT_RPE_RE.exec(text);
  if (rpeM && validRpe(normRange(rpeM[1]))) {
    hits.push({ index: rpeM.index, length: rpeM[0].length });
    rpe = normRange(rpeM[1]);
  }
  // "RIR 2" is preferred over "2 RIR": in "3 x 8 RIR 1" the 8 is the rep count, not the RIR.
  let rir: string | null = null;
  const rirM = RIR_AFTER_RE.exec(text) ?? RIR_BEFORE_RE.exec(text);
  if (rirM) {
    hits.push({ index: rirM.index, length: rirM[0].length });
    rir = normRange(rirM[1]);
  }
  let rest: string | null = null;
  let restSeconds: number | null = null;
  const restM = REST_RE.exec(text);
  if (restM) {
    hits.push({ index: restM.index, length: restM[0].length });
    rest = normRange(`${restM[1]}${restM[2] ? " " + restM[2] : ""}`);
    restSeconds = restToSeconds(restM[1], restM[2]);
    if (restSeconds === null) flags.push(FLAG.restUnit);
  }
  return { rpe, rir, rest, restSeconds, flags, hits };
}

/**
 * Parses free text such as "Back Squat 4 x 6-8 @ RPE 8, rest 2-3 min".
 * Returns null when the text holds no set/rep prescription at all.
 */
export function parseExerciseText(text: string): ExerciseFields | null {
  type Hit = { index: number; length: number };
  const hits: Hit[] = [];
  const take = (m: RegExpExecArray | null) => {
    if (m) hits.push({ index: m.index, length: m[0].length });
    return m;
  };

  let sets: number | null = null;
  let reps: string | null = null;
  const sxr = take(SETS_X_REPS.exec(text)) ?? take(SETS_OF_REPS.exec(text));
  if (sxr) {
    sets = Number(sxr[1]);
    reps = normReps(sxr[2]);
  } else {
    const s = SETS_ONLY.exec(text);
    const r = REPS_ONLY.exec(text);
    if (!s && !r) return null;
    if (s) {
      take(s);
      sets = Number(s[1]);
    }
    if (r) {
      take(r);
      reps = normReps(r[1]);
    }
  }
  if (sets !== null && (sets < 1 || sets > 20)) return null;

  const { rpe, rir, rest, restSeconds, flags, hits: intensityHits } = findIntensity(text);
  hits.push(...intensityHits);

  hits.sort((a, b) => a.index - b.index);
  const name = cleanName(text.slice(0, hits[0].index));

  // Whatever is left after removing the name and the matched values becomes notes.
  let remainder = "";
  let cursor = hits[0].index;
  for (const h of hits) {
    if (h.index > cursor) remainder += " " + text.slice(cursor, h.index);
    cursor = Math.max(cursor, h.index + h.length);
  }
  remainder += " " + text.slice(cursor);
  const notes = cleanName(remainder.replace(/\b(?:sets?|reps?)\b/gi, "").replace(/[,;|]+/g, " "));

  if (sets === null) flags.push(FLAG.setsMissing);
  if (reps === null) flags.push(FLAG.repsMissing);

  return {
    name: hasLetters(name) && name.length <= 80 ? name : null,
    sets,
    reps,
    rpe,
    rir,
    rest,
    restSeconds,
    notes: hasLetters(notes, 3) ? notes : null,
    flags,
  };
}

/* ------------------------------------------------------------------ */
/* Table support                                                       */
/* ------------------------------------------------------------------ */

type Column = "name" | "sets" | "reps" | "setsReps" | "rpe" | "rir" | "rest" | "notes" | "load" | "tempo" | "other";

function detectHeader(cells: string[]): Column[] | null {
  if (cells.length < 2) return null;
  const cols = cells.map((c): Column => {
    const s = c.toLowerCase().trim();
    if (/^(exercise|exercises|movement|lift|name)s?$/.test(s)) return "name";
    if (/^sets?\s*(x|×)\s*reps?$/.test(s)) return "setsReps";
    if (/^sets?$/.test(s)) return "sets";
    if (/^(reps?|repetitions)$/.test(s)) return "reps";
    if (/^(rpe|intensity|effort)$/.test(s)) return "rpe";
    if (/^rir$/.test(s)) return "rir";
    if (/^rest(\s*\(.*\))?$/.test(s)) return "rest";
    if (/^(notes?|comments?|cues?|coaching notes?)$/.test(s)) return "notes";
    if (/^(load|weight|%\s*1rm|%|percentage)$/.test(s)) return "load";
    if (/^tempo$/.test(s)) return "tempo";
    return "other";
  });
  const hasName = cols.includes("name");
  const hasVolume = cols.includes("sets") || cols.includes("reps") || cols.includes("setsReps");
  return hasName && hasVolume ? cols : null;
}

function parseTableRow(cells: string[], cols: Column[]): ExerciseFields | null {
  if (cells.length !== cols.length) {
    const fallback = parseExerciseText(cells.join("  "));
    if (fallback) fallback.flags.push(FLAG.tableMisaligned);
    return fallback;
  }
  const f: ExerciseFields = {
    name: null, sets: null, reps: null, rpe: null, rir: null, rest: null, restSeconds: null, notes: null, flags: [],
  };
  const extraNotes: string[] = [];
  cols.forEach((col, i) => {
    const v = cells[i].trim();
    if (!v || /^[-–—]$/.test(v)) return;
    switch (col) {
      case "name":
        f.name = cleanName(v);
        break;
      case "sets":
        if (/^\d{1,2}$/.test(v)) f.sets = Number(v);
        else extraNotes.push(`Sets: ${v}`);
        break;
      case "reps":
        f.reps = normReps(v);
        break;
      case "setsReps": {
        const m = SETS_X_REPS.exec(v) ?? SETS_OF_REPS.exec(v);
        if (m) {
          f.sets = Number(m[1]);
          f.reps = normReps(m[2]);
        } else extraNotes.push(`Sets × reps: ${v}`);
        break;
      }
      case "rpe": {
        const r = normRange(v.replace(/^rpe\s*/i, "").replace(/^@\s*/, ""));
        if (/^\d{1,2}(\.\d)?(-\d{1,2}(\.\d)?)?$/.test(r) && validRpe(r)) f.rpe = r;
        else extraNotes.push(`Intensity: ${v}`);
        break;
      }
      case "rir":
        f.rir = normRange(v.replace(/^rir\s*/i, ""));
        break;
      case "rest": {
        const m = REST_CELL_RE.exec(v);
        f.rest = v;
        f.restSeconds = m ? restToSeconds(m[1], m[2]) : null;
        if (f.restSeconds === null) f.flags.push(FLAG.restUnit);
        break;
      }
      case "notes":
        extraNotes.push(v);
        break;
      case "load":
        extraNotes.push(`Load: ${v}`);
        break;
      case "tempo":
        extraNotes.push(`Tempo: ${v}`);
        break;
      default:
        extraNotes.push(v);
    }
  });
  if (!f.name || !hasLetters(f.name)) return null;
  if (f.sets === null) f.flags.push(FLAG.setsMissing);
  if (f.reps === null) f.flags.push(FLAG.repsMissing);
  f.notes = extraNotes.length ? extraNotes.join(" · ") : null;
  return f;
}

/** Headerless table rows like ["Bench Press", "3", "8-10", ...]. */
function parseHeaderlessRow(cells: string[]): ExerciseFields | null {
  if (cells.length < 3) return null;
  const [name, setsCell, repsCell, ...rest] = cells;
  if (!hasLetters(name) || /\d\s*[x×]\s*\d/.test(name)) return null;
  if (!/^\d{1,2}$/.test(setsCell) || !new RegExp(String.raw`^(${RANGE("3")}|amrap|max)$`, "i").test(repsCell)) return null;
  const sets = Number(setsCell);
  if (sets < 1 || sets > 20) return null;
  const tailText = rest.join("  ");
  const tail = findIntensity(tailText);
  // Remaining cells the intensity patterns did not consume are kept as notes.
  const leftover = rest.filter((c) => {
    const t = findIntensity(c);
    return !t.rpe && !t.rir && !t.rest;
  });
  return {
    name: cleanName(name),
    sets,
    reps: normReps(repsCell),
    rpe: tail.rpe,
    rir: tail.rir,
    rest: tail.rest,
    restSeconds: tail.restSeconds,
    notes: leftover.length ? leftover.join(" · ") : null,
    flags: [FLAG.tableNoHeader, ...tail.flags],
  };
}

/* ------------------------------------------------------------------ */
/* Document parsing                                                    */
/* ------------------------------------------------------------------ */

interface DraftWorkout {
  id: string;
  weekNumbers: number[];
  name: string;
  nameFound: boolean;
  notes: string[];
  exercises: ExercisePrescription[];
  flags: string[];
}

function toPrescription(f: ExerciseFields & { name: string }, sourceLine: string): ExercisePrescription {
  return {
    id: newId(),
    name: f.name,
    sets: f.sets,
    reps: f.reps,
    rpe: f.rpe,
    rir: f.rir,
    rest: f.rest,
    restSeconds: f.restSeconds,
    notes: f.notes,
    flags: [...new Set(f.flags)],
    sourceLine,
  };
}

function looksLikeName(text: string): boolean {
  const t = cleanName(text);
  return hasLetters(t, 3) && t.length <= 60 && !/[.!?]$/.test(t) && t.split(" ").length <= 7;
}

export function parseProgram(lines: TextLine[]): ParsedProgram {
  const warnings: string[] = [];
  const progressionNotes: string[] = [];
  const generalNotes: string[] = [];
  const unrecognized: UnrecognizedLine[] = [];
  const workouts: DraftWorkout[] = [];
  const deloadWeeks = new Set<number>();
  const weekNotes = new Map<number, string[]>();

  let currentWeeks: number[] = [1];
  let sawWeekHeader = false;
  let workout: DraftWorkout | null = null;
  let columns: Column[] | null = null;
  let pendingName: TextLine | null = null;
  let firstStructureIndex = lines.length;
  let durationFromText: number | null = null;

  const flushPending = () => {
    if (pendingName) {
      unrecognized.push({ id: newId(), text: pendingName.text, page: pendingName.page, workoutId: workout?.id ?? null });
      pendingName = null;
    }
  };

  const startWorkout = (name: string, nameFound: boolean) => {
    flushPending();
    workout = {
      id: newId(),
      weekNumbers: [...currentWeeks],
      name,
      nameFound,
      notes: [],
      exercises: [],
      flags: nameFound ? [] : [FLAG.workoutNameMissing],
    };
    workouts.push(workout);
    columns = null;
  };

  const addExercise = (f: ExerciseFields, source: string) => {
    if (!workout) startWorkout(`Workout ${workouts.length + 1}`, false);
    workout!.exercises.push(toPrescription(f as ExerciseFields & { name: string }, source));
  };

  const handleWorkoutHeader = (text: string, index: number): boolean => {
    const t = cleanName(text);
    if (!WORKOUT_RE.test(t) && !SPLIT_RE.test(t)) return false;
    if (parseExerciseText(t)) return false;
    firstStructureIndex = Math.min(firstStructureIndex, index);
    const afterDay = t.replace(WORKOUT_RE, "").replace(/^[\s:\-–—|]+/, "");
    if (REST_DAY_RE.test(afterDay)) {
      flushPending();
      workout = null;
      columns = null;
      for (const w of currentWeeks) weekNotes.set(w, [...(weekNotes.get(w) ?? []), t]);
      return true;
    }
    startWorkout(t, true);
    return true;
  };

  lines.forEach((line, index) => {
    const text = line.text.trim();
    if (!text) return;
    const stripped = cleanName(text);

    // Week headers, optionally followed by a workout name on the same line.
    const wm = WEEK_RE.exec(stripped);
    if (wm && !parseExerciseText(stripped.replace(WEEK_RE, "$3"))) {
      flushPending();
      firstStructureIndex = Math.min(firstStructureIndex, index);
      sawWeekHeader = true;
      const from = Number(wm[1]);
      const to = wm[2] ? Number(wm[2]) : from;
      currentWeeks = [];
      for (let w = Math.min(from, to); w <= Math.max(from, to) && currentWeeks.length < 52; w++) currentWeeks.push(w);
      workout = null;
      columns = null;
      const restOfLine = wm[3].trim();
      if (DELOAD_RE.test(restOfLine) || DELOAD_RE.test(stripped)) currentWeeks.forEach((w) => deloadWeeks.add(w));
      if (restOfLine && !handleWorkoutHeader(restOfLine, index) && !/^deload( week)?$/i.test(restOfLine)) {
        for (const w of currentWeeks) weekNotes.set(w, [...(weekNotes.get(w) ?? []), restOfLine]);
      }
      return;
    }

    if (handleWorkoutHeader(text, index)) return;

    const header = detectHeader(line.cells);
    if (header) {
      flushPending();
      columns = header;
      return;
    }

    // Exercise rows
    let fields: ExerciseFields | null = null;
    if (columns && line.cells.length >= 2) fields = parseTableRow(line.cells, columns);
    if (!fields) fields = parseExerciseText(text);
    if (!fields && line.cells.length >= 3) fields = parseHeaderlessRow(line.cells);

    if (fields) {
      firstStructureIndex = Math.min(firstStructureIndex, index);
      if (fields.name) {
        flushPending();
        addExercise(fields, text);
      } else if (pendingName) {
        const name = cleanName(pendingName.text);
        const source = `${pendingName.text} / ${text}`;
        pendingName = null;
        addExercise({ ...fields, name }, source);
      } else {
        unrecognized.push({ id: newId(), text, page: line.page, workoutId: workout?.id ?? null });
      }
      return;
    }

    // Notes, progression, deload and rest instructions.
    const beforeStructure = index < firstStructureIndex && workouts.length === 0;
    const deloadRef = /week\s*(\d{1,2})[^.]*\bdeload\b|\bdeload\b[^.]*week\s*(\d{1,2})/i.exec(text);
    if (deloadRef) deloadWeeks.add(Number(deloadRef[1] ?? deloadRef[2]));
    else if (DELOAD_RE.test(text) && sawWeekHeader && !beforeStructure) currentWeeks.forEach((w) => deloadWeeks.add(w));

    if (beforeStructure) {
      const d = DURATION_RE.exec(text);
      if (d && durationFromText === null) durationFromText = Number(d[1]);
    }

    if (PROGRESSION_RE.test(text)) {
      flushPending();
      progressionNotes.push(text);
      return;
    }
    const note = NOTE_RE.exec(stripped);
    if (note && workout) {
      flushPending();
      const w = workout as DraftWorkout;
      const last = w.exercises[w.exercises.length - 1];
      if (last) last.notes = [last.notes, note[1]].filter(Boolean).join(" · ");
      else w.notes.push(note[1]);
      return;
    }
    if (workout && /^rest\b/i.test(stripped) && REST_RE.test(stripped)) {
      flushPending();
      const w = workout as DraftWorkout;
      w.notes.push(stripped);
      if (!w.flags.includes(FLAG.restInNotes)) w.flags.push(FLAG.restInNotes);
      return;
    }
    if (beforeStructure) {
      generalNotes.push(text);
      return;
    }
    if (DELOAD_RE.test(text)) {
      flushPending();
      for (const w of currentWeeks) weekNotes.set(w, [...(weekNotes.get(w) ?? []), text]);
      return;
    }
    if (workout && looksLikeName(text)) {
      flushPending();
      pendingName = line;
      return;
    }
    flushPending();
    unrecognized.push({ id: newId(), text, page: line.page, workoutId: workout ? (workout as DraftWorkout).id : null });
  });
  flushPending();

  /* ---- Title ---- */
  const preLines = lines.slice(0, firstStructureIndex).filter((l) => hasLetters(l.text, 3) && l.text.length <= 90);
  let name: string | null = null;
  if (preLines.length) {
    const maxFont = Math.max(...preLines.map((l) => l.fontSize));
    const titleLine = maxFont > 0 ? preLines.find((l) => l.fontSize === maxFont)! : preLines[0];
    name = titleLine.text.trim();
    const i = generalNotes.indexOf(titleLine.text);
    if (i >= 0) generalNotes.splice(i, 1);
    if (durationFromText === null) {
      const d = DURATION_RE.exec(name);
      if (d) durationFromText = Number(d[1]);
    }
  } else {
    warnings.push("Program name not found — please enter one.");
  }

  /* ---- Expand week ranges and build final workouts ---- */
  const finalWorkouts: ProgramWorkout[] = [];
  for (const w of workouts) {
    if (w.exercises.length === 0 && !w.flags.includes(FLAG.noExercises)) w.flags.push(FLAG.noExercises);
    for (const weekNumber of w.weekNumbers) {
      const copy = w.weekNumbers.length > 1;
      finalWorkouts.push({
        id: copy ? newId() : w.id,
        weekNumber,
        order: 0,
        name: w.name,
        notes:
          [copy ? `Listed in the PDF for weeks ${w.weekNumbers[0]}–${w.weekNumbers[w.weekNumbers.length - 1]}` : null, ...w.notes]
            .filter(Boolean)
            .join("\n") || null,
        exercises: copy ? w.exercises.map((e) => ({ ...e, id: newId() })) : w.exercises,
        flags: [...w.flags],
      });
    }
  }
  finalWorkouts.sort((a, b) => a.weekNumber - b.weekNumber);
  const orderCounter = new Map<number, number>();
  for (const w of finalWorkouts) {
    const n = (orderCounter.get(w.weekNumber) ?? 0) + 1;
    orderCounter.set(w.weekNumber, n);
    w.order = n;
  }
  // Re-point unrecognized lines that referenced a range-copied workout to its first copy.
  const firstCopy = new Map<string, string>();
  workouts.forEach((w) => {
    const first = finalWorkouts.find((f) => f.name === w.name && f.weekNumber === w.weekNumbers[0]);
    if (first) firstCopy.set(w.id, first.id);
  });
  for (const u of unrecognized) if (u.workoutId) u.workoutId = firstCopy.get(u.workoutId) ?? u.workoutId;

  /* ---- Weeks, duration and warnings ---- */
  const weekNumbers = [...new Set(finalWorkouts.map((w) => w.weekNumber))].sort((a, b) => a - b);
  const weeks: ProgramWeek[] = weekNumbers.map((n) => ({
    weekNumber: n,
    isDeload: deloadWeeks.has(n),
    notes: weekNotes.get(n)?.join("\n") ?? null,
  }));

  if (finalWorkouts.length === 0) {
    warnings.push(
      "No workouts could be detected. The PDF may be scanned or use an unusual layout — try the scan (OCR) option or add workouts manually.",
    );
  }
  if (!sawWeekHeader && finalWorkouts.length > 0) {
    warnings.push(
      "No week headings were found, so all workouts are in Week 1. If the PDF says to repeat them, use “Repeat weeks” on the review screen.",
    );
  }
  for (let i = 1; i < weekNumbers.length; i++) {
    for (let missing = weekNumbers[i - 1] + 1; missing < weekNumbers[i]; missing++) {
      warnings.push(`Week ${missing} was not found in the PDF.`);
    }
  }
  const maxWeek = weekNumbers.length ? weekNumbers[weekNumbers.length - 1] : null;
  let durationWeeks: number | null = durationFromText ?? (sawWeekHeader ? maxWeek : null);
  if (durationFromText !== null && maxWeek !== null && sawWeekHeader && maxWeek !== durationFromText) {
    warnings.push(`The PDF mentions ${durationFromText} weeks, but workouts were found for ${weekNumbers.length} week(s).`);
  }
  if (durationWeeks !== null && (durationWeeks < 1 || durationWeeks > 104)) durationWeeks = null;
  if (unrecognized.length) {
    warnings.push(`${unrecognized.length} line(s) could not be classified — review them before importing.`);
  }

  return {
    name,
    durationWeeks,
    weeks,
    workouts: finalWorkouts,
    progressionNotes,
    generalNotes,
    unrecognized,
    warnings,
  };
}

/** Counts flags so the review screen can show "N items need attention". */
export function countFlags(p: Pick<ParsedProgram, "workouts" | "unrecognized">): number {
  return (
    p.unrecognized.length +
    p.workouts.reduce((n, w) => n + w.flags.length + w.exercises.filter((e) => e.flags.length > 0).length, 0)
  );
}
