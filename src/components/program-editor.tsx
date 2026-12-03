"use client";

import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  CopyPlus,
  FileQuestion,
  Flag,
  Plus,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { parseExerciseText, type UnrecognizedLine } from "@/lib/pdf/parse";
import {
  newId,
  programSchema,
  type ExercisePrescription,
  type Program,
  type ProgramWorkout,
} from "@/lib/types";
import { Alert, Badge, Button, Card, Field, IconButton, Input, Segmented, Textarea, cn, inputClass } from "./ui";

const ADDED_FLAG = "Added from an unclassified line — check the values";

export function emptyExercise(): ExercisePrescription {
  return { id: newId(), name: "", sets: null, reps: null, rpe: null, rir: null, rest: null, restSeconds: null, notes: null, flags: [] };
}

function summary(e: ExercisePrescription): string {
  const parts = [
    e.sets !== null || e.reps ? `${e.sets ?? "?"} × ${e.reps ?? "?"}` : null,
    e.rpe ? `RPE ${e.rpe}` : null,
    e.rir ? `${e.rir} RIR` : null,
    e.rest ? `Rest ${e.rest}` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "No prescription";
}

const intOrNull = (v: string) => (v.trim() === "" ? null : Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : null);
const textOrNull = (v: string) => (v.trim() === "" ? null : v);

export function ProgramEditor({
  initial,
  initialUnrecognized = [],
  saveLabel,
  onSave,
  onCancel,
}: {
  initial: Program;
  initialUnrecognized?: UnrecognizedLine[];
  saveLabel: string;
  onSave: (p: Program) => Promise<void>;
  onCancel?: () => void;
}) {
  const [program, setProgram] = useState<Program>(initial);
  const [unrecognized, setUnrecognized] = useState<UnrecognizedLine[]>(initialUnrecognized);
  const weekNumbers = useMemo(
    () => [...new Set([...program.workouts.map((w) => w.weekNumber), ...program.weeks.map((w) => w.weekNumber)])].sort((a, b) => a - b),
    [program.workouts, program.weeks],
  );
  const [week, setWeek] = useState<number>(weekNumbers[0] ?? 1);
  const [openExercise, setOpenExercise] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [repeatTo, setRepeatTo] = useState<string>(String(program.durationWeeks ?? ""));

  const flagCount =
    unrecognized.length +
    program.workouts.reduce((n, w) => n + (w.flags.length ? 1 : 0) + w.exercises.filter((e) => e.flags.length).length, 0);

  /* Mutators ------------------------------------------------------------ */

  const patch = (p: Partial<Program>) => setProgram((x) => ({ ...x, ...p }));
  const setWorkouts = (fn: (w: ProgramWorkout[]) => ProgramWorkout[]) => setProgram((x) => ({ ...x, workouts: fn(x.workouts) }));
  const updateWorkout = (id: string, p: Partial<ProgramWorkout>) => setWorkouts((ws) => ws.map((w) => (w.id === id ? { ...w, ...p } : w)));
  const updateExercise = (wid: string, eid: string, p: Partial<ExercisePrescription>) =>
    setWorkouts((ws) =>
      ws.map((w) => (w.id === wid ? { ...w, exercises: w.exercises.map((e) => (e.id === eid ? { ...e, ...p } : e)) } : w)),
    );
  const moveExercise = (wid: string, index: number, dir: -1 | 1) =>
    setWorkouts((ws) =>
      ws.map((w) => {
        if (w.id !== wid) return w;
        const ex = [...w.exercises];
        const j = index + dir;
        if (j < 0 || j >= ex.length) return w;
        [ex[index], ex[j]] = [ex[j], ex[index]];
        return { ...w, exercises: ex };
      }),
    );

  const ensureWeek = (n: number, weeks = program.weeks) =>
    weeks.some((w) => w.weekNumber === n) ? weeks : [...weeks, { weekNumber: n, isDeload: false, notes: null }].sort((a, b) => a.weekNumber - b.weekNumber);

  function addWorkout() {
    const count = program.workouts.filter((w) => w.weekNumber === week).length;
    const w: ProgramWorkout = { id: newId(), weekNumber: week, order: count + 1, name: `Day ${count + 1}`, notes: null, exercises: [], flags: [] };
    setProgram((x) => ({ ...x, workouts: [...x.workouts, w], weeks: ensureWeek(week, x.weeks) }));
  }

  function addWeek() {
    const n = (weekNumbers[weekNumbers.length - 1] ?? 0) + 1;
    setProgram((x) => ({ ...x, weeks: ensureWeek(n, x.weeks) }));
    setWeek(n);
  }

  function removeWeek(n: number) {
    if (!confirm(`Remove week ${n} and its workouts?`)) return;
    setProgram((x) => ({
      ...x,
      workouts: x.workouts.filter((w) => w.weekNumber !== n),
      weeks: x.weeks.filter((w) => w.weekNumber !== n),
    }));
    setWeek(weekNumbers.find((w) => w !== n) ?? 1);
  }

  /** User-initiated: fills weeks up to `target` by repeating the existing weeks in order. */
  function repeatWeeks() {
    const target = Number(repeatTo);
    const existing = weekNumbers.filter((n) => program.workouts.some((w) => w.weekNumber === n));
    const last = existing[existing.length - 1] ?? 0;
    if (!Number.isInteger(target) || target <= last || target > 52 || existing.length === 0) {
      setErrors([`Enter a total number of weeks greater than ${last} (max 52).`]);
      return;
    }
    const copies: ProgramWorkout[] = [];
    const newWeeks = [...program.weeks];
    for (let n = last + 1; n <= target; n++) {
      const source = existing[(n - last - 1) % existing.length];
      for (const w of program.workouts.filter((x) => x.weekNumber === source)) {
        copies.push({
          ...w,
          id: newId(),
          weekNumber: n,
          notes: [`Repeated from week ${source}`, w.notes].filter(Boolean).join("\n"),
          exercises: w.exercises.map((e) => ({ ...e, id: newId() })),
        });
      }
      if (!newWeeks.some((w) => w.weekNumber === n)) newWeeks.push({ weekNumber: n, isDeload: false, notes: null });
    }
    setErrors([]);
    setProgram((x) => ({ ...x, workouts: [...x.workouts, ...copies], weeks: newWeeks.sort((a, b) => a.weekNumber - b.weekNumber), durationWeeks: target }));
  }

  function resolveLine(line: UnrecognizedLine, as: "exercise" | "note") {
    const target =
      program.workouts.find((w) => w.id === line.workoutId) ??
      program.workouts.find((w) => w.weekNumber === week) ??
      program.workouts[0];
    if (as === "exercise") {
      if (!target) {
        setErrors(["Add a workout first, then add this line to it."]);
        return;
      }
      const parsed = parseExerciseText(line.text);
      const ex: ExercisePrescription = {
        ...emptyExercise(),
        name: parsed?.name ?? line.text.slice(0, 120),
        sets: parsed?.sets ?? null,
        reps: parsed?.reps ?? null,
        rpe: parsed?.rpe ?? null,
        rir: parsed?.rir ?? null,
        rest: parsed?.rest ?? null,
        restSeconds: parsed?.restSeconds ?? null,
        notes: parsed?.notes ?? null,
        flags: [ADDED_FLAG],
        sourceLine: line.text,
      };
      updateWorkout(target.id, { exercises: [...target.exercises, ex] });
      setWeek(target.weekNumber);
      setOpenExercise(ex.id);
    } else if (target) {
      updateWorkout(target.id, { notes: [target.notes, line.text].filter(Boolean).join("\n") });
    } else {
      patch({ notes: [program.notes, line.text].filter(Boolean).join("\n") });
    }
    setUnrecognized((u) => u.filter((x) => x.id !== line.id));
  }

  async function save() {
    // Normalise ordering and weeks before validating.
    const ordered = [...program.workouts].sort((a, b) => a.weekNumber - b.weekNumber || a.order - b.order);
    const counters = new Map<number, number>();
    const workouts = ordered.map((w) => {
      const n = (counters.get(w.weekNumber) ?? 0) + 1;
      counters.set(w.weekNumber, n);
      return { ...w, order: n };
    });
    const used = new Set(workouts.map((w) => w.weekNumber));
    const weeks = program.weeks.filter((w) => used.has(w.weekNumber));
    for (const n of used) if (!weeks.some((w) => w.weekNumber === n)) weeks.push({ weekNumber: n, isDeload: false, notes: null });
    weeks.sort((a, b) => a.weekNumber - b.weekNumber);
    const candidate: Program = { ...program, workouts, weeks };

    const result = programSchema.safeParse(candidate);
    if (!result.success) {
      setErrors(
        result.error.issues.slice(0, 8).map((i) => {
          const [k, wi, k2, ei] = i.path;
          if (k === "workouts" && typeof wi === "number") {
            const w = candidate.workouts[wi];
            const where = `Week ${w.weekNumber} · ${w.name || `workout ${w.order}`}`;
            if (k2 === "exercises" && typeof ei === "number") return `${where}, exercise ${ei + 1}: ${i.message}`;
            return `${where}: ${i.message}`;
          }
          return i.message;
        }),
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (unrecognized.length && !confirm(`${unrecognized.length} unclassified line(s) will be discarded. Continue?`)) return;
    setErrors([]);
    setSaving(true);
    try {
      await onSave(result.data);
    } finally {
      setSaving(false);
    }
  }

  /* Render --------------------------------------------------------------- */

  const weekWorkouts = program.workouts.filter((w) => w.weekNumber === week).sort((a, b) => a.order - b.order);
  const weekMeta = program.weeks.find((w) => w.weekNumber === week);

  return (
    <div className="space-y-4 pb-28">
      {errors.length > 0 && (
        <Alert tone="danger">
          <p className="font-semibold">Fix these before saving:</p>
          <ul className="mt-1 list-disc pl-4">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Alert>
      )}

      {program.extractionWarnings.length > 0 && (
        <Alert>
          <p className="font-semibold">Check these before importing</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {program.extractionWarnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Alert>
      )}

      <Card className="space-y-4">
        <Field label="Program name">
          {(id) => <Input id={id} value={program.name} placeholder="Not found in PDF — enter a name" onChange={(e) => patch({ name: e.target.value })} />}
        </Field>
        <Segmented
          label="Program type"
          value={program.kind}
          onChange={(kind) => patch({ kind })}
          options={[
            { value: "strength", label: "Strength" },
            { value: "running", label: "Running" },
            { value: "hybrid", label: "Hybrid" },
          ]}
        />
        <Field label="Duration (weeks)" hint="As stated in the PDF. Leave blank if it doesn't say.">
          {(id) => (
            <Input id={id} inputMode="numeric" value={program.durationWeeks ?? ""} onChange={(e) => patch({ durationWeeks: intOrNull(e.target.value) })} />
          )}
        </Field>
        <Field label="Progression instructions">
          {(id) => (
            <Textarea id={id} rows={3} value={program.progressionNotes ?? ""} placeholder="None found" onChange={(e) => patch({ progressionNotes: textOrNull(e.target.value) })} />
          )}
        </Field>
        <Field label="Program notes">
          {(id) => <Textarea id={id} rows={2} value={program.notes ?? ""} placeholder="None" onChange={(e) => patch({ notes: textOrNull(e.target.value) })} />}
        </Field>
      </Card>

      {unrecognized.length > 0 && (
        <Card className="space-y-3 border-warn/40">
          <div className="flex items-center gap-2">
            <FileQuestion className="size-5 text-warn" />
            <h3 className="font-semibold">Lines we couldn&apos;t classify ({unrecognized.length})</h3>
          </div>
          <p className="text-sm text-muted">Nothing was guessed. Decide what each line is, or dismiss it.</p>
          <ul className="space-y-2">
            {unrecognized.map((u) => (
              <li key={u.id} className="rounded-2xl bg-surface-2 p-3">
                <p className="text-sm">{u.text}</p>
                <p className="mt-0.5 text-xs text-muted">
                  Page {u.page}
                  {u.workoutId && ` · in ${program.workouts.find((w) => w.id === u.workoutId)?.name ?? "a workout"}`}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" icon={Plus} onClick={() => resolveLine(u, "exercise")}>
                    Exercise
                  </Button>
                  <Button size="sm" variant="secondary" icon={StickyNote} onClick={() => resolveLine(u, "note")}>
                    Note
                  </Button>
                  <Button size="sm" variant="ghost" icon={X} onClick={() => setUnrecognized((l) => l.filter((x) => x.id !== u.id))}>
                    Dismiss
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Week tabs */}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="tablist" aria-label="Weeks">
        {weekNumbers.map((n) => {
          const meta = program.weeks.find((w) => w.weekNumber === n);
          const flagged = program.workouts.some((w) => w.weekNumber === n && (w.flags.length || w.exercises.some((e) => e.flags.length)));
          return (
            <button
              key={n}
              role="tab"
              aria-selected={week === n}
              onClick={() => setWeek(n)}
              className={cn(
                "relative h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition",
                week === n ? "bg-text text-bg" : "bg-surface-2 text-muted",
              )}
            >
              Week {n}
              {meta?.isDeload && <span className="ml-1 text-xs opacity-70">· Deload</span>}
              {flagged && <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-warn" aria-label="needs review" />}
            </button>
          );
        })}
        <button onClick={addWeek} className="h-10 shrink-0 rounded-full border border-dashed border-border px-4 text-sm font-semibold text-muted">
          + Week
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="size-5 accent-[var(--accent)]"
            checked={weekMeta?.isDeload ?? false}
            onChange={(e) =>
              setProgram((x) => ({
                ...x,
                weeks: ensureWeek(week, x.weeks).map((w) => (w.weekNumber === week ? { ...w, isDeload: e.target.checked } : w)),
              }))
            }
          />
          Deload week
        </label>
        <Button size="sm" variant="ghost" icon={Trash2} className="ml-auto text-danger" onClick={() => removeWeek(week)}>
          Remove week
        </Button>
      </div>
      {weekMeta?.notes && <p className="whitespace-pre-line rounded-2xl bg-surface-2 px-3 py-2 text-sm text-muted">{weekMeta.notes}</p>}

      {weekWorkouts.map((w) => (
        <Card key={w.id} className="space-y-3">
          <div className="flex items-start gap-2">
            <input
              aria-label="Workout name"
              className={cn(inputClass, "h-11 flex-1 font-semibold")}
              value={w.name}
              onChange={(e) => updateWorkout(w.id, { name: e.target.value })}
            />
            <IconButton
              icon={Trash2}
              label="Delete workout"
              className="text-danger"
              onClick={() => confirm(`Delete “${w.name}”?`) && setWorkouts((ws) => ws.filter((x) => x.id !== w.id))}
            />
          </div>
          {w.flags.length > 0 && <Flags flags={w.flags} onClear={() => updateWorkout(w.id, { flags: [] })} />}
          <Textarea
            aria-label="Workout notes"
            rows={w.notes ? 2 : 1}
            className="min-h-11 text-sm"
            placeholder="Workout notes"
            value={w.notes ?? ""}
            onChange={(e) => updateWorkout(w.id, { notes: textOrNull(e.target.value) })}
          />

          <ul className="space-y-2">
            {w.exercises.map((e, i) => {
              const open = openExercise === e.id;
              return (
                <li key={e.id} className={cn("rounded-2xl border", e.flags.length ? "border-warn/50 bg-warn-bg/40" : "border-border")}>
                  <button
                    className="flex w-full items-center gap-3 px-3 py-3 text-left"
                    aria-expanded={open}
                    onClick={() => setOpenExercise(open ? null : e.id)}
                  >
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-bold">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate font-semibold", !e.name && "text-danger")}>{e.name || "Name required"}</span>
                      <span className="block truncate text-sm text-muted">{summary(e)}</span>
                    </span>
                    {e.flags.length > 0 && <Flag className="size-4 shrink-0 text-warn" aria-label="needs review" />}
                    <ChevronDown className={cn("size-4 shrink-0 text-muted transition", open && "rotate-180")} />
                  </button>
                  {open && (
                    <div className="space-y-3 border-t border-border px-3 pb-3 pt-3">
                      {e.flags.length > 0 && <Flags flags={e.flags} onClear={() => updateExercise(w.id, e.id, { flags: [] })} />}
                      {e.sourceLine && <p className="text-xs text-muted">From PDF: “{e.sourceLine}”</p>}
                      <Field label="Exercise">
                        {(id) => <Input id={id} value={e.name} onChange={(ev) => updateExercise(w.id, e.id, { name: ev.target.value })} />}
                      </Field>
                      <div className="grid grid-cols-2 gap-3">
                        <Field label="Sets">
                          {(id) => (
                            <Input id={id} inputMode="numeric" value={e.sets ?? ""} onChange={(ev) => updateExercise(w.id, e.id, { sets: intOrNull(ev.target.value) })} />
                          )}
                        </Field>
                        <Field label="Reps">
                          {(id) => <Input id={id} value={e.reps ?? ""} placeholder="e.g. 8-10" onChange={(ev) => updateExercise(w.id, e.id, { reps: textOrNull(ev.target.value) })} />}
                        </Field>
                        <Field label="RPE">
                          {(id) => <Input id={id} value={e.rpe ?? ""} onChange={(ev) => updateExercise(w.id, e.id, { rpe: textOrNull(ev.target.value) })} />}
                        </Field>
                        <Field label="RIR">
                          {(id) => <Input id={id} value={e.rir ?? ""} onChange={(ev) => updateExercise(w.id, e.id, { rir: textOrNull(ev.target.value) })} />}
                        </Field>
                        <Field label="Rest (as written)">
                          {(id) => <Input id={id} value={e.rest ?? ""} onChange={(ev) => updateExercise(w.id, e.id, { rest: textOrNull(ev.target.value) })} />}
                        </Field>
                        <Field label="Rest timer (sec)">
                          {(id) => (
                            <Input
                              id={id}
                              inputMode="numeric"
                              value={e.restSeconds ?? ""}
                              onChange={(ev) => updateExercise(w.id, e.id, { restSeconds: intOrNull(ev.target.value) })}
                            />
                          )}
                        </Field>
                      </div>
                      <Field label="Notes">
                        {(id) => <Textarea id={id} rows={2} value={e.notes ?? ""} onChange={(ev) => updateExercise(w.id, e.id, { notes: textOrNull(ev.target.value) })} />}
                      </Field>
                      <div className="flex items-center gap-1">
                        <IconButton icon={ArrowUp} label="Move up" disabled={i === 0} onClick={() => moveExercise(w.id, i, -1)} />
                        <IconButton icon={ArrowDown} label="Move down" disabled={i === w.exercises.length - 1} onClick={() => moveExercise(w.id, i, 1)} />
                        <Button
                          size="sm"
                          variant="danger"
                          icon={Trash2}
                          className="ml-auto"
                          onClick={() => updateWorkout(w.id, { exercises: w.exercises.filter((x) => x.id !== e.id) })}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <Button
            size="sm"
            variant="secondary"
            icon={Plus}
            onClick={() => {
              const ex = emptyExercise();
              updateWorkout(w.id, { exercises: [...w.exercises, ex] });
              setOpenExercise(ex.id);
            }}
          >
            Add exercise
          </Button>
        </Card>
      ))}

      <Button variant="secondary" block icon={Plus} onClick={addWorkout}>
        Add workout to week {week}
      </Button>

      <Card className="space-y-3">
        <div className="flex items-center gap-2">
          <CopyPlus className="size-5 text-muted" />
          <h3 className="font-semibold">Repeat weeks</h3>
        </div>
        <p className="text-sm text-muted">
          Only if your PDF says to repeat the listed weeks. Copies are labelled so you can tell them apart.
        </p>
        <div className="flex gap-2">
          <Input aria-label="Total weeks" inputMode="numeric" placeholder="Total weeks" value={repeatTo} onChange={(e) => setRepeatTo(e.target.value)} />
          <Button variant="secondary" onClick={repeatWeeks}>
            Repeat
          </Button>
        </div>
      </Card>

      <div className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1 text-sm">
            {flagCount > 0 ? (
              <span className="font-semibold text-warn">{flagCount} item(s) to review</span>
            ) : (
              <span className="font-semibold text-success">Nothing flagged</span>
            )}
          </div>
          {onCancel && (
            <Button variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button onClick={save} loading={saving} icon={Check}>
            {saveLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Flags({ flags, onClear }: { flags: string[]; onClear: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {flags.map((f) => (
        <Badge key={f} tone="warn">
          <Flag className="size-3" />
          {f}
        </Badge>
      ))}
      <button onClick={onClear} className="text-xs font-semibold text-accent-text underline">
        Looks right
      </button>
    </div>
  );
}
