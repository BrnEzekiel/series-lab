import { test, expect } from "@playwright/test";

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
  await expect(page.getByRole("button", { name: "Try fictional demo" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Open draft room" }).click();
  await expect(page.getByLabel("Search champions")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
});