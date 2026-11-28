import { test, expect } from "@playwright/test";
import { newWorkspace } from "../src/draft.js";

test("an ambiguous save keeps the draft and blocks retries until reload", async ({ page }) => {
  await page.route("https://cloud.example.test/**", async (route) => {
    const url = route.request().url();
    if (url.includes("/auth/v1/token")) return route.fulfill({ json: { access_token: "test-token", refresh_token: "test-refresh", expires_in: 3600, token_type: "bearer", user: { id: "user-1", email: "coach@example.test" } } });
    if (url.includes("/rest/v1/workspaces")) return route.fulfill({ json: null });
    if (url.includes("/rest/v1/rpc/save_workspace")) return route.abort("failed");
    return route.fulfill({ status: 404, json: {} });
  });
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/");
  await page.getByLabel("Email").fill("coach@example.test");
  await page.getByLabel("Password").fill("password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Open / reload cloud" }).click();
  await expect(page.getByText("Cloud revision 0")).toBeVisible();
  await page.getByRole("button", { name: "Save cloud" }).click();
  await expect(page.getByRole("status")).toContainText("may have reached the server");
  await expect(page.getByRole("button", { name: "Save cloud" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Export current draft" })).toBeVisible();
  const restored = newWorkspace();
  restored.scenarios[0].series.blueName = "Restored team";
  await page.getByLabel("Restore workspace JSON").setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(restored)) });
  await expect(page.getByRole("status")).toContainText("restored into the editor");
  await expect(page.getByText("unsaved changes")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save cloud" })).toBeDisabled();
});