import { expect, test } from "@playwright/test";
import { sampleProgramPdf } from "./make-pdf";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

test("MVP: import PDF → review → schedule → train → finish → next workout → history persists", async ({ page }) => {
  page.on("dialog", (d) => void d.accept());

  // 1. Empty start
  await page.goto("/");
  await expect(page.getByText("Start with your program")).toBeVisible();

  // 2. Upload a workout PDF
  await page.goto("/programs/import");
  await page.getByTestId("pdf-input").setInputFiles({
    name: "hybrid-block.pdf",
    mimeType: "application/pdf",
    buffer: sampleProgramPdf(),
  });

  // 3. Review extracted data
  await expect(page.getByRole("heading", { name: "Review program" })).toBeVisible();
  await expect(page.getByLabel("Program name")).toHaveValue("Hybrid Strength Block");
  await expect(page.getByLabel("Duration (weeks)")).toHaveValue("8");
  await expect(page.getByLabel("Progression instructions")).toHaveValue(/add 2\.5 kg/);
  await expect(page.getByRole("tab", { name: /Week 3.*Deload/ })).toBeVisible();
  await expect(page.getByText("Bench Press", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("3 × 6-8 · RPE 7 · Rest 2-3 min")).toBeVisible();
  // Table rows were read by column
  await expect(page.getByText("Romanian Deadlift")).toBeVisible();
  await expect(page.getByText("3 × 8-10 · RPE 7 · Rest 2 min")).toBeVisible();
  // Nothing invented: missing sets are flagged, unclear text is listed
  await expect(page.getByText("Lines we couldn't classify (1)")).toBeVisible();
  await expect(page.getByText(/Stay tall and brace/)).toBeVisible();
  await page.getByRole("button", { name: "Dismiss" }).click();
  await page.getByRole("button", { name: /Face Pull/ }).click();
  await expect(page.getByText("Sets not found")).toBeVisible();
  await page.getByLabel("Sets", { exact: true }).fill("3");
  await page.getByRole("button", { name: "Looks right" }).click();
  await page.getByRole("button", { name: "Import" }).click();

  // 4. Generate the calendar (start today; make sure today is a gym day)
  await expect(page.getByRole("heading", { name: "Schedule this program" })).toBeVisible();
  const today = new Date();
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  await page.getByLabel("Start date").fill(iso);
  const todayChip = page.getByRole("group", { name: "Gym days" }).getByRole("button", { name: WEEKDAYS[(today.getDay() + 6) % 7] });
  if ((await todayChip.getAttribute("aria-pressed")) !== "true") await todayChip.click();
  await expect(page.getByText(/^5 workouts · ends/)).toBeVisible(); // weeks 1-2 have two workouts, deload week one
  await page.getByRole("button", { name: "Create calendar" }).click();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.getByRole("button", { name: /Day 1 - Upper/ }).first()).toBeVisible();

  // 5. Start today's workout from the dashboard
  await page.goto("/");
  await expect(page.getByText("Day 1 - Upper").first()).toBeVisible();
  await page.getByRole("link", { name: "Start workout" }).click();
  await expect(page).toHaveURL(/\/workout\//);
  await expect(page.getByText("0/9 sets")).toBeVisible();

  // 6. Track sets, weights and reps
  await page.getByLabel("Set 1 weight").first().fill("60");
  await page.getByLabel("Set 1 reps").first().fill("8");
  await page.getByLabel("Set 1 RPE").first().fill("7");
  await page.getByRole("button", { name: "Complete set 1" }).first().click();
  await expect(page.getByText("1/9 sets")).toBeVisible();
  await expect(page.getByRole("timer")).toBeVisible();
  await page.getByRole("button", { name: "Stop timer" }).click();

  // Refreshing does not lose the active session
  await page.waitForTimeout(300);
  await page.reload();
  await expect(page.getByText("1/9 sets")).toBeVisible();
  await expect(page.getByLabel("Set 1 weight").first()).toHaveValue("60");

  await page.getByLabel("Set 2 weight").first().fill("62.5");
  await page.getByLabel("Set 2 reps").first().fill("7");
  await page.getByRole("button", { name: "Complete set 2" }).first().click();
  await page.getByRole("button", { name: "Stop timer" }).click();

  // 7. Finish → summary → next workout shown automatically
  await page.getByRole("button", { name: "Finish workout" }).click();
  await expect(page.getByRole("heading", { name: "Workout complete" })).toBeVisible();
  await expect(page.getByText("2/9")).toBeVisible();
  await expect(page.getByText("918 kg")).toBeVisible(); // 60×8 + 62.5×7 = 917.5, rounded
  // The next scheduled session (a run or Day 2, depending on today's weekday) is shown automatically.
  await expect(page.getByText("Up next")).toBeVisible();
  await expect(page.getByText(/Day 2 - Lower|Run|Pilates/).first()).toBeVisible();

  // 8. History persists across a full reload
  await page.goto("/progress");
  await page.reload();
  await expect(page.getByRole("link", { name: /Day 1 - Upper/ })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("link", { name: "View summary" })).toBeVisible();
});
