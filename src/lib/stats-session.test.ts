import { describe, expect, it } from "vitest";
import { createSession, sessionProgress, sessionReducer, targetRepsNumber } from "./session";
import { estimateOneRepMax, personalRecords, previousPerformance, recentPRs, sessionVolume } from "./stats";
import type { ProgramWorkout, WorkoutSession } from "./types";
import { convertDistance, convertWeight, parseDecimal } from "./units";

const workout: ProgramWorkout = {
  id: "w1", weekNumber: 1, order: 1, name: "Upper", notes: null, flags: [],
  exercises: [
    { id: "x1", name: "Bench Press", sets: 3, reps: "6-8", rpe: "8", rir: null, rest: "2 min", restSeconds: 120, notes: null, flags: [] },
    { id: "x2", name: "Face Pull", sets: null, reps: "15", rpe: null, rir: null, rest: null, restSeconds: null, notes: null, flags: [] },
  ],
};

function completedSession(id: string, day: string, unit: "kg" | "lb", sets: [number, number][]): WorkoutSession {
  let s = createSession({ workout: { ...workout, exercises: [{ ...workout.exercises[0], sets: sets.length }] }, entry: null, unit, now: new Date(`${day}T10:00:00Z`) });
  s = { ...s, id };
  const ex = s.exercises[0];
  ex.sets.forEach((set, i) => {
    s = sessionReducer(s, { type: "updateSet", exerciseId: ex.id, setId: set.id, patch: { weight: sets[i][0], reps: sets[i][1] } });
    s = sessionReducer(s, { type: "toggleSet", exerciseId: ex.id, setId: set.id }, new Date(`${day}T10:30:00Z`));
  });
  return sessionReducer(s, { type: "finish" }, new Date(`${day}T11:00:00Z`));
}

describe("session", () => {
  it("creates sets from the prescription and one set when the count is unknown", () => {
    const s = createSession({ workout, entry: null, unit: "kg" });
    expect(s.exercises.map((e) => e.sets.length)).toEqual([3, 1]);
    expect(s.exercises[0].sets[0].targetReps).toBe("6-8");
    expect(sessionProgress(s)).toEqual({ done: 0, total: 4, percent: 0 });
  });

  it("completes a set, filling blanks from suggestions, and can undo", () => {
    let s = createSession({ workout, entry: null, unit: "kg" });
    const ex = s.exercises[0];
    s = sessionReducer(s, { type: "toggleSet", exerciseId: ex.id, setId: ex.sets[0].id, fill: { weight: 80, reps: 6 } });
    expect(s.exercises[0].sets[0]).toMatchObject({ completed: true, weight: 80, reps: 6 });
    expect(sessionProgress(s).percent).toBe(25);
    s = sessionReducer(s, { type: "toggleSet", exerciseId: ex.id, setId: ex.sets[0].id });
    expect(s.exercises[0].sets[0].completed).toBe(false);
  });

  it("adds and removes sets with renumbering", () => {
    let s = createSession({ workout, entry: null, unit: "kg" });
    const ex = s.exercises[0];
    s = sessionReducer(s, { type: "addSet", exerciseId: ex.id });
    s = sessionReducer(s, { type: "removeSet", exerciseId: ex.id, setId: ex.sets[0].id });
    expect(s.exercises[0].sets.map((x) => x.setNumber)).toEqual([1, 2, 3]);
  });

  it("parses rep targets", () => {
    expect(targetRepsNumber("8-10")).toBe(8);
    expect(targetRepsNumber("AMRAP")).toBeNull();
  });
});

describe("stats", () => {
  it("estimates 1RM", () => {
    expect(estimateOneRepMax(100, 1)).toBe(100);
    expect(estimateOneRepMax(100, 5)).toBeCloseTo(116.67, 1);
    expect(estimateOneRepMax(100, 0)).toBeNull();
  });

  const s1 = completedSession("s1", "2026-12-01", "kg", [[80, 8], [80, 8]]);
  const s2 = completedSession("s2", "2026-12-08", "lb", [[187.4, 8]]); // ≈ 85 kg
  const s3 = completedSession("s3", "2026-12-15", "kg", [[82.5, 5]]);

  it("finds PRs across sessions and units, ignoring the first baseline", () => {
    const { bests, events } = personalRecords([s3, s1, s2], "kg");
    expect(bests[0].bestWeight).toBeCloseTo(85, 0);
    expect(events.map((e) => [e.sessionId, e.type])).toEqual([["s2", "weight"], ["s2", "e1rm"]]);
    expect(recentPRs([s1, s2, s3], "kg").map((e) => [e.sessionId, e.type])).toEqual([["s2", "weight"]]);
  });

  it("computes volume in the requested unit", () => {
    expect(sessionVolume(s1, "kg")).toBe(1280);
    expect(sessionVolume(s1, "lb")).toBeCloseTo(2822, 0);
  });

  it("returns the latest previous performance for an exercise", () => {
    const prev = previousPerformance([s1, s2, s3], "bench press", "s3");
    expect(prev?.date).toBe("2026-12-08");
    expect(prev?.unit).toBe("lb");
  });
});

describe("units", () => {
  it("converts and parses", () => {
    expect(convertWeight(100, "kg", "lb")).toBeCloseTo(220.46, 2);
    expect(convertDistance(10, "km", "mi")).toBeCloseTo(6.214, 3);
    expect(parseDecimal("82,5")).toBe(82.5);
    expect(parseDecimal("abc")).toBeNull();
    expect(parseDecimal("")).toBeNull();
  });
});
