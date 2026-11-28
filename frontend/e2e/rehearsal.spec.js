import { test, expect } from "@playwright/test";
import { newWorkspace, WORKSPACE_KEY } from "../src/draft.js";

test("restore validates, confirms, and persists a local workspace", async ({ page }) => {
  await page.goto("/");
  const input = page.getByLabel("Restore workspace JSON");
  const upload = (content) => input.setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(content) });
  await upload("{");
  await expect(page.getByRole("status")).toContainText("Invalid JSON");
  await upload(JSON.stringify({ version: 99 }));
  await expect(page.getByRole("status")).toContainText("Invalid or unsupported");
  await upload(" ".repeat(1048577));
  await expect(page.getByRole("status")).toContainText("1 MiB limit");
  const restored = newWorkspace();
  restored.scenarios[0].series.blueName = "Restored team";
  page.once("dialog", (dialog) => dialog.dismiss());
  await upload(JSON.stringify(restored));
  expect(await page.evaluate((key) => localStorage.getItem(key), WORKSPACE_KEY)).toBeNull();
  page.once("dialog", (dialog) => dialog.accept());
  await upload(JSON.stringify(restored));
  await expect(page.getByRole("status")).toContainText("restored locally");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key))?.scenarios[0].series.blueName, WORKSPACE_KEY)).toBe("Restored team");
  await page.reload();
  await expect(page.getByText("Restored team", { exact: false }).first()).toBeVisible();
});

test.beforeEach(async ({ page }) => {
  await page.route("https://ddragon.leagueoflegends.com/**", (route) => route.abort());
});

test("rehearsal, branch, comparison, reload and report", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try fictional demo" }).click();
  await page.getByRole("button", { name: "Open draft room" }).click();
  for (let i = 0; i < 20; i++) {
    await page.locator(".draft-board button[title]:enabled").filter({ has: page.locator("img, .grid-portrait-fallback") }).first().click();
  }
  await expect(page.getByText("Draft complete", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Blue", exact: true }).click();
  await page.getByRole("button", { name: "+ Game 2" }).click();
  await expect(page.getByText(/champions locked from earlier games/)).toBeVisible();
  await page.getByRole("button", { name: /Game 1/ }).click();
  await page.getByRole("button", { name: /Branch from Game 1/ }).click();
  await page.getByLabel("Undo last draft turn").click();
  await page.locator(".draft-board button[title]:enabled").filter({ has: page.locator("img, .grid-portrait-fallback") }).last().click();
  await page.getByRole("button", { name: "Red", exact: true }).click();
  await page.getByRole("button", { name: "+ Game 2" }).click();
  await page.getByRole("button", { name: "Compare scenarios" }).click();
  await expect(page.getByRole("heading", { name: "Compare scenarios" })).toBeVisible();
  await expect(page.getByText(/Game 1, red, turn 20:/)).toBeVisible();
  await page.getByRole("button", { name: "Back to draft" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: /Branch from Game 2/ })).toBeVisible();
  await page.getByRole("button", { name: /Report/ }).click();
  await expect(page.getByRole("heading", { name: "Coach Report" })).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".report-content")).toBeVisible();
  expect((await page.pdf()).length).toBeGreaterThan(1000);
});

test("narrow layout and keyboard access", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Export current draft" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Restore workspace JSON")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Try fictional demo" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Open draft room" }).click();
  await expect(page.getByLabel("Search champions")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
});