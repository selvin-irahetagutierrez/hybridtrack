import type {
  BodyWeightLog,
  CardioLog,
  Preferences,
  Program,
  ScheduleEntry,
  WorkoutSession,
} from "../types";

export interface AppUser {
  id: string;
  email: string | null;
}

/** Storage-agnostic data access. Implemented by Supabase and by a local (demo) store. */
export interface Repo {
  readonly mode: "supabase" | "local";
  getUser(): Promise<AppUser | null>;
  signOut(): Promise<void>;

  getPreferences(): Promise<Preferences>;
  savePreferences(p: Preferences): Promise<void>;

  listPrograms(): Promise<Program[]>;
  saveProgram(p: Program): Promise<void>;
  deleteProgram(id: string): Promise<void>;
  /** Stores the original PDF privately. Returns its storage path, or null if not kept. */
  uploadProgramPdf(file: File): Promise<string | null>;
  /** A short-lived URL to view a stored PDF. */
  getPdfUrl(path: string): Promise<string | null>;

  listSchedule(): Promise<ScheduleEntry[]>;
  saveScheduleEntries(entries: ScheduleEntry[]): Promise<void>;
  deleteScheduleEntries(ids: string[]): Promise<void>;

  listSessions(): Promise<WorkoutSession[]>;
  saveSession(s: WorkoutSession): Promise<void>;
  deleteSession(id: string): Promise<void>;

  listCardio(): Promise<CardioLog[]>;
  saveCardio(c: CardioLog): Promise<void>;
  deleteCardio(id: string): Promise<void>;

  listBodyWeight(): Promise<BodyWeightLog[]>;
  saveBodyWeight(b: BodyWeightLog): Promise<void>;
  deleteBodyWeight(id: string): Promise<void>;
}

export class RepoError extends Error {}
