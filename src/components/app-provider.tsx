"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { addDays, todayISO } from "@/lib/dates";
import { createLocalRepo } from "@/lib/data/local-repo";
import type { AppUser, Repo } from "@/lib/data/repo";
import { createSupabaseRepo } from "@/lib/data/supabase-repo";
import { isSupabaseConfigured } from "@/lib/env";
import {
  generateProgramSchedule,
  generateTemplateActivities,
  missedProgramEntries,
  rebaseProgram,
  sortEntries,
} from "@/lib/schedule";
import { getBrowserSupabase } from "@/lib/supabase/client";
import type {
  BodyWeightLog,
  CardioLog,
  Preferences,
  Program,
  ProgramStatus,
  ScheduleEntry,
  WorkoutSession,
} from "@/lib/types";
import { DEFAULT_PREFERENCES } from "@/lib/types";
import { clearActiveSession } from "@/lib/active-session";

interface Toast {
  id: number;
  message: string;
  tone: "info" | "error";
}

export interface AppState {
  repo: Repo;
  user: AppUser;
  prefs: Preferences;
  programs: Program[];
  /** All calendar entries, sorted. */
  schedule: ScheduleEntry[];
  /** Entries that are not hidden by a paused or archived program. */
  visibleSchedule: ScheduleEntry[];
  sessions: WorkoutSession[];
  cardio: CardioLog[];
  bodyWeight: BodyWeightLog[];

  notify(message: string, tone?: Toast["tone"]): void;
  run<T>(fn: () => Promise<T>, errorPrefix?: string): Promise<T | undefined>;

  savePreferences(p: Preferences): Promise<void>;
  saveProgram(p: Program): Promise<void>;
  deleteProgram(id: string): Promise<void>;
  scheduleProgram(id: string, opts: { startDate: string; gymDays: number[]; addTemplate: boolean }): Promise<void>;
  setProgramStatus(id: string, status: ProgramStatus): Promise<void>;
  catchUp(): Promise<number>;
  upsertEntries(entries: ScheduleEntry[]): Promise<void>;
  deleteEntries(ids: string[]): Promise<void>;
  saveSession(s: WorkoutSession): Promise<void>;
  completeSession(s: WorkoutSession): Promise<WorkoutSession>;
  discardSession(s: WorkoutSession): Promise<void>;
  saveCardio(c: CardioLog): Promise<void>;
  deleteCardio(id: string): Promise<void>;
  saveBodyWeight(b: BodyWeightLog): Promise<void>;
  deleteBodyWeight(id: string): Promise<void>;
}

const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const ctx = use(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}

function byId<T extends { id: string }>(list: T[], items: T[]): T[] {
  const map = new Map(list.map((x) => [x.id, x]));
  for (const i of items) map.set(i.id, i);
  return [...map.values()];
}

export function AppProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const repo = useMemo<Repo>(
    () => (isSupabaseConfigured ? createSupabaseRepo(getBrowserSupabase()) : createLocalRepo()),
    [],
  );
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [user, setUser] = useState<AppUser | null>(null);
  const [prefs, setPrefs] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [schedule, setSchedule] = useState<ScheduleEntry[]>([]);
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [cardio, setCardio] = useState<CardioLog[]>([]);
  const [bodyWeight, setBodyWeight] = useState<BodyWeightLog[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  // Latest-state refs so async mutations never work on stale closures.
  const programsRef = useRef(programs);
  const scheduleRef = useRef(schedule);
  const prefsRef = useRef(prefs);
  useEffect(() => {
    programsRef.current = programs;
    scheduleRef.current = schedule;
    prefsRef.current = prefs;
  }, [programs, schedule, prefs]);

  const notify = useCallback((message: string, tone: Toast["tone"] = "info") => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "error" ? 6000 : 3000);
  }, []);

  const run = useCallback(
    async <T,>(fn: () => Promise<T>, errorPrefix = "Something went wrong"): Promise<T | undefined> => {
      try {
        return await fn();
      } catch (e) {
        console.error(e);
        notify(`${errorPrefix}: ${e instanceof Error ? e.message : "unknown error"}`, "error");
        return undefined;
      }
    },
    [notify],
  );

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const u = await repo.getUser();
      if (!u) {
        router.replace("/login");
        return;
      }
      const [p, pr, sc, se, ca, bw] = await Promise.all([
        repo.getPreferences(),
        repo.listPrograms(),
        repo.listSchedule(),
        repo.listSessions(),
        repo.listCardio(),
        repo.listBodyWeight(),
      ]);
      setUser(u);
      setPrefs(p);
      setPrograms(pr);
      setSchedule(sortEntries(sc));
      setSessions(se);
      setCardio(ca);
      setBodyWeight(bw);
      try {
        localStorage.setItem("ht:theme", p.theme);
      } catch {}
      setStatus("ready");
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load your data.");
      setStatus("error");
    }
  }, [repo, router]);

  useEffect(() => {
    // Initial data load; state updates happen after the awaited fetches.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    if (repo.mode !== "supabase") return;
    const { data } = getBrowserSupabase().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") router.replace("/login");
    });
    return () => data.subscription.unsubscribe();
  }, [repo, router]);

  /* Mutations -------------------------------------------------------------- */

  const upsertEntries = useCallback(
    async (entries: ScheduleEntry[]) => {
      if (!entries.length) return;
      setSchedule((s) => sortEntries(byId(s, entries)));
      await repo.saveScheduleEntries(entries);
    },
    [repo],
  );

  const deleteEntries = useCallback(
    async (ids: string[]) => {
      if (!ids.length) return;
      const drop = new Set(ids);
      setSchedule((s) => s.filter((e) => !drop.has(e.id)));
      await repo.deleteScheduleEntries(ids);
    },
    [repo],
  );

  const saveProgram = useCallback(
    async (p: Program) => {
      await repo.saveProgram(p);
      setPrograms((list) => byId(list, [p]));
    },
    [repo],
  );

  const value = useMemo<AppState | null>(() => {
    if (!user) return null;
    const hidden = new Set(programs.filter((p) => p.status === "paused" || p.status === "archived").map((p) => p.id));
    const visibleSchedule = schedule.filter((e) => !(e.programId && hidden.has(e.programId) && e.status === "scheduled"));

    return {
      repo,
      user,
      prefs,
      programs,
      schedule,
      visibleSchedule,
      sessions,
      cardio,
      bodyWeight,
      notify,
      run,

      async savePreferences(p) {
        await repo.savePreferences(p);
        setPrefs(p);
        try {
          localStorage.setItem("ht:theme", p.theme);
        } catch {}
      },

      saveProgram,

      async deleteProgram(id) {
        await repo.deleteProgram(id);
        setPrograms((l) => l.filter((p) => p.id !== id));
        setSchedule((s) => s.filter((e) => e.programId !== id));
      },

      async scheduleProgram(id, { startDate, gymDays, addTemplate }) {
        const program = programsRef.current.find((p) => p.id === id);
        if (!program) throw new Error("Program not found");
        const existing = scheduleRef.current.filter((e) => e.programId === id);
        if (existing.some((e) => e.status === "completed")) {
          throw new Error("This program already has completed workouts. Use “Reschedule remaining” instead.");
        }
        const strength = generateProgramSchedule(program, startDate, gymDays);
        let extras: ScheduleEntry[] = [];
        if (addTemplate) {
          const end = strength[strength.length - 1].date;
          const taken = new Set(
            scheduleRef.current.filter((e) => e.programId !== id && e.kind !== "strength").map((e) => `${e.date}:${e.kind}`),
          );
          extras = generateTemplateActivities(prefsRef.current.weeklyTemplate, startDate, end, id).filter(
            (e) => !taken.has(`${e.date}:${e.kind}`),
          );
        }
        await deleteEntries(existing.map((e) => e.id));
        await upsertEntries([...strength, ...extras]);
        await saveProgram({ ...program, status: "active", startDate, gymDays, pausedAt: null });
      },

      async setProgramStatus(id, status) {
        const program = programsRef.current.find((p) => p.id === id);
        if (!program) throw new Error("Program not found");
        const entries = scheduleRef.current.filter((e) => e.programId === id);
        if (status === "active" && program.status === "paused") {
          const changed = rebaseProgram(scheduleRef.current, id, todayISO(), program.gymDays);
          // Template activities that fell inside the pause are dropped.
          const stale = entries.filter((e) => e.sequence === null && e.status === "scheduled" && e.date < todayISO());
          await deleteEntries(stale.map((e) => e.id));
          await upsertEntries(changed);
        }
        if (status === "archived" || status === "completed") {
          await deleteEntries(entries.filter((e) => e.status === "scheduled").map((e) => e.id));
        }
        await saveProgram({
          ...program,
          status,
          pausedAt: status === "paused" ? new Date().toISOString() : null,
        });
      },

      async catchUp() {
        const today = todayISO();
        let moved = 0;
        for (const p of programsRef.current.filter((x) => x.status === "active")) {
          if (!missedProgramEntries(scheduleRef.current.filter((e) => e.programId === p.id), today).length) continue;
          const changed = rebaseProgram(scheduleRef.current, p.id, today, p.gymDays);
          moved += changed.length;
          await upsertEntries(changed);
        }
        return moved;
      },

      upsertEntries,
      deleteEntries,

      async saveSession(s) {
        setSessions((l) => byId(l, [s]));
        await repo.saveSession(s);
      },

      async completeSession(s) {
        const now = new Date().toISOString();
        const done: WorkoutSession = { ...s, status: "completed", completedAt: s.completedAt ?? now, updatedAt: now };
        await repo.saveSession(done);
        setSessions((l) => byId(l, [done]));
        const entry = scheduleRef.current.find((e) => e.id === s.scheduleEntryId);
        if (entry) await upsertEntries([{ ...entry, status: "completed", sessionId: done.id }]);
        clearActiveSession(s.id);

        // Mark the program complete when no scheduled workouts remain.
        if (entry?.programId) {
          const remaining = scheduleRef.current.filter(
            (e) => e.programId === entry.programId && e.sequence !== null && e.status === "scheduled" && e.id !== entry.id,
          );
          const program = programsRef.current.find((p) => p.id === entry.programId);
          if (program && program.status === "active" && remaining.length === 0) {
            await saveProgram({ ...program, status: "completed" });
            notify(`You finished ${program.name}! 🎉`);
          }
        }
        return done;
      },

      async discardSession(s) {
        await repo.deleteSession(s.id);
        setSessions((l) => l.filter((x) => x.id !== s.id));
        clearActiveSession(s.id);
        const entry = scheduleRef.current.find((e) => e.id === s.scheduleEntryId);
        if (entry && entry.sessionId === s.id) await upsertEntries([{ ...entry, sessionId: null }]);
      },

      async saveCardio(c) {
        await repo.saveCardio(c);
        setCardio((l) => byId(l, [c]));
      },
      async deleteCardio(id) {
        await repo.deleteCardio(id);
        setCardio((l) => l.filter((x) => x.id !== id));
      },
      async saveBodyWeight(b) {
        await repo.saveBodyWeight(b);
        setBodyWeight((l) => byId(l, [b]));
      },
      async deleteBodyWeight(id) {
        await repo.deleteBodyWeight(id);
        setBodyWeight((l) => l.filter((x) => x.id !== id));
      },
    };
  }, [user, repo, prefs, programs, schedule, sessions, cardio, bodyWeight, notify, run, saveProgram, upsertEntries, deleteEntries]);

  // Keep the document theme in sync with the saved preference.
  useEffect(() => {
    const apply = () => {
      const dark = prefs.theme === "dark" || (prefs.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
      document.documentElement.dataset.theme = dark ? "dark" : "light";
    };
    apply();
    const mq = matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [prefs.theme]);

  return (
    <>
      {status === "error" ? (
        <div className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 px-6 text-center">
          <p className="text-lg font-semibold">Couldn&apos;t load your training data</p>
          <p className="text-sm text-muted">{loadError}</p>
          <button className="h-12 rounded-2xl bg-accent px-6 font-semibold text-accent-ink" onClick={() => void load()}>
            Try again
          </button>
        </div>
        // The context's mutation functions read the "latest state" refs only when
        // called from event handlers, never while rendering.
        // eslint-disable-next-line react-hooks/refs
      ) : value ? (
        <AppContext value={value}>{children}</AppContext>
      ) : (
        <LoadingShell />
      )}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 px-4 pt-[max(12px,env(safe-area-inset-top))]">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto max-w-md animate-rise rounded-2xl px-4 py-3 text-sm font-medium shadow-lg ${
              t.tone === "error" ? "bg-danger text-white" : "bg-text text-bg"
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </>
  );
}

function LoadingShell() {
  return (
    <div className="mx-auto max-w-lg space-y-4 px-4 pt-14" aria-busy="true" aria-label="Loading">
      <div className="h-8 w-40 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-44 animate-pulse rounded-3xl bg-surface-2" />
      <div className="h-24 animate-pulse rounded-3xl bg-surface-2" />
      <div className="h-24 animate-pulse rounded-3xl bg-surface-2" />
    </div>
  );
}

/** Helper for components that need "tomorrow" etc. without importing dates directly. */
export const tomorrowISO = () => addDays(todayISO(), 1);
