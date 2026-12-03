"use client";

import { CalendarClock, CalendarX2, Check, ChevronRight, Play, Redo2, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { formatDate, isISODate, relativeDayLabel, todayISO } from "@/lib/dates";
import { displayStatus, postponeEntry } from "@/lib/schedule";
import { ACTIVITY_LABELS, ACTIVITY_KINDS, newId, type ActivityKind, type CardioLog, type ScheduleEntry } from "@/lib/types";
import { parseDecimal } from "@/lib/units";
import { useApp } from "./app-provider";
import { Button, ButtonLink, Card, Field, Input, KindIcon, Segmented, Sheet, StatusBadge, Textarea, cn } from "./ui";

export function useEntryDetails(entry: ScheduleEntry) {
  const app = useApp();
  const program = entry.programId ? app.programs.find((p) => p.id === entry.programId) : undefined;
  const workout = program?.workouts.find((w) => w.id === entry.workoutId);
  const week = workout ? program?.weeks.find((w) => w.weekNumber === workout.weekNumber) : undefined;
  const session = entry.sessionId ? app.sessions.find((s) => s.id === entry.sessionId) : undefined;
  return { program, workout, week, session };
}

export function entrySubtitle(entry: ScheduleEntry, d: ReturnType<typeof useEntryDetails>): string {
  if (d.workout) {
    return [`Week ${d.workout.weekNumber}`, d.week?.isDeload ? "Deload" : null, `${d.workout.exercises.length} exercise${d.workout.exercises.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ");
  }
  if (entry.optional) return "Optional";
  return ACTIVITY_LABELS[entry.kind];
}

/** Compact row used in calendar lists. */
export function EntryRow({ entry, onOpen }: { entry: ScheduleEntry; onOpen: (e: ScheduleEntry) => void }) {
  const d = useEntryDetails(entry);
  const status = displayStatus(entry);
  return (
    <button
      onClick={() => onOpen(entry)}
      className={cn(
        "flex w-full items-center gap-3 rounded-2xl bg-surface px-3 py-2.5 text-left transition active:scale-[0.99]",
        (status === "skipped" || (entry.kind === "rest" && status !== "today")) && "opacity-60",
      )}
    >
      <KindIcon kind={entry.kind} size="sm" />
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate font-semibold", status === "skipped" && "line-through")}>{entry.title}</span>
        <span className="block truncate text-xs text-muted">{entrySubtitle(entry, d)}</span>
      </span>
      {entry.kind !== "rest" && <StatusBadge status={status} />}
    </button>
  );
}

export function NextWorkoutCard({ entry }: { entry: ScheduleEntry }) {
  const d = useEntryDetails(entry);
  return (
    <Link href={entry.kind === "strength" && entry.date <= todayISO() ? `/workout/${entry.id}` : "/calendar"} className="block active:scale-[0.99]">
      <Card className="flex items-center gap-3">
        <KindIcon kind={entry.kind} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">{relativeDayLabel(entry.date)}</p>
          <p className="truncate font-semibold">{entry.title}</p>
          <p className="truncate text-sm text-muted">{entrySubtitle(entry, d)}</p>
        </div>
        <ChevronRight className="size-5 text-muted" />
      </Card>
    </Link>
  );
}

/* Actions sheet ------------------------------------------------------------ */

export function EntrySheet({ entry, onClose }: { entry: ScheduleEntry | null; onClose: () => void }) {
  return (
    <Sheet open={!!entry} onClose={onClose} title={entry?.title ?? ""}>
      {entry && <EntryActions key={entry.id} entry={entry} onClose={onClose} />}
    </Sheet>
  );
}

function EntryActions({ entry, onClose }: { entry: ScheduleEntry; onClose: () => void }) {
  const app = useApp();
  const d = useEntryDetails(entry);
  const status = displayStatus(entry);
  const [mode, setMode] = useState<"menu" | "move" | "log">("menu");
  const [date, setDate] = useState(entry.date);
  const [busy, setBusy] = useState<string | null>(null);
  const linkedLog = app.cardio.find((c) => c.scheduleEntryId === entry.id);

  async function act(label: string, fn: () => Promise<unknown>, message?: string) {
    setBusy(label);
    const ok = await app.run(async () => {
      await fn();
      return true;
    });
    setBusy(null);
    if (ok) {
      if (message) app.notify(message);
      onClose();
    }
  }

  const header = (
    <div className="mb-4 flex items-center gap-3">
      <KindIcon kind={entry.kind} size="lg" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{formatDate(entry.date, { weekday: "long", month: "long", day: "numeric" })}</p>
        <p className="text-sm text-muted">{entrySubtitle(entry, d)}</p>
        {entry.originalDate && entry.originalDate !== entry.date && (
          <p className="text-xs text-muted">Originally {formatDate(entry.originalDate, { weekday: "short", month: "short", day: "numeric" })}</p>
        )}
      </div>
      {entry.kind !== "rest" && <StatusBadge status={status} />}
    </div>
  );

  if (mode === "move") {
    return (
      <div className="space-y-4">
        {header}
        <Field label="New date" hint="Only this activity moves. Other workouts keep their dates.">
          {(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}
        </Field>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => setMode("menu")}>Back</Button>
          <Button
            className="flex-1"
            loading={busy === "move"}
            disabled={!isISODate(date) || date === entry.date}
            onClick={() => act("move", () => app.upsertEntries([{ ...entry, date, originalDate: entry.originalDate ?? entry.date }]), "Moved")}
          >
            Move
          </Button>
        </div>
      </div>
    );
  }

  if (mode === "log") return <LogActivityForm entry={entry} onDone={onClose} onBack={() => setMode("menu")} />;

  const isStrength = entry.kind === "strength";
  const canPostpone = isStrength && entry.status === "scheduled" && entry.sequence !== null && d.program;

  return (
    <div className="space-y-2">
      {header}
      {d.workout && entry.status === "scheduled" && (
        <ul className="mb-3 space-y-1 rounded-2xl bg-surface-2 p-3 text-sm">
          {d.workout.exercises.map((e) => (
            <li key={e.id} className="flex justify-between gap-2">
              <span className="truncate">{e.name}</span>
              <span className="shrink-0 text-muted tabular">{e.sets ?? "?"} × {e.reps ?? "?"}</span>
            </li>
          ))}
        </ul>
      )}

      {isStrength && entry.status === "scheduled" && (
        <ButtonLink href={`/workout/${entry.id}`} block size="lg" icon={Play}>
          {d.session?.status === "active" ? "Resume workout" : "Start workout"}
        </ButtonLink>
      )}
      {isStrength && entry.status === "completed" && entry.sessionId && (
        <ButtonLink href={`/workout/summary/${entry.sessionId}`} block variant="secondary">View summary</ButtonLink>
      )}
      {!isStrength && entry.kind !== "rest" && entry.status === "scheduled" && (
        <Button block size="lg" icon={Check} onClick={() => setMode("log")}>Log {ACTIVITY_LABELS[entry.kind].toLowerCase()}</Button>
      )}
      {!isStrength && entry.status === "completed" && (
        <>
          {linkedLog && (
            <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm">
              {linkedLog.distance != null && `${linkedLog.distance} ${linkedLog.distanceUnit} · `}
              {linkedLog.durationMinutes != null && `${linkedLog.durationMinutes} min`}
              {linkedLog.notes && <span className="block text-muted">{linkedLog.notes}</span>}
            </p>
          )}
          <Button
            block
            variant="secondary"
            icon={Undo2}
            loading={busy === "undo"}
            onClick={() =>
              act("undo", async () => {
                if (linkedLog) await app.deleteCardio(linkedLog.id);
                await app.upsertEntries([{ ...entry, status: "scheduled" }]);
              })
            }
          >
            Mark as not done
          </Button>
        </>
      )}

      {entry.status === "scheduled" && (
        <div className="grid grid-cols-2 gap-2 pt-1">
          <Button variant="secondary" icon={CalendarClock} onClick={() => setMode("move")}>Move date</Button>
          {canPostpone ? (
            <Button
              variant="secondary"
              icon={Redo2}
              loading={busy === "postpone"}
              onClick={() =>
                act("postpone", () => app.upsertEntries(postponeEntry(app.schedule, entry.id, d.program!.gymDays)), "Postponed — later workouts shifted in order")
              }
            >
              Postpone
            </Button>
          ) : entry.kind !== "rest" ? (
            <Button variant="secondary" icon={CalendarX2} loading={busy === "skip"} onClick={() => act("skip", () => app.upsertEntries([{ ...entry, status: "skipped" }]), "Skipped")}>
              Skip
            </Button>
          ) : null}
          {canPostpone && (
            <Button variant="secondary" icon={CalendarX2} loading={busy === "skip"} onClick={() => act("skip", () => app.upsertEntries([{ ...entry, status: "skipped" }]), "Skipped — your sequence continues with the next workout")}>
              Skip
            </Button>
          )}
        </div>
      )}
      {entry.status === "skipped" && (
        <Button block variant="secondary" icon={Undo2} loading={busy === "unskip"} onClick={() => act("unskip", () => app.upsertEntries([{ ...entry, status: "scheduled" }]))}>
          Restore
        </Button>
      )}
      {entry.sequence === null && (
        <Button block variant="danger" icon={Trash2} loading={busy === "delete"} onClick={() => act("delete", () => app.deleteEntries([entry.id]), "Removed")}>
          Remove from calendar
        </Button>
      )}
      {canPostpone && (
        <p className="pt-2 text-xs text-muted">
          Postpone pushes this and every later workout back one slot, keeping the program order. Skip keeps the dates and moves on to the next workout.
        </p>
      )}
    </div>
  );
}

function LogActivityForm({ entry, onDone, onBack }: { entry: ScheduleEntry; onDone: () => void; onBack: () => void }) {
  const app = useApp();
  const [distance, setDistance] = useState("");
  const [minutes, setMinutes] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isRun = entry.kind === "run";

  async function submit() {
    const dist = parseDecimal(distance);
    const mins = parseDecimal(minutes);
    if (distance && (dist === null || dist <= 0 || dist >= 1000)) return setError("Enter a distance like 5 or 5.2");
    if (minutes && (mins === null || mins <= 0 || mins >= 2000)) return setError("Enter the duration in minutes");
    setError(null);
    setBusy(true);
    const log: CardioLog = {
      id: newId(),
      date: entry.date,
      kind: entry.kind as CardioLog["kind"],
      distance: isRun ? dist : null,
      distanceUnit: app.prefs.distanceUnit,
      durationMinutes: mins,
      notes: notes.trim() || null,
      scheduleEntryId: entry.id,
    };
    const ok = await app.run(async () => {
      await app.saveCardio(log);
      await app.upsertEntries([{ ...entry, status: "completed" }]);
      return true;
    });
    setBusy(false);
    if (ok) {
      app.notify(`${ACTIVITY_LABELS[entry.kind]} logged`);
      onDone();
    }
  }

  return (
    <div className="space-y-4">
      {isRun && (
        <Field label={`Distance (${app.prefs.distanceUnit})`} error={error?.startsWith("Enter a distance") ? error : null}>
          {(id) => <Input id={id} inputMode="decimal" value={distance} onChange={(e) => setDistance(e.target.value)} placeholder="Optional" />}
        </Field>
      )}
      <Field label="Duration (minutes)" error={error?.startsWith("Enter the duration") ? error : null}>
        {(id) => <Input id={id} inputMode="decimal" value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="Optional" />}
      </Field>
      <Field label="Notes">{(id) => <Textarea id={id} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={onBack}>Back</Button>
        <Button className="flex-1" icon={Check} loading={busy} onClick={submit}>Save</Button>
      </div>
    </div>
  );
}

/* Add activity -------------------------------------------------------------- */

export function AddActivitySheet({ open, onClose, defaultDate }: { open: boolean; onClose: () => void; defaultDate: string }) {
  return (
    <Sheet open={open} onClose={onClose} title="Add to calendar">
      {open && <AddActivityForm key={defaultDate} defaultDate={defaultDate} onClose={onClose} />}
    </Sheet>
  );
}

function AddActivityForm({ defaultDate, onClose }: { defaultDate: string; onClose: () => void }) {
  const app = useApp();
  const [kind, setKind] = useState<ActivityKind>("run");
  const [date, setDate] = useState(defaultDate);
  const [title, setTitle] = useState("");
  const [optional, setOptional] = useState(false);
  const [busy, setBusy] = useState(false);
  const kinds = ACTIVITY_KINDS.filter((k) => k !== "strength");

  async function submit() {
    if (!isISODate(date)) return;
    setBusy(true);
    const ok = await app.run(async () => {
      await app.upsertEntries([
        {
          id: newId(), programId: null, workoutId: null, sequence: null, date, originalDate: date, kind,
          title: title.trim().slice(0, 160) || (kind === "rest" ? "Rest day" : ACTIVITY_LABELS[kind]),
          optional, status: "scheduled", sessionId: null, notes: null,
        },
      ]);
      return true;
    });
    setBusy(false);
    if (ok) {
      app.notify("Added to calendar");
      onClose();
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Activity type">
        {kinds.map((k) => (
          <button
            key={k}
            role="radio"
            aria-checked={kind === k}
            onClick={() => setKind(k)}
            className={cn("flex flex-col items-center gap-1.5 rounded-2xl p-2 text-xs font-semibold transition", kind === k ? "bg-surface-2 ring-2 ring-accent" : "text-muted")}
          >
            <KindIcon kind={k} size="sm" />
            {ACTIVITY_LABELS[k]}
          </button>
        ))}
      </div>
      <Field label="Date">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
      <Field label="Title">{(id) => <Input id={id} value={title} placeholder={kind === "run" ? "e.g. Easy 5k" : ACTIVITY_LABELS[kind]} onChange={(e) => setTitle(e.target.value)} />}</Field>
      {kind !== "rest" && (
        <Segmented
          label="Required"
          value={optional ? "optional" : "planned"}
          onChange={(v) => setOptional(v === "optional")}
          options={[
            { value: "planned", label: "Planned" },
            { value: "optional", label: "Optional" },
          ]}
        />
      )}
      <Button block size="lg" loading={busy} onClick={submit} disabled={!isISODate(date)}>
        Add
      </Button>
    </div>
  );
}
