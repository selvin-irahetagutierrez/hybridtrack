import type { WorkoutSession } from "./types";

/* Every change to an in-progress workout is written to localStorage immediately
   (and to the database shortly after), so closing or refreshing the app never
   loses a set. The newest copy wins when resuming. */

const KEY = (id: string) => `ht:active-session:${id}`;
const TIMER_KEY = "ht:rest-timer";

export function saveActiveSession(s: WorkoutSession): void {
  try {
    localStorage.setItem(KEY(s.id), JSON.stringify(s));
  } catch {
    // Storage full or unavailable: the database copy still exists.
  }
}

export function loadActiveSession(id: string): WorkoutSession | null {
  try {
    const raw = localStorage.getItem(KEY(id));
    return raw ? (JSON.parse(raw) as WorkoutSession) : null;
  } catch {
    return null;
  }
}

/** Finds a locally saved in-progress session for a calendar entry. */
export function findActiveSessionForEntry(entryId: string): WorkoutSession | null {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith("ht:active-session:")) continue;
      const s = JSON.parse(localStorage.getItem(k)!) as WorkoutSession;
      if (s.scheduleEntryId === entryId && s.status === "active") return s;
    }
  } catch {}
  return null;
}

export function clearActiveSession(id: string): void {
  try {
    localStorage.removeItem(KEY(id));
    const t = loadRestTimer();
    if (t?.sessionId === id) localStorage.removeItem(TIMER_KEY);
  } catch {}
}

/** Picks whichever copy was changed most recently. */
export function newestSession(a: WorkoutSession | null, b: WorkoutSession | null): WorkoutSession | null {
  if (!a) return b;
  if (!b) return a;
  return a.updatedAt >= b.updatedAt ? a : b;
}

export interface RestTimerState {
  sessionId: string;
  endsAt: number;
  duration: number;
  label: string;
}

export function saveRestTimer(t: RestTimerState | null): void {
  try {
    if (t) localStorage.setItem(TIMER_KEY, JSON.stringify(t));
    else localStorage.removeItem(TIMER_KEY);
  } catch {}
}

export function loadRestTimer(): RestTimerState | null {
  try {
    const raw = localStorage.getItem(TIMER_KEY);
    return raw ? (JSON.parse(raw) as RestTimerState) : null;
  } catch {
    return null;
  }
}
