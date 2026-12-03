"use client";

import {
  Check,
  ChevronLeft,
  CloudOff,
  History,
  MessageSquarePlus,
  MoreHorizontal,
  Plus,
  Timer,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/components/app-provider";
import { formatClock, RestTimer } from "@/components/rest-timer";
import { Badge, Button, ButtonLink, Card, EmptyState, IconButton, Input, ProgressBar, Sheet, Textarea, cn } from "@/components/ui";
import {
  findActiveSessionForEntry,
  loadActiveSession,
  loadRestTimer,
  newestSession,
  saveActiveSession,
  saveRestTimer,
  type RestTimerState,
} from "@/lib/active-session";
import { formatDate } from "@/lib/dates";
import { createSession, sessionProgress, sessionReducer, targetRepsNumber, type SessionAction } from "@/lib/session";
import { previousPerformance, type PreviousPerformance } from "@/lib/stats";
import type { ScheduleEntry, SessionExercise, SetLog, WeightUnit, WorkoutSession } from "@/lib/types";
import { convertWeight, parseDecimal, round } from "@/lib/units";

type SyncState = "saved" | "saving" | "offline";

/** Called from event handlers only. */
function makeTimer(sessionId: string, seconds: number, label: string): RestTimerState {
  return { sessionId, endsAt: Date.now() + seconds * 1000, duration: seconds, label };
}

export function LiveWorkout({ entryId }: { entryId: string }) {
  const app = useApp();
  const router = useRouter();
  const entry = app.schedule.find((e) => e.id === entryId);

  if (!entry) {
    return (
      <div className="px-4 pt-16">
        <EmptyState icon={Timer} title="Workout not found" body="It may have been moved or deleted." action={<ButtonLink href="/calendar">Open calendar</ButtonLink>} />
      </div>
    );
  }
  if (entry.status === "completed" && entry.sessionId) {
    return <RedirectTo href={`/workout/summary/${entry.sessionId}`} />;
  }
  if (entry.kind !== "strength") {
    return (
      <div className="px-4 pt-16">
        <EmptyState icon={Timer} title={`${entry.title} isn't a strength workout`} body="Log runs and other activities from the calendar." action={<ButtonLink href="/calendar">Open calendar</ButtonLink>} />
      </div>
    );
  }
  return <Tracker key={entry.id} entry={entry} onExit={() => router.push("/")} />;
}

function RedirectTo({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => router.replace(href), [router, href]);
  return null;
}

function initialSession(entry: ScheduleEntry, app: ReturnType<typeof useApp>): { session: WorkoutSession; isNew: boolean } {
  const remote = entry.sessionId ? (app.sessions.find((s) => s.id === entry.sessionId && s.status === "active") ?? null) : null;
  const local = remote ? loadActiveSession(remote.id) : findActiveSessionForEntry(entry.id);
  const existing = newestSession(remote, local);
  if (existing) return { session: existing, isNew: false };
  const program = app.programs.find((p) => p.id === entry.programId);
  const workout = program?.workouts.find((w) => w.id === entry.workoutId) ?? null;
  return { session: createSession({ workout, entry, unit: app.prefs.weightUnit, title: entry.title }), isNew: true };
}

function Tracker({ entry, onExit }: { entry: ScheduleEntry; onExit: () => void }) {
  const app = useApp();
  const router = useRouter();
  const [init] = useState(() => initialSession(entry, app));
  const [session, setSession] = useState<WorkoutSession>(init.session);
  const [sync, setSync] = useState<SyncState>("saved");
  const [timer, setTimer] = useState<RestTimerState | null>(() => {
    const t = loadRestTimer();
    return t?.sessionId === init.session.id ? t : null;
  });
  const [now, setNow] = useState(() => Date.now());
  const [menu, setMenu] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [newExercise, setNewExercise] = useState("");

  const pending = useRef<WorkoutSession | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const appRef = useRef(app);
  useEffect(() => {
    appRef.current = app;
  });

  const program = app.programs.find((p) => p.id === entry.programId);
  const workout = program?.workouts.find((w) => w.id === entry.workoutId);
  const unit = session.unit;

  /* Persistence ---------------------------------------------------------- */

  const flush = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const s = pending.current;
    if (!s) return;
    pending.current = null;
    setSync("saving");
    try {
      await appRef.current.saveSession(s);
      setSync("saved");
    } catch {
      pending.current = pending.current ?? s; // retry with the next change or on exit
      setSync("offline");
    }
  }, []);

  // First open: store the new session and link it to the calendar entry (once).
  const linked = useRef(false);
  const entryRef = useRef(entry);
  useEffect(() => {
    if (!init.isNew || linked.current) return;
    linked.current = true;
    saveActiveSession(init.session);
    void appRef.current
      .saveSession(init.session)
      .then(() => appRef.current.upsertEntries([{ ...entryRef.current, sessionId: init.session.id }]))
      .catch(() => setSync("offline"));
  }, [init]);

  const dispatch = useCallback(
    (action: SessionAction) => {
      setSession((prev) => sessionReducer(prev, action));
    },
    [],
  );

  // Every change: save on the device immediately, sync to the database shortly after.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    saveActiveSession(session);
    pending.current = session;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void flush(), 1200);
  }, [session, flush]);

  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && void flush();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
      void flush();
    };
  }, [flush]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), timer ? 250 : 1000);
    return () => clearInterval(id);
  }, [timer]);

  const updateTimer = (t: RestTimerState | null) => {
    setTimer(t);
    saveRestTimer(t);
  };

  /* Derived -------------------------------------------------------------- */

  const progress = sessionProgress(session);
  // Recompute previous performance only when the exercise list or history changes, not on every keystroke.
  const exerciseNames = session.exercises.map((e) => `${e.id}:${e.name}`).join("|");
  const previous = useMemo(() => {
    const m = new Map<string, PreviousPerformance | null>();
    for (const pair of exerciseNames.split("|").filter(Boolean)) {
      const [id, ...name] = pair.split(":");
      m.set(id, previousPerformance(app.sessions, name.join(":"), session.id));
    }
    return m;
  }, [app.sessions, session.id, exerciseNames]);

  const elapsed = Math.max(0, (now - new Date(session.startedAt).getTime()) / 1000);

  function completeSet(ex: SessionExercise, set: SetLog, index: number) {
    const prev = previous.get(ex.id);
    const prevSet = prev?.sets[index] ?? prev?.sets[prev.sets.length - 1];
    const fillWeight = prevSet?.weight != null ? round(convertWeight(prevSet.weight, prev!.unit, unit), 1) : null;
    const fillReps = targetRepsNumber(set.targetReps) ?? prevSet?.reps ?? null;
    const wasDone = set.completed;
    dispatch({ type: "toggleSet", exerciseId: ex.id, setId: set.id, fill: { weight: fillWeight, reps: fillReps } });
    if (!wasDone) {
      const seconds = ex.prescription?.restSeconds ?? app.prefs.defaultRestSeconds;
      if (seconds > 0) updateTimer(makeTimer(session.id, seconds, ex.name));
    }
  }

  async function finish() {
    if (progress.done === 0 && !confirm("No sets are marked complete. Finish anyway?")) return;
    if (progress.done > 0 && progress.done < progress.total && !confirm(`${progress.total - progress.done} set(s) not completed. Finish workout?`)) return;
    setFinishing(true);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    pending.current = null;
    const done = await app.run(() => app.completeSession(session), "Couldn't finish the workout");
    setFinishing(false);
    if (done) {
      updateTimer(null);
      router.replace(`/workout/summary/${done.id}`);
    }
  }

  async function discard() {
    if (!confirm("Discard this workout? Logged sets will be deleted.")) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    pending.current = null;
    updateTimer(null);
    await app.run(() => app.discardSession(session));
    onExit();
  }

  return (
    <div className={cn("min-h-dvh", timer ? "pb-40" : "pb-28")}>
      {/* Sticky header */}
      <header className="safe-top sticky top-0 z-30 border-b border-border bg-bg/90 backdrop-blur-xl">
        <div className="flex items-center gap-1 px-2 py-2">
          <IconButton
            icon={ChevronLeft}
            label="Leave (progress is saved)"
            onClick={async () => {
              await flush();
              app.notify("Workout saved — resume any time");
              onExit();
            }}
          />
          <div className="min-w-0 flex-1 text-center">
            <p className="truncate font-semibold">{session.title}</p>
            <p className="flex items-center justify-center gap-1.5 text-xs text-muted tabular">
              {formatClock(elapsed)}
              {workout && ` · Week ${workout.weekNumber}`}
              {program?.weeks.find((w) => w.weekNumber === workout?.weekNumber)?.isDeload && " · Deload"}
              {sync === "offline" && (
                <span className="inline-flex items-center gap-1 text-warn">
                  · <CloudOff className="size-3" /> saved on device
                </span>
              )}
            </p>
          </div>
          <IconButton icon={MoreHorizontal} label="More options" onClick={() => setMenu(true)} />
        </div>
        <div className="flex items-center gap-3 px-4 pb-3">
          <ProgressBar value={progress.percent} label="Workout progress" />
          <span className="shrink-0 text-xs font-semibold text-muted tabular">
            {progress.done}/{progress.total} sets
          </span>
        </div>
      </header>

      <div className="space-y-4 px-4 pt-4">
        {workout?.notes && <p className="whitespace-pre-line rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">{workout.notes}</p>}

        {session.exercises.length === 0 && (
          <EmptyState icon={Plus} title="No exercises in this workout" body="Add the exercises you're doing below." />
        )}

        {session.exercises.map((ex) => (
          <ExerciseCard
            key={ex.id}
            exercise={ex}
            unit={unit}
            previous={previous.get(ex.id) ?? null}
            dispatch={dispatch}
            onToggle={(set, i) => completeSet(ex, set, i)}
          />
        ))}

        <Card className="flex gap-2">
          <Input aria-label="New exercise name" placeholder="Add an exercise" value={newExercise} onChange={(e) => setNewExercise(e.target.value)} />
          <Button
            variant="secondary"
            icon={Plus}
            disabled={!newExercise.trim()}
            onClick={() => {
              dispatch({ type: "addExercise", name: newExercise });
              setNewExercise("");
            }}
          >
            Add
          </Button>
        </Card>

        <Textarea
          aria-label="Workout notes"
          placeholder="How did it feel? (workout notes)"
          rows={2}
          value={session.notes ?? ""}
          onChange={(e) => dispatch({ type: "sessionNotes", notes: e.target.value })}
        />
      </div>

      {timer ? (
        <RestTimer timer={timer} now={now} onChange={updateTimer} />
      ) : (
        <div className="safe-bottom fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-bg via-bg to-transparent pt-6">
          <div className="mx-auto max-w-lg px-4 pb-3">
            <Button block size="lg" icon={Check} loading={finishing} onClick={finish}>
              Finish workout
            </Button>
          </div>
        </div>
      )}

      <Sheet open={menu} onClose={() => setMenu(false)} title="Workout">
        <div className="space-y-2">
          <Button
            block
            variant="secondary"
            icon={Timer}
            onClick={() => {
              updateTimer(makeTimer(session.id, app.prefs.defaultRestSeconds, "Manual"));
              setMenu(false);
            }}
          >
            Start rest timer ({formatClock(app.prefs.defaultRestSeconds)})
          </Button>
          <Button block variant="secondary" icon={Check} loading={finishing} onClick={() => { setMenu(false); void finish(); }}>
            Finish workout
          </Button>
          <Button block variant="danger" icon={Trash2} onClick={discard}>
            Discard workout
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

function prescriptionText(ex: SessionExercise): string | null {
  const p = ex.prescription;
  if (!p) return null;
  return [
    p.sets !== null || p.reps ? `${p.sets ?? "?"} × ${p.reps ?? "?"}` : null,
    p.rpe ? `RPE ${p.rpe}` : null,
    p.rir ? `${p.rir} RIR` : null,
    p.rest ? `Rest ${p.rest}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function ExerciseCard({
  exercise: ex,
  unit,
  previous,
  dispatch,
  onToggle,
}: {
  exercise: SessionExercise;
  unit: WeightUnit;
  previous: PreviousPerformance | null;
  dispatch: (a: SessionAction) => void;
  onToggle: (set: SetLog, index: number) => void;
}) {
  const [showNotes, setShowNotes] = useState(Boolean(ex.notes));
  const effortKind: "rpe" | "rir" = ex.prescription?.rir && !ex.prescription?.rpe ? "rir" : "rpe";
  const done = ex.sets.filter((s) => s.completed).length;
  const prevText = previous
    ? previous.sets
        .map((s) => `${s.weight != null ? round(convertWeight(s.weight, previous.unit, unit), 1) : "–"}×${s.reps ?? "–"}`)
        .join(", ")
    : null;

  return (
    <Card className="p-0">
      <div className="flex items-start gap-3 px-4 pt-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold leading-snug">{ex.name}</h2>
          {prescriptionText(ex) && <p className="text-sm font-medium text-accent-text">{prescriptionText(ex)}</p>}
          {ex.prescription?.notes && <p className="mt-1 text-sm text-muted">{ex.prescription.notes}</p>}
          {prevText && (
            <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted">
              <History className="size-3.5 shrink-0" />
              <span className="truncate">
                {formatDate(previous!.date, { month: "short", day: "numeric" })}: {prevText} {unit}
              </span>
            </p>
          )}
        </div>
        <Badge tone={done === ex.sets.length && done > 0 ? "accent" : "neutral"}>
          {done}/{ex.sets.length}
        </Badge>
      </div>

      <div className="mt-3 px-2">
        <div className="grid grid-cols-[2rem_1fr_1fr_3.5rem_3rem] items-center gap-1.5 px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
          <span>Set</span>
          <span>{unit}</span>
          <span>Reps</span>
          <span>{effortKind.toUpperCase()}</span>
          <span className="sr-only">Done</span>
        </div>
        {ex.sets.map((set, i) => (
          <SetRow
            key={set.id}
            set={set}
            effortKind={effortKind}
            placeholderWeight={
              previous?.sets[i]?.weight != null ? String(round(convertWeight(previous.sets[i].weight!, previous.unit, unit), 1)) : ""
            }
            onPatch={(patch) => dispatch({ type: "updateSet", exerciseId: ex.id, setId: set.id, patch })}
            onToggle={() => onToggle(set, i)}
            onRemove={ex.sets.length > 1 ? () => dispatch({ type: "removeSet", exerciseId: ex.id, setId: set.id }) : undefined}
          />
        ))}
      </div>

      <div className="flex items-center gap-1 px-2 pb-2 pt-1">
        <Button size="sm" variant="ghost" icon={Plus} onClick={() => dispatch({ type: "addSet", exerciseId: ex.id })}>
          Add set
        </Button>
        <Button size="sm" variant="ghost" icon={MessageSquarePlus} onClick={() => setShowNotes((v) => !v)}>
          Notes
        </Button>
      </div>
      {showNotes && (
        <div className="px-4 pb-4">
          <Textarea
            aria-label={`Notes for ${ex.name}`}
            rows={2}
            placeholder="Notes for this exercise"
            value={ex.notes ?? ""}
            onChange={(e) => dispatch({ type: "exerciseNotes", exerciseId: ex.id, notes: e.target.value })}
          />
        </div>
      )}
    </Card>
  );
}

const cellInput =
  "h-12 w-full min-w-0 rounded-xl border border-transparent bg-surface-2 px-2 text-center font-semibold tabular outline-none focus:border-accent focus:ring-2 focus:ring-accent/30 placeholder:font-normal placeholder:text-muted/60";

function SetRow({
  set,
  effortKind,
  placeholderWeight,
  onPatch,
  onToggle,
  onRemove,
}: {
  set: SetLog;
  effortKind: "rpe" | "rir";
  placeholderWeight: string;
  onPatch: (p: Partial<SetLog>) => void;
  onToggle: () => void;
  onRemove?: () => void;
}) {
  // Local text state lets people type "82." without the field fighting them.
  const [weight, setWeight] = useState(set.weight?.toString() ?? "");
  const [reps, setReps] = useState(set.reps?.toString() ?? "");
  const effortValue = effortKind === "rpe" ? set.rpe : set.rir;
  const [effort, setEffort] = useState(effortValue?.toString() ?? "");
  const [noteOpen, setNoteOpen] = useState(Boolean(set.notes));

  // Reflect values filled in when the set was completed.
  const [seen, setSeen] = useState({ w: set.weight, r: set.reps });
  if (seen.w !== set.weight || seen.r !== set.reps) {
    setSeen({ w: set.weight, r: set.reps });
    if (parseDecimal(weight) !== set.weight) setWeight(set.weight?.toString() ?? "");
    if ((reps === "" ? null : Number(reps)) !== set.reps) setReps(set.reps?.toString() ?? "");
  }

  const repsPlaceholder = set.targetReps ?? "";
  return (
    <div className={cn("rounded-2xl px-2 py-1 transition", set.completed && "bg-accent/15")}>
      <div className="grid grid-cols-[2rem_1fr_1fr_3.5rem_3rem] items-center gap-1.5">
        <button
          className="h-12 text-center text-sm font-bold text-muted"
          aria-label={`Set ${set.setNumber} options`}
          onClick={() => setNoteOpen((v) => !v)}
        >
          {set.setNumber}
        </button>
        <input
          aria-label={`Set ${set.setNumber} weight`}
          inputMode="decimal"
          className={cellInput}
          placeholder={placeholderWeight || "–"}
          value={weight}
          onChange={(e) => {
            const v = e.target.value;
            setWeight(v);
            const n = parseDecimal(v);
            if (v.trim() === "" || n !== null) onPatch({ weight: n });
          }}
        />
        <input
          aria-label={`Set ${set.setNumber} reps`}
          inputMode="numeric"
          className={cellInput}
          placeholder={repsPlaceholder || "–"}
          value={reps}
          onChange={(e) => {
            const v = e.target.value.replace(/[^\d]/g, "").slice(0, 3);
            setReps(v);
            onPatch({ reps: v === "" ? null : Number(v) });
          }}
        />
        <input
          aria-label={`Set ${set.setNumber} ${effortKind.toUpperCase()}`}
          inputMode="decimal"
          className={cellInput}
          placeholder="–"
          value={effort}
          onChange={(e) => {
            const v = e.target.value;
            setEffort(v);
            const n = parseDecimal(v);
            const max = effortKind === "rpe" ? 10 : 20;
            if (v.trim() === "" || (n !== null && n <= max)) onPatch(effortKind === "rpe" ? { rpe: n } : { rir: n });
          }}
        />
        <button
          aria-label={set.completed ? `Undo set ${set.setNumber}` : `Complete set ${set.setNumber}`}
          aria-pressed={set.completed}
          onClick={onToggle}
          className={cn(
            "flex size-12 items-center justify-center rounded-xl transition active:scale-90",
            set.completed ? "bg-accent text-accent-ink" : "bg-surface-2 text-muted",
          )}
        >
          <Check className="size-6" strokeWidth={3} />
        </button>
      </div>
      {noteOpen && (
        <div className="flex items-center gap-2 pb-1 pl-9 pt-1">
          <input
            aria-label={`Set ${set.setNumber} note`}
            className="h-10 min-w-0 flex-1 rounded-xl bg-surface-2 px-3 text-sm outline-none focus:ring-2 focus:ring-accent/30"
            placeholder="Set note"
            defaultValue={set.notes ?? ""}
            onChange={(e) => onPatch({ notes: e.target.value || null })}
          />
          {onRemove && <IconButton icon={Trash2} label={`Remove set ${set.setNumber}`} className="text-danger" onClick={onRemove} />}
        </div>
      )}
    </div>
  );
}
