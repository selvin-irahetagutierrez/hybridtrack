"use client";

import { FileText } from "lucide-react";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/app-provider";
import { ProgramEditor } from "@/components/program-editor";
import { ButtonLink, EmptyState, PageHeader } from "@/components/ui";
import { todayISO } from "@/lib/dates";
import { orderedWorkouts, rebaseProgram } from "@/lib/schedule";
import { newId, type Program, type ScheduleEntry } from "@/lib/types";

export function EditProgram({ id }: { id: string }) {
  const app = useApp();
  const router = useRouter();
  const program = app.programs.find((p) => p.id === id);
  if (!program) return <EmptyState icon={FileText} title="Program not found" action={<ButtonLink href="/programs">Back</ButtonLink>} />;

  async function save(p: Program) {
    await app.run(async () => {
      // Keep the calendar consistent: rename scheduled entries, drop entries of deleted workouts.
      const byId = new Map(p.workouts.map((w) => [w.id, w]));
      const mine = app.schedule.filter((e) => e.programId === p.id && e.workoutId);
      const removed = mine.filter((e) => !byId.has(e.workoutId!) && e.status === "scheduled").map((e) => e.id);
      const renamed = mine
        .filter((e) => byId.has(e.workoutId!) && byId.get(e.workoutId!)!.name !== e.title)
        .map((e) => ({ ...e, title: byId.get(e.workoutId!)!.name }));
      await app.saveProgram(p);
      await app.deleteEntries(removed);
      await app.upsertEntries(renamed);

      // New workouts in a scheduled program: give every workout its new sequence
      // number, add entries for the new ones, then lay out what's left from today.
      const added = p.workouts.filter((w) => !mine.some((e) => e.workoutId === w.id));
      if (added.length && (p.status === "active" || p.status === "paused")) {
        const order = orderedWorkouts(p);
        const seq = new Map(order.map((w, i) => [w.id, i]));
        const kept = mine
          .filter((e) => byId.has(e.workoutId!))
          .map((e) => ({ ...e, title: byId.get(e.workoutId!)!.name, sequence: seq.get(e.workoutId!)! }));
        const fresh: ScheduleEntry[] = added.map((w) => ({
          id: newId(), programId: p.id, workoutId: w.id, sequence: seq.get(w.id)!, date: todayISO(), originalDate: null,
          kind: "strength", title: w.name, optional: false, status: "scheduled", sessionId: null, notes: null,
        }));
        const all = [...kept, ...fresh];
        const moved = rebaseProgram(all, p.id, todayISO(), p.gymDays);
        const movedIds = new Set(moved.map((m) => m.id));
        await app.upsertEntries([...all.filter((e) => !movedIds.has(e.id)), ...moved]);
        app.notify(`Saved. ${added.length} new workout(s) added; remaining workouts re-laid from today.`);
      } else {
        app.notify("Program saved");
      }
      router.push(`/programs/${p.id}`);
    }, "Could not save");
  }

  return (
    <>
      <PageHeader title="Edit program" subtitle={program.name} />
      <ProgramEditor initial={program} saveLabel="Save" onSave={save} onCancel={() => router.back()} />
    </>
  );
}
