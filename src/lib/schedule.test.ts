import { describe, expect, it } from "vitest";
import {
  displayStatus,
  generateProgramSchedule,
  generateTemplateActivities,
  missedProgramEntries,
  nextUpcoming,
  postponeEntry,
  programProgress,
  rebaseProgram,
  ScheduleError,
} from "./schedule";
import { DEFAULT_TEMPLATE, gymDaysFromTemplate, type ProgramWorkout, type ScheduleEntry } from "./types";
import { weekdayIndex } from "./dates";

function workouts(weeks: number, perWeek: number): ProgramWorkout[] {
  const out: ProgramWorkout[] = [];
  for (let w = 1; w <= weeks; w++)
    for (let d = 1; d <= perWeek; d++)
      out.push({ id: `w${w}d${d}`, weekNumber: w, order: d, name: `W${w} D${d}`, notes: null, exercises: [], flags: [] });
  return out;
}

// The user's template: strength on Mon, Wed, Fri, Sat.
const GYM = gymDaysFromTemplate(DEFAULT_TEMPLATE);

describe("gymDaysFromTemplate", () => {
  it("reads strength days from the default hybrid week", () => {
    expect(GYM).toEqual([0, 2, 4, 5]);
  });
});

describe("generateProgramSchedule", () => {
  it("places each program week on its calendar week's gym days", () => {
    const e = generateProgramSchedule({ id: "p", workouts: workouts(2, 4) }, "2026-12-07", GYM); // Monday
    expect(e.map((x) => x.date)).toEqual([
      "2026-12-07", "2026-12-09", "2026-12-11", "2026-12-12",
      "2026-12-14", "2026-12-16", "2026-12-18", "2026-12-19",
    ]);
    expect(e.map((x) => x.sequence)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(e.every((x) => x.kind === "strength" && x.status === "scheduled")).toBe(true);
  });

  it("keeps weeks aligned when the program has fewer workouts than gym days", () => {
    const e = generateProgramSchedule({ id: "p", workouts: workouts(2, 3) }, "2026-12-07", GYM);
    expect(e.map((x) => x.date)).toEqual([
      "2026-12-07", "2026-12-09", "2026-12-11",
      "2026-12-14", "2026-12-16", "2026-12-18",
    ]);
  });

  it("spills a mid-week start into the next week and shifts later weeks without overlap", () => {
    const e = generateProgramSchedule({ id: "p", workouts: workouts(2, 4) }, "2026-12-10", GYM); // Thursday
    expect(e.map((x) => x.date)).toEqual([
      "2026-12-11", "2026-12-12", "2026-12-14", "2026-12-16", // week 1 spills into the next week
      "2026-12-21", "2026-12-23", "2026-12-25", "2026-12-26", // week 2 starts the Monday after
    ]);
  });

  it("preserves program order across weeks even if workouts are given out of order", () => {
    const w = workouts(2, 2).reverse();
    const e = generateProgramSchedule({ id: "p", workouts: w }, "2026-12-07", GYM);
    expect(e.map((x) => x.workoutId)).toEqual(["w1d1", "w1d2", "w2d1", "w2d2"]);
  });

  it("only uses selected gym days", () => {
    const e = generateProgramSchedule({ id: "p", workouts: workouts(3, 2) }, "2026-12-01", [1, 3]);
    expect(e.every((x) => [1, 3].includes(weekdayIndex(x.date)))).toBe(true);
  });

  it("rejects empty gym days", () => {
    expect(() => generateProgramSchedule({ id: "p", workouts: workouts(1, 1) }, "2026-12-07", [])).toThrow(ScheduleError);
  });
});

describe("generateTemplateActivities", () => {
  it("creates runs, optional Pilates and rest days but no strength entries", () => {
    const e = generateTemplateActivities(DEFAULT_TEMPLATE, "2026-12-07", "2026-12-13");
    const summary = e.map((x) => `${x.date}:${x.kind}${x.optional ? "?" : ""}`);
    expect(summary).toEqual([
      "2026-12-08:run",
      "2026-12-10:rest",
      "2026-12-11:run",
      "2026-12-12:pilates?",
      "2026-12-13:run",
    ]);
  });
});

function scheduled(dates: string[]): ScheduleEntry[] {
  return dates.map((date, i) => ({
    id: `e${i}`, programId: "p", workoutId: `w${i}`, sequence: i, date, originalDate: date, kind: "strength",
    title: `W${i}`, optional: false, status: "scheduled", sessionId: null, notes: null,
  }));
}

describe("postponeEntry", () => {
  it("shifts the workout and every later one by one slot, keeping order", () => {
    const entries = scheduled(["2026-12-07", "2026-12-09", "2026-12-11", "2026-12-12"]);
    const changed = postponeEntry(entries, "e1", GYM);
    expect(changed.map((c) => [c.id, c.date])).toEqual([
      ["e1", "2026-12-11"],
      ["e2", "2026-12-12"],
      ["e3", "2026-12-14"],
    ]);
  });

  it("does not move completed or skipped workouts", () => {
    const entries = scheduled(["2026-12-07", "2026-12-09", "2026-12-11"]);
    entries[2].status = "skipped";
    const changed = postponeEntry(entries, "e0", GYM);
    expect(changed.map((c) => [c.id, c.date])).toEqual([
      ["e0", "2026-12-09"],
      ["e1", "2026-12-11"],
    ]);
  });
});

describe("rebaseProgram", () => {
  it("moves missed and remaining workouts onto gym days from a date, in order", () => {
    const entries = scheduled(["2026-12-07", "2026-12-09", "2026-12-11"]);
    entries[0].status = "completed";
    const changed = rebaseProgram(entries, "p", "2026-12-10", GYM);
    expect(changed.map((c) => [c.id, c.date])).toEqual([
      ["e1", "2026-12-11"],
      ["e2", "2026-12-12"],
    ]);
  });
});

describe("status helpers", () => {
  const entries = scheduled(["2026-12-07", "2026-12-09", "2026-12-11"]);
  it("derives missed, today and upcoming", () => {
    expect(displayStatus(entries[0], "2026-12-09")).toBe("missed");
    expect(displayStatus(entries[1], "2026-12-09")).toBe("today");
    expect(displayStatus(entries[2], "2026-12-09")).toBe("scheduled");
    expect(missedProgramEntries(entries, "2026-12-09").map((e) => e.id)).toEqual(["e0"]);
    expect(nextUpcoming(entries, "2026-12-09")?.id).toBe("e2");
  });

  it("computes program progress and current week", () => {
    const w = workouts(2, 2);
    const e = generateProgramSchedule({ id: "p", workouts: w }, "2026-12-07", GYM);
    e[0].status = "completed";
    e[1].status = "completed";
    const p = programProgress({ id: "p", workouts: w }, e, "2026-12-12");
    expect(p).toMatchObject({ total: 4, completed: 2, percent: 50, currentWeek: 2, totalWeeks: 2 });
  });
});
