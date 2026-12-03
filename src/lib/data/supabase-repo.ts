import type { SupabaseClient } from "@supabase/supabase-js";
import { MAX_PDF_BYTES, PDF_BUCKET } from "../env";
import {
  DEFAULT_PREFERENCES,
  newId,
  type BodyWeightLog,
  type CardioLog,
  type ExercisePrescription,
  type Preferences,
  type Program,
  type ProgramWorkout,
  type ScheduleEntry,
  type SessionExercise,
  type SetLog,
  type WorkoutSession,
} from "../types";
import { RepoError, type Repo } from "./repo";

/* Row shapes (snake_case) ------------------------------------------------ */

type Row = Record<string, unknown>;

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new RepoError(res.error.message);
  return res.data;
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

function programFromRow(r: Row, workouts: Row[]): Program {
  return {
    id: r.id as string,
    name: r.name as string,
    kind: r.kind as Program["kind"],
    status: r.status as Program["status"],
    durationWeeks: num(r.duration_weeks),
    startDate: (r.start_date as string | null) ?? null,
    gymDays: ((r.gym_days as number[] | null) ?? []).map(Number),
    weeks: (r.weeks as Program["weeks"]) ?? [],
    workouts: workouts
      .map(
        (w): ProgramWorkout => ({
          id: w.id as string,
          weekNumber: Number(w.week_number),
          order: Number(w.day_order),
          name: w.name as string,
          notes: (w.notes as string | null) ?? null,
          exercises: (w.exercises as ExercisePrescription[]) ?? [],
          flags: (w.flags as string[]) ?? [],
        }),
      )
      .sort((a, b) => a.weekNumber - b.weekNumber || a.order - b.order),
    progressionNotes: (r.progression_notes as string | null) ?? null,
    notes: (r.notes as string | null) ?? null,
    sourcePdfPath: (r.source_pdf_path as string | null) ?? null,
    sourceFileName: (r.source_file_name as string | null) ?? null,
    extractionWarnings: (r.extraction_warnings as string[]) ?? [],
    createdAt: r.created_at as string,
    pausedAt: (r.paused_at as string | null) ?? null,
  };
}

function entryToRow(e: ScheduleEntry): Row {
  return {
    id: e.id,
    program_id: e.programId,
    workout_id: e.workoutId,
    sequence: e.sequence,
    date: e.date,
    original_date: e.originalDate,
    kind: e.kind,
    title: e.title,
    optional: e.optional,
    status: e.status,
    session_id: e.sessionId,
    notes: e.notes,
  };
}

function entryFromRow(r: Row): ScheduleEntry {
  return {
    id: r.id as string,
    programId: (r.program_id as string | null) ?? null,
    workoutId: (r.workout_id as string | null) ?? null,
    sequence: num(r.sequence),
    date: r.date as string,
    originalDate: (r.original_date as string | null) ?? null,
    kind: r.kind as ScheduleEntry["kind"],
    title: r.title as string,
    optional: Boolean(r.optional),
    status: r.status as ScheduleEntry["status"],
    sessionId: (r.session_id as string | null) ?? null,
    notes: (r.notes as string | null) ?? null,
  };
}

type ExerciseMeta = Omit<SessionExercise, "sets">;

function sessionFromRow(r: Row): WorkoutSession {
  const meta = (r.exercises as ExerciseMeta[]) ?? [];
  const sets = ((r.set_logs as Row[]) ?? []).sort(
    (a, b) => Number(a.exercise_order) - Number(b.exercise_order) || Number(a.set_number) - Number(b.set_number),
  );
  return {
    id: r.id as string,
    scheduleEntryId: (r.schedule_entry_id as string | null) ?? null,
    programId: (r.program_id as string | null) ?? null,
    workoutId: (r.workout_id as string | null) ?? null,
    title: r.title as string,
    weekNumber: num(r.week_number),
    status: r.status as WorkoutSession["status"],
    startedAt: r.started_at as string,
    completedAt: (r.completed_at as string | null) ?? null,
    updatedAt: r.updated_at as string,
    notes: (r.notes as string | null) ?? null,
    unit: r.unit as WorkoutSession["unit"],
    exercises: meta.map((m) => ({
      ...m,
      sets: sets
        .filter((s) => s.exercise_id === m.id)
        .map(
          (s): SetLog => ({
            id: s.id as string,
            setNumber: Number(s.set_number),
            targetReps: (s.target_reps as string | null) ?? null,
            weight: num(s.weight),
            reps: num(s.reps),
            rpe: num(s.rpe),
            rir: num(s.rir),
            completed: Boolean(s.completed),
            completedAt: (s.completed_at as string | null) ?? null,
            notes: (s.notes as string | null) ?? null,
          }),
        ),
    })),
  };
}

function inList(ids: string[]): string {
  return `(${ids.map((id) => `"${id.replace(/"/g, "")}"`).join(",")})`;
}

/* Repo ------------------------------------------------------------------- */

export function createSupabaseRepo(sb: SupabaseClient): Repo {
  async function userId(): Promise<string> {
    const { data, error } = await sb.auth.getUser();
    if (error || !data.user) throw new RepoError("You are signed out. Please sign in again.");
    return data.user.id;
  }

  return {
    mode: "supabase",

    async getUser() {
      const { data } = await sb.auth.getUser();
      return data.user ? { id: data.user.id, email: data.user.email ?? null } : null;
    },
    async signOut() {
      await sb.auth.signOut();
    },

    async getPreferences() {
      const row = check(await sb.from("user_preferences").select("*").maybeSingle()) as Row | null;
      if (!row) return DEFAULT_PREFERENCES;
      return {
        weightUnit: row.weight_unit as Preferences["weightUnit"],
        distanceUnit: row.distance_unit as Preferences["distanceUnit"],
        theme: row.theme as Preferences["theme"],
        defaultRestSeconds: Number(row.default_rest_seconds),
        weeklyTemplate: (row.weekly_template as Preferences["weeklyTemplate"]) ?? DEFAULT_PREFERENCES.weeklyTemplate,
      };
    },
    async savePreferences(p) {
      check(
        await sb.from("user_preferences").upsert({
          user_id: await userId(),
          weight_unit: p.weightUnit,
          distance_unit: p.distanceUnit,
          theme: p.theme,
          default_rest_seconds: p.defaultRestSeconds,
          weekly_template: p.weeklyTemplate,
          updated_at: new Date().toISOString(),
        }),
      );
    },

    async listPrograms() {
      const programs = check(await sb.from("programs").select("*").order("created_at", { ascending: false })) as Row[];
      if (!programs.length) return [];
      const workouts = check(
        await sb.from("program_workouts").select("*").in("program_id", programs.map((p) => p.id as string)),
      ) as Row[];
      return programs.map((p) => programFromRow(p, workouts.filter((w) => w.program_id === p.id)));
    },
    async saveProgram(p) {
      check(
        await sb.from("programs").upsert({
          id: p.id,
          name: p.name,
          kind: p.kind,
          status: p.status,
          duration_weeks: p.durationWeeks,
          start_date: p.startDate,
          gym_days: p.gymDays,
          weeks: p.weeks,
          progression_notes: p.progressionNotes,
          notes: p.notes,
          source_pdf_path: p.sourcePdfPath,
          source_file_name: p.sourceFileName,
          extraction_warnings: p.extractionWarnings,
          created_at: p.createdAt,
          paused_at: p.pausedAt,
          updated_at: new Date().toISOString(),
        }),
      );
      const ids = p.workouts.map((w) => w.id);
      let del = sb.from("program_workouts").delete().eq("program_id", p.id);
      if (ids.length) del = del.not("id", "in", inList(ids));
      check(await del);
      check(
        await sb.from("program_workouts").upsert(
          p.workouts.map((w) => ({
            id: w.id,
            program_id: p.id,
            week_number: w.weekNumber,
            day_order: w.order,
            name: w.name,
            notes: w.notes,
            exercises: w.exercises,
            flags: w.flags,
          })),
        ),
      );
    },
    async deleteProgram(id) {
      const rows = check(await sb.from("programs").select("source_pdf_path").eq("id", id)) as Row[];
      check(await sb.from("programs").delete().eq("id", id));
      const path = rows[0]?.source_pdf_path as string | undefined;
      if (path) await sb.storage.from(PDF_BUCKET).remove([path]);
    },
    async uploadProgramPdf(file) {
      if (file.size > MAX_PDF_BYTES) throw new RepoError("PDF is larger than 20 MB.");
      const path = `${await userId()}/${newId()}.pdf`;
      const { error } = await sb.storage.from(PDF_BUCKET).upload(path, file, {
        contentType: "application/pdf",
        upsert: false,
      });
      if (error) throw new RepoError(`Could not store the PDF: ${error.message}`);
      return path;
    },
    async getPdfUrl(path) {
      const { data, error } = await sb.storage.from(PDF_BUCKET).createSignedUrl(path, 300);
      return error ? null : data.signedUrl;
    },

    async listSchedule() {
      return (check(await sb.from("schedule_entries").select("*").order("date")) as Row[]).map(entryFromRow);
    },
    async saveScheduleEntries(entries) {
      if (!entries.length) return;
      for (let i = 0; i < entries.length; i += 500) {
        check(await sb.from("schedule_entries").upsert(entries.slice(i, i + 500).map(entryToRow)));
      }
    },
    async deleteScheduleEntries(ids) {
      for (let i = 0; i < ids.length; i += 200) {
        check(await sb.from("schedule_entries").delete().in("id", ids.slice(i, i + 200)));
      }
    },

    async listSessions() {
      return (
        check(
          await sb.from("workout_sessions").select("*, set_logs(*)").order("started_at", { ascending: false }),
        ) as Row[]
      ).map(sessionFromRow);
    },
    async saveSession(s) {
      check(
        await sb.from("workout_sessions").upsert({
          id: s.id,
          schedule_entry_id: s.scheduleEntryId,
          program_id: s.programId,
          workout_id: s.workoutId,
          title: s.title,
          week_number: s.weekNumber,
          status: s.status,
          started_at: s.startedAt,
          completed_at: s.completedAt,
          updated_at: s.updatedAt,
          notes: s.notes,
          unit: s.unit,
          exercises: s.exercises.map((e) => ({
            id: e.id,
            name: e.name,
            order: e.order,
            prescription: e.prescription,
            notes: e.notes,
          })),
        }),
      );
      const rows = s.exercises.flatMap((e) =>
        e.sets.map((set) => ({
          id: set.id,
          session_id: s.id,
          exercise_id: e.id,
          exercise_name: e.name,
          exercise_order: e.order,
          set_number: set.setNumber,
          target_reps: set.targetReps,
          weight: set.weight,
          reps: set.reps,
          rpe: set.rpe,
          rir: set.rir,
          completed: set.completed,
          completed_at: set.completedAt,
          notes: set.notes,
        })),
      );
      let del = sb.from("set_logs").delete().eq("session_id", s.id);
      if (rows.length) del = del.not("id", "in", inList(rows.map((r) => r.id)));
      check(await del);
      if (rows.length) check(await sb.from("set_logs").upsert(rows));
    },
    async deleteSession(id) {
      check(await sb.from("workout_sessions").delete().eq("id", id));
    },

    async listCardio() {
      return (check(await sb.from("cardio_logs").select("*").order("date")) as Row[]).map((r) => ({
        id: r.id as string,
        date: r.date as string,
        kind: r.kind as CardioLog["kind"],
        distance: num(r.distance),
        distanceUnit: r.distance_unit as CardioLog["distanceUnit"],
        durationMinutes: num(r.duration_minutes),
        notes: (r.notes as string | null) ?? null,
        scheduleEntryId: (r.schedule_entry_id as string | null) ?? null,
      }));
    },
    async saveCardio(c) {
      check(
        await sb.from("cardio_logs").upsert({
          id: c.id,
          date: c.date,
          kind: c.kind,
          distance: c.distance,
          distance_unit: c.distanceUnit,
          duration_minutes: c.durationMinutes,
          notes: c.notes,
          schedule_entry_id: c.scheduleEntryId,
        }),
      );
    },
    async deleteCardio(id) {
      check(await sb.from("cardio_logs").delete().eq("id", id));
    },

    async listBodyWeight() {
      return (check(await sb.from("body_weight_logs").select("*").order("date")) as Row[]).map(
        (r): BodyWeightLog => ({
          id: r.id as string,
          date: r.date as string,
          weight: Number(r.weight),
          unit: r.unit as BodyWeightLog["unit"],
        }),
      );
    },
    async saveBodyWeight(b) {
      check(await sb.from("body_weight_logs").upsert({ id: b.id, date: b.date, weight: b.weight, unit: b.unit }));
    },
    async deleteBodyWeight(id) {
      check(await sb.from("body_weight_logs").delete().eq("id", id));
    },
  };
}
