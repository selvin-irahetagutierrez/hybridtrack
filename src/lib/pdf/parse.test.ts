import { describe, expect, it } from "vitest";
import { plainTextToLines, itemsToLines } from "./lines";
import { FLAG, parseExerciseText, parseProgram, restToSeconds } from "./parse";

const lines = (s: string) => plainTextToLines(s.replace(/^\n/, ""));

describe("parseExerciseText", () => {
  it("reads sets x reps, RPE and rest", () => {
    expect(parseExerciseText("Back Squat 4 x 6-8 @ RPE 8, rest 2-3 min")).toMatchObject({
      name: "Back Squat", sets: 4, reps: "6-8", rpe: "8", rest: "2-3 min", restSeconds: 120, flags: [],
    });
  });

  it("reads 'sets of' phrasing, RIR and per-side notes", () => {
    expect(parseExerciseText("1. Bulgarian Split Squat - 3 sets of 10 reps each leg, 2 RIR, rest 90s")).toMatchObject({
      name: "Bulgarian Split Squat", sets: 3, reps: "10", rir: "2", restSeconds: 90, notes: "each leg",
    });
  });

  it("does not mistake the rep count for RIR", () => {
    expect(parseExerciseText("Barbell Row 3 x 8 RIR 1, rest 90s")).toMatchObject({ sets: 3, reps: "8", rir: "1", restSeconds: 90 });
    expect(parseExerciseText("Barbell Row 3 x 8, 2 RIR")).toMatchObject({ sets: 3, reps: "8", rir: "2" });
    expect(parseExerciseText("Pull-up 4 x 6-8 RIR 1-2")).toMatchObject({ reps: "6-8", rir: "1-2" });
  });

  it("handles AMRAP, time-based reps and the × sign", () => {
    expect(parseExerciseText("Push-ups 3×AMRAP")).toMatchObject({ name: "Push-ups", sets: 3, reps: "AMRAP" });
    expect(parseExerciseText("Plank 3 x 45s")).toMatchObject({ name: "Plank", sets: 3, reps: "45s" });
  });

  it("flags missing sets instead of inventing them", () => {
    const f = parseExerciseText("Face Pull 15-20 reps")!;
    expect(f).toMatchObject({ name: "Face Pull", sets: null, reps: "15-20" });
    expect(f.flags).toContain(FLAG.setsMissing);
  });

  it("flags a rest value without a unit", () => {
    const f = parseExerciseText("Bench Press 3x5 rest 3")!;
    expect(f.restSeconds).toBeNull();
    expect(f.flags).toContain(FLAG.restUnit);
  });

  it("does not treat a percentage after @ as RPE", () => {
    expect(parseExerciseText("Deadlift 5x3 @ 80%")?.rpe).toBeNull();
  });

  it("returns null for lines with no prescription", () => {
    expect(parseExerciseText("Warm up thoroughly before lifting")).toBeNull();
  });

  it("converts rest units", () => {
    expect(restToSeconds("2", "min")).toBe(120);
    expect(restToSeconds("90", "s")).toBe(90);
    expect(restToSeconds("3", undefined)).toBeNull();
  });
});

describe("parseProgram", () => {
  const sample = lines(`
Hybrid Strength Block
8-Week Program
Progression: add 2.5 kg to main lifts each week when all reps are completed.
Week 1
Day 1 - Upper
Bench Press 4 x 6-8 @ RPE 7, rest 2-3 min
Notes: pause on chest
Barbell Row 4 x 8 RIR 2
Face Pull 15-20 reps
Day 2 - Lower
Back Squat 4x5 RPE 8 rest 3 min
Romanian Deadlift
3 x 10
Hang on, this line is a random sentence that should not be guessed.
Week 2
Day 1 - Upper
Bench Press 4 x 5-7 @ RPE 8
Day 2: Rest
Week 3 - Deload
Day 1 - Upper
Bench Press 3 x 5 @ RPE 6
`);

  const p = parseProgram(sample);

  it("finds program name and duration", () => {
    expect(p.name).toBe("Hybrid Strength Block");
    expect(p.durationWeeks).toBe(8);
  });

  it("keeps the week structure and differences between weeks", () => {
    expect(p.weeks.map((w) => [w.weekNumber, w.isDeload])).toEqual([[1, false], [2, false], [3, true]]);
    const bench = p.workouts
      .filter((w) => w.name === "Day 1 - Upper")
      .map((w) => [w.weekNumber, w.exercises[0].sets, w.exercises[0].reps, w.exercises[0].rpe]);
    expect(bench).toEqual([[1, 4, "6-8", "7"], [2, 4, "5-7", "8"], [3, 3, "5", "6"]]);
  });

  it("extracts exercises, notes and merges a name line with the sets line below it", () => {
    const upper = p.workouts.find((w) => w.weekNumber === 1 && w.order === 1)!;
    expect(upper.exercises.map((e) => e.name)).toEqual(["Bench Press", "Barbell Row", "Face Pull"]);
    expect(upper.exercises[0].notes).toBe("pause on chest");
    expect(upper.exercises[2].flags).toContain(FLAG.setsMissing);
    const lower = p.workouts.find((w) => w.weekNumber === 1 && w.order === 2)!;
    expect(lower.exercises.map((e) => [e.name, e.sets, e.reps])).toEqual([
      ["Back Squat", 4, "5"],
      ["Romanian Deadlift", 3, "10"],
    ]);
  });

  it("does not turn rest days into workouts", () => {
    expect(p.workouts.filter((w) => w.weekNumber === 2)).toHaveLength(1);
  });

  it("captures progression instructions and reports unclassified lines instead of guessing", () => {
    expect(p.progressionNotes[0]).toMatch(/add 2\.5 kg/);
    expect(p.unrecognized.map((u) => u.text)).toContain(
      "Hang on, this line is a random sentence that should not be guessed.",
    );
    expect(p.warnings.join(" ")).toMatch(/8 weeks, but workouts were found for 3/);
  });

  it("reads tables with a header row", () => {
    const t = parseProgram(
      lines(`
Program A
Week 1
Day 1 Push
Exercise\tSets\tReps\tRPE\tRest\tNotes
Incline DB Press\t3\t8-10\t8\t90s\tSlow eccentric
Cable Fly\t2\t12-15\t-\t60s\t-
`),
    );
    expect(t.workouts[0].exercises).toMatchObject([
      { name: "Incline DB Press", sets: 3, reps: "8-10", rpe: "8", restSeconds: 90, notes: "Slow eccentric", flags: [] },
      { name: "Cable Fly", sets: 2, reps: "12-15", rpe: null, restSeconds: 60, notes: null, flags: [] },
    ]);
  });

  it("duplicates workouts listed for a range of weeks and says so", () => {
    const r = parseProgram(lines(`
Block
Weeks 1-3
Day 1 Full Body
Squat 3x5
`));
    expect(r.workouts.map((w) => w.weekNumber)).toEqual([1, 2, 3]);
    expect(r.workouts[1].notes).toMatch(/weeks 1–3/);
    expect(new Set(r.workouts.map((w) => w.exercises[0].id)).size).toBe(3);
  });

  it("warns when there are no week headings and names implicit workouts as flagged", () => {
    const r = parseProgram(lines(`
My Plan
Squat 3x5
Bench 3x5
`));
    expect(r.workouts).toHaveLength(1);
    expect(r.workouts[0].flags).toContain(FLAG.workoutNameMissing);
    expect(r.warnings.join(" ")).toMatch(/No week headings/);
  });

  it("reports that nothing was found for unreadable text", () => {
    const r = parseProgram(lines("lorem ipsum\ndolor sit amet"));
    expect(r.workouts).toHaveLength(0);
    expect(r.warnings.join(" ")).toMatch(/No workouts could be detected/);
  });
});

describe("itemsToLines", () => {
  it("groups items on the same baseline and splits wide gaps into cells", () => {
    const item = (str: string, x: number, y: number, width: number) => ({ str, x, y, width, height: 10, fontSize: 10 });
    const out = itemsToLines([
      [
        item("Squat", 50, 700, 30),
        item("3", 200, 700.5, 6),
        item("Week", 50, 740, 25),
        item("1", 78, 740, 6),
        item("5", 260, 700, 6),
      ],
    ]);
    expect(out.map((l) => l.cells)).toEqual([["Week 1"], ["Squat", "3", "5"]]);
  });
});
