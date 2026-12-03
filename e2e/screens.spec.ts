import { expect, test } from "@playwright/test";
import { sampleProgramPdf } from "./make-pdf";

// Visual check helper: `SCREENSHOT_DIR=<dir> npx playwright test screens` saves each main screen
// in light and dark mode. Skipped in normal runs.
const dir = process.env.SCREENSHOT_DIR;
test.skip(!dir, "set SCREENSHOT_DIR to capture screenshots");

test("capture main screens", async ({ page }) => {
  test.setTimeout(240_000);
  page.on("dialog", (d) => void d.accept());
  await page.goto("/programs/import");
  await page.getByTestId("pdf-input").setInputFiles({ name: "p.pdf", mimeType: "application/pdf", buffer: sampleProgramPdf() });
  await page.getByRole("heading", { name: "Review program" }).waitFor();
  await page.screenshot({ path: `${dir}/1-review.png`, fullPage: true });
  await page.getByRole("button", { name: "Import" }).click();
  await page.getByRole("heading", { name: "Schedule this program" }).waitFor();
  const t = new Date();
  // Start two weeks ago so there's history and a missed-workout banner to look at.
  const past = new Date(t.getTime() - 14 * 864e5);
  const pastIso = `${past.getFullYear()}-${String(past.getMonth() + 1).padStart(2, "0")}-${String(past.getDate()).padStart(2, "0")}`;
  await page.getByLabel("Start date").fill(pastIso);
  for (const d of ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]) {
    const chip = page.getByRole("group", { name: "Gym days" }).getByRole("button", { name: d });
    if ((await chip.getAttribute("aria-pressed")) !== "true") await chip.click();
  }
  await page.screenshot({ path: `${dir}/2-schedule.png`, fullPage: true });
  await page.getByRole("button", { name: "Create calendar" }).click();
  await page.waitForURL(/calendar/);

  // Log a few past workouts by catching up and completing sessions.
  for (let i = 0; i < 3; i++) {
    await page.goto("/calendar");
    if (i === 0) {
      await page.getByRole("button", { name: "Catch up" }).click();
      await page.waitForTimeout(300);
    }
    // Next upcoming strength workout (may be on a later day) → start it from the action sheet.
    await page.getByRole("button", { name: /Day \d.*(Today|Upcoming)/ }).first().click();
    await page.getByRole("link", { name: /Start workout|Resume workout/ }).first().click();
    await page.waitForURL(/\/workout\//);
    await page.getByLabel(/Set \d+ weight/).first().waitFor();
    const weights = page.getByLabel(/Set \d+ weight/);
    const n = await weights.count();
    for (let k = 0; k < n; k++) {
      await weights.nth(k).fill(String(60 + i * 2.5 + (k % 3) * 2.5));
      await page.getByLabel(/Set \d+ reps/).nth(k).fill("6");
    }
    if (i === 2) {
      await page.getByRole("button", { name: /Complete set 1/ }).first().click();
      await page.screenshot({ path: `${dir}/4-workout.png` });
      await page.getByRole("button", { name: "Stop timer" }).click();
    }
    while ((await page.getByRole("button", { name: /^Complete set/ }).count()) > 0) {
      await page.getByRole("button", { name: /^Complete set/ }).first().click();
      await page.getByRole("button", { name: "Stop timer" }).click();
    }
    await page.getByRole("button", { name: "Finish workout" }).click();
    await page.getByRole("heading", { name: "Workout complete" }).waitFor();
    if (i === 2) await page.screenshot({ path: `${dir}/5-summary.png`, fullPage: true });
  }
  await page.goto("/progress");
  // No page may be wider than the phone screen.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBe(0);
  await page.getByRole("button", { name: "Log run" }).click();
  await page.getByLabel(/Distance/).fill("5.2");
  await page.getByRole("button", { name: "Save run" }).click();
  await page.getByRole("textbox", { name: "Weight (kg)" }).fill("78.4");
  await page.getByLabel("Add body weight").click();

  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((th) => localStorage.setItem("ht:theme", th), theme);
    await page.emulateMedia({ colorScheme: theme });
    for (const [name, url] of [["3-home", "/"], ["6-calendar", "/calendar"], ["7-progress", "/progress"], ["8-profile", "/profile"]] as const) {
      await page.goto(url);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${dir}/${name}-${theme}.png`, fullPage: true });
    }
  }
});
