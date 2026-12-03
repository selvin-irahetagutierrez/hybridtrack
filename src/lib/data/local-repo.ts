import { DEFAULT_PREFERENCES, type Preferences } from "../types";
import type { AppUser, Repo } from "./repo";

/**
 * Demo-mode storage in the browser's localStorage. Used when Supabase is not
 * configured, so the app can be tried (and tested end to end) without an account.
 * Data never leaves the device. The original PDF is not kept in this mode.
 */

const PREFIX = "ht:v1:";
const DEMO_USER: AppUser = { id: "local-user", email: null };

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch (e) {
    throw new Error(
      e instanceof DOMException && e.name === "QuotaExceededError"
        ? "This device's storage is full. Connect Supabase to store more data."
        : "Could not save to this device's storage.",
    );
  }
}

function collection<T extends { id: string }>(name: string) {
  return {
    list: async (): Promise<T[]> => read<T[]>(name, []),
    upsert: async (items: T[]) => {
      const all = read<T[]>(name, []);
      const byId = new Map(all.map((x) => [x.id, x]));
      for (const item of items) byId.set(item.id, item);
      write(name, [...byId.values()]);
    },
    remove: async (ids: string[]) => {
      const drop = new Set(ids);
      write(name, read<T[]>(name, []).filter((x) => !drop.has(x.id)));
    },
  };
}

export function createLocalRepo(): Repo {
  const programs = collection<import("../types").Program>("programs");
  const schedule = collection<import("../types").ScheduleEntry>("schedule");
  const sessions = collection<import("../types").WorkoutSession>("sessions");
  const cardio = collection<import("../types").CardioLog>("cardio");
  const bodyWeight = collection<import("../types").BodyWeightLog>("bodyweight");

  return {
    mode: "local",
    getUser: async () => DEMO_USER,
    signOut: async () => {},

    getPreferences: async () => ({ ...DEFAULT_PREFERENCES, ...read<Partial<Preferences>>("preferences", {}) }),
    savePreferences: async (p) => write("preferences", p),

    listPrograms: programs.list,
    saveProgram: (p) => programs.upsert([p]),
    deleteProgram: async (id) => {
      await programs.remove([id]);
      const entries = await schedule.list();
      await schedule.remove(entries.filter((e) => e.programId === id).map((e) => e.id));
    },
    uploadProgramPdf: async () => null,
    getPdfUrl: async () => null,

    listSchedule: schedule.list,
    saveScheduleEntries: schedule.upsert,
    deleteScheduleEntries: schedule.remove,

    listSessions: sessions.list,
    saveSession: (s) => sessions.upsert([s]),
    deleteSession: (id) => sessions.remove([id]),

    listCardio: cardio.list,
    saveCardio: (c) => cardio.upsert([c]),
    deleteCardio: (id) => cardio.remove([id]),

    listBodyWeight: bodyWeight.list,
    saveBodyWeight: (b) => bodyWeight.upsert([b]),
    deleteBodyWeight: (id) => bodyWeight.remove([id]),
  };
}
