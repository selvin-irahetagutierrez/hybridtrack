"use client";

import {
  Archive,
  ArrowLeft,
  CalendarPlus,
  CalendarSync,
  FileText,
  Flag,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useApp } from "@/components/app-provider";
import { GymDayPicker } from "@/components/gym-day-picker";
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Field,
  Input,
  PageHeader,
  ProgressBar,
  SectionTitle,
  cn,
} from "@/components/ui";
import { addDays, formatDate, startOfWeek, todayISO, isISODate } from "@/lib/dates";
import { generateProgramSchedule, programProgress, rebaseProgram, ScheduleError } from "@/lib/schedule";
import { gymDaysFromTemplate, WEEKDAY_SHORT, type Program } from "@/lib/types";

const STATUS_LABEL: Record<Program["status"], string> = {
  draft: "Not scheduled",
  active: "Active",
  paused: "Paused",
  archived: "Archived",
  completed: "Completed",
};

export function ProgramDetail({ id }: { id: string }) {
  const app = useApp();
  const router = useRouter();
  const program = app.programs.find((p) => p.id === id);
  const [week, setWeek] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  if (!program) {
    return (
      <div className="pt-6">
        <EmptyState icon={FileText} title="Program not found" action={<ButtonLink href="/programs">Back to programs</ButtonLink>} />
      </div>
    );
  }

  const weekNumbers = [...new Set(program.workouts.map((w) => w.weekNumber))].sort((a, b) => a - b);
  const shownWeek = week ?? weekNumbers[0];
  const progress = programProgress(program, app.schedule);

  async function act(label: string, fn: () => Promise<unknown>) {
    setBusy(label);
    await app.run(fn);
    setBusy(null);
  }

  return (
    <>
      <Link href="/programs" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-muted">
        <ArrowLeft className="size-4" /> Programs
      </Link>
      <PageHeader
        title={program.name}
        subtitle={
          <span className="flex items-center gap-2">
            <Badge tone={program.status === "active" ? "accent" : "neutral"}>{STATUS_LABEL[program.status]}</Badge>
            <span className="capitalize">{program.kind}</span>
          </span>
        }
        action={<ButtonLink href={`/programs/${program.id}/edit`} size="sm" variant="secondary" icon={Pencil}>Edit</ButtonLink>}
      />

      {program.status === "draft" ? (
        <ScheduleForm program={program} />
      ) : (
        <Card className="space-y-3">
          <div className="flex items-baseline justify-between">
            <p className="font-semibold">
              {progress.currentWeek ? `Week ${progress.currentWeek} of ${progress.totalWeeks}` : `${progress.totalWeeks} weeks`}
            </p>
            <p className="text-sm text-muted tabular">
              {progress.completed}/{progress.total} workouts · {progress.percent}%
            </p>
          </div>
          <ProgressBar value={progress.percent} label="Program completion" />
          <p className="text-sm text-muted">
            {program.startDate && `Started ${formatDate(program.startDate, { month: "short", day: "numeric", year: "numeric" })} · `}
            Gym days: {program.gymDays.map((d) => WEEKDAY_SHORT[d]).join(", ") || "—"}
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            {program.status === "active" && (
              <Button size="sm" variant="secondary" icon={Pause} loading={busy === "pause"} onClick={() => act("pause", () => app.setProgramStatus(program.id, "paused"))}>
                Pause
              </Button>
            )}
            {program.status === "paused" && (
              <Button size="sm" icon={Play} loading={busy === "resume"} onClick={() => act("resume", () => app.setProgramStatus(program.id, "active"))}>
                Resume from today
              </Button>
            )}
            {(program.status === "archived" || program.status === "completed") && (
              <Button size="sm" variant="secondary" icon={RotateCcw} loading={busy === "restore"} onClick={() => act("restore", () => app.saveProgram({ ...program, status: "paused" }))}>
                Restore
              </Button>
            )}
            {(program.status === "active" || program.status === "paused") && (
              <Button
                size="sm"
                variant="secondary"
                icon={Archive}
                loading={busy === "archive"}
                onClick={() => confirm("Archive this program? Upcoming workouts are removed; your history stays.") && act("archive", () => app.setProgramStatus(program.id, "archived"))}
              >
                Archive
              </Button>
            )}
          </div>
        </Card>
      )}

      {program.status === "active" && <RescheduleRemaining program={program} />}

      {program.sourcePdfPath && (
        <Button
          variant="ghost"
          size="sm"
          icon={FileText}
          className="mt-3"
          onClick={async () => {
            const url = await app.repo.getPdfUrl(program.sourcePdfPath!);
            if (url) window.open(url, "_blank", "noopener");
            else app.notify("Could not open the PDF", "error");
          }}
        >
          View original PDF
        </Button>
      )}

      {program.progressionNotes && (
        <>
          <SectionTitle>Progression</SectionTitle>
          <Card>
            <p className="whitespace-pre-line text-sm">{program.progressionNotes}</p>
          </Card>
        </>
      )}
      {program.notes && (
        <>
          <SectionTitle>Notes</SectionTitle>
          <Card>
            <p className="whitespace-pre-line text-sm">{program.notes}</p>
          </Card>
        </>
      )}

      <SectionTitle>Structure</SectionTitle>
      <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1" role="tablist" aria-label="Weeks">
        {weekNumbers.map((n) => (
          <button
            key={n}
            role="tab"
            aria-selected={shownWeek === n}
            onClick={() => setWeek(n)}
            className={cn("h-10 shrink-0 rounded-full px-4 text-sm font-semibold", shownWeek === n ? "bg-text text-bg" : "bg-surface-2 text-muted")}
          >
            Week {n}
            {program.weeks.find((w) => w.weekNumber === n)?.isDeload && " · Deload"}
          </button>
        ))}
      </div>
      <div className="space-y-3">
        {program.workouts
          .filter((w) => w.weekNumber === shownWeek)
          .map((w) => (
            <Card key={w.id}>
              <h3 className="font-semibold">{w.name}</h3>
              {w.notes && <p className="mt-1 whitespace-pre-line text-sm text-muted">{w.notes}</p>}
              <ul className="mt-3 divide-y divide-border">
                {w.exercises.map((e) => (
                  <li key={e.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 font-medium">
                        {e.name}
                        {e.flags.length > 0 && <Flag className="size-3.5 text-warn" aria-label={e.flags.join(", ")} />}
                      </p>
                      {e.notes && <p className="text-xs text-muted">{e.notes}</p>}
                    </div>
                    <p className="shrink-0 text-right text-sm text-muted tabular">
                      {e.sets ?? "?"} × {e.reps ?? "?"}
                      {(e.rpe || e.rir) && <span className="block text-xs">{e.rpe ? `RPE ${e.rpe}` : `${e.rir} RIR`}</span>}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
      </div>

      <Button
        variant="danger"
        block
        icon={Trash2}
        className="mt-8"
        loading={busy === "delete"}
        onClick={() => {
          if (!confirm(`Delete “${program.name}” and its calendar? Completed workout history is kept.`)) return;
          void act("delete", async () => {
            await app.deleteProgram(program.id);
            router.replace("/programs");
          });
        }}
      >
        Delete program
      </Button>
    </>
  );
}

function ScheduleForm({ program }: { program: Program }) {
  const app = useApp();
  const router = useRouter();
  const templateDays = gymDaysFromTemplate(app.prefs.weeklyTemplate);
  // Default: today if it's Monday, otherwise next Monday.
  const [startDate, setStartDate] = useState(() => {
    const t = todayISO();
    return startOfWeek(t) === t ? t : addDays(startOfWeek(t), 7);
  });
  const [gymDays, setGymDays] = useState<number[]>(templateDays.length ? templateDays : [0, 2, 4]);
  const [addTemplate, setAddTemplate] = useState(program.kind !== "running");
  const [busy, setBusy] = useState(false);

  const preview = useMemo(() => {
    try {
      if (!isISODate(startDate)) return { error: "Choose a valid start date", entries: [] };
      return { error: null, entries: generateProgramSchedule(program, startDate, gymDays) };
    } catch (e) {
      return { error: e instanceof ScheduleError ? e.message : "Could not build the schedule", entries: [] };
    }
  }, [program, startDate, gymDays]);

  const perWeek = Math.max(...[...new Set(program.workouts.map((w) => w.weekNumber))].map((n) => program.workouts.filter((w) => w.weekNumber === n).length));

  async function submit() {
    if (preview.error) return;
    setBusy(true);
    await app.run(async () => {
      await app.scheduleProgram(program.id, { startDate, gymDays, addTemplate });
      app.notify("Your calendar is ready");
      router.push("/calendar");
    }, "Could not create the calendar");
    setBusy(false);
  }

  const last = preview.entries[preview.entries.length - 1];
  return (
    <Card className="space-y-4">
      <div className="flex items-center gap-2">
        <CalendarPlus className="size-5" />
        <h2 className="font-semibold">Schedule this program</h2>
      </div>
      <Field label="Start date">
        {(id) => <Input id={id} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />}
      </Field>
      <div className="space-y-1.5">
        <p className="text-[13px] font-semibold text-muted">Gym days</p>
        <GymDayPicker value={gymDays} onChange={setGymDays} />
        {gymDays.length > 0 && gymDays.length < perWeek && (
          <p className="text-xs text-warn">
            Some weeks have {perWeek} workouts but you picked {gymDays.length} days. Extra workouts move into the next week, and later weeks shift back.
          </p>
        )}
      </div>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" className="mt-0.5 size-5 accent-[var(--accent)]" checked={addTemplate} onChange={(e) => setAddTemplate(e.target.checked)} />
        <span>
          Add my runs, Pilates and rest days from my weekly schedule
          <span className="block text-xs text-muted">Edit that schedule on the Profile page.</span>
        </span>
      </label>
      {preview.error ? (
        <Alert tone="danger">{preview.error}</Alert>
      ) : (
        <div className="rounded-2xl bg-surface-2 p-3 text-sm">
          <p className="font-semibold">
            {preview.entries.length} workouts · ends {last && formatDate(last.date, { weekday: "short", month: "short", day: "numeric" })}
          </p>
          <ul className="mt-2 space-y-1 text-muted">
            {preview.entries.slice(0, 5).map((e) => (
              <li key={e.id} className="flex justify-between gap-2">
                <span className="truncate">{e.title}</span>
                <span className="shrink-0 tabular">{formatDate(e.date, { weekday: "short", month: "short", day: "numeric" })}</span>
              </li>
            ))}
            {preview.entries.length > 5 && <li>…</li>}
          </ul>
        </div>
      )}
      <Button block size="lg" icon={CalendarPlus} loading={busy} disabled={!!preview.error} onClick={submit}>
        Create calendar
      </Button>
    </Card>
  );
}

function RescheduleRemaining({ program }: { program: Program }) {
  const app = useApp();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(todayISO());
  const [days, setDays] = useState(program.gymDays);
  const [busy, setBusy] = useState(false);
  if (!open)
    return (
      <Button variant="ghost" size="sm" icon={CalendarSync} className="mt-3" onClick={() => setOpen(true)}>
        Reschedule remaining workouts
      </Button>
    );
  return (
    <Card className="mt-3 space-y-3">
      <p className="text-sm text-muted">Moves every remaining workout onto your gym days from the chosen date, keeping the original order.</p>
      <Field label="From">{(id) => <Input id={id} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
      <GymDayPicker value={days} onChange={setDays} />
      <div className="flex gap-2">
        <Button variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button
          className="flex-1"
          loading={busy}
          disabled={!days.length || !isISODate(from)}
          onClick={async () => {
            setBusy(true);
            await app.run(async () => {
              const changed = rebaseProgram(app.schedule, program.id, from, days);
              await app.upsertEntries(changed);
              await app.saveProgram({ ...program, gymDays: days });
              app.notify(`${changed.length} workout(s) moved`);
              setOpen(false);
            });
            setBusy(false);
          }}
        >
          Reschedule
        </Button>
      </div>
    </Card>
  );
}
