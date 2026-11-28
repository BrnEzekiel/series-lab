import { test, expect } from "@playwright/test";
import { newWorkspace, WORKSPACE_KEY } from "../src/draft.js";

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

test("requests a reset without requiring a password and reports failures safely", async ({ page }) => {
  let requests = 0;
  await page.route("https://cloud.example.test/**", async (route) => {
    if (route.request().url().includes("/auth/v1/recover")) {
      requests++;
      expect(route.request().postDataJSON().email).toBe("coach@example.test");
      expect(new URL(route.request().url()).searchParams.get("redirect_to")).toBe("http://127.0.0.1:32789/");
      return route.fulfill(requests === 1 ? { json: {} } : { status: 429, json: { msg: "secret backend detail" } });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill("coach@example.test");
  await page.getByRole("button", { name: "Send reset email" }).click();
  await expect(page.getByRole("status")).toContainText("If an account exists");
  await page.getByRole("button", { name: "Send reset email" }).click();
  await expect(page.getByRole("status")).toContainText("If an account exists");
  await expect(page.getByRole("status")).not.toContainText("secret backend detail");
});

test("recovery link requires matching passwords and updates the recovery session", async ({ page }) => {
  let updates = 0;
  await page.route("https://cloud.example.test/**", async (route) => {
    if (route.request().url().includes("/auth/v1/user")) {
      if (route.request().method() === "PUT") {
        updates++;
        expect(route.request().postDataJSON().password).toBe("new-password");
        return route.fulfill(updates === 1 ? { status: 422, json: { msg: "private detail" } } : { json: { id: "user-1", email: "coach@example.test" } });
      }
      return route.fulfill({ json: { id: "user-1", email: "coach@example.test" } });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/#access_token=recovery-token&refresh_token=recovery-refresh&expires_in=3600&token_type=bearer&type=recovery");
  await expect(page.getByRole("heading", { name: "Set a new password" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Set a new password" })).toBeVisible();
  await page.getByLabel("New password", { exact: true }).fill("new-password");
  await page.getByLabel("Confirm new password").fill("different");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByRole("status")).toContainText("do not match");
  expect(updates).toBe(0);
  await page.getByLabel("Confirm new password").fill("new-password");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByRole("status")).toContainText("Could not update");
  await expect(page.getByRole("status")).not.toContainText("private detail");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByRole("status")).toContainText("Password updated");
  await expect(page.getByRole("heading", { name: "Set a new password" })).toBeHidden();
  expect(page.url()).not.toContain("recovery-token");
});

test("expired recovery links show a safe error and remove URL details", async ({ page }) => {
  await page.goto("/#error=access_denied&error_code=otp_expired&error_description=private-detail");
  await expect(page.getByRole("status")).toContainText("link is invalid or expired");
  expect(page.url()).not.toContain("private-detail");
  await expect(page.getByRole("heading", { name: "Set a new password" })).toBeHidden();
});

test("cancel recovery signs out only this session and retains the draft", async ({ page }) => {
  let scope;
  const workspace = newWorkspace();
  workspace.scenarios[0].series.blueName = "Recovery draft";
  await page.addInitScript(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), { key: WORKSPACE_KEY, data: workspace });
  await page.route("https://cloud.example.test/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/auth/v1/user") return route.fulfill({ json: { id: "user-1", email: "coach@example.test" } });
    if (url.pathname === "/auth/v1/logout") { scope = url.searchParams.get("scope"); return route.fulfill({ json: {} }); }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/#access_token=recovery-token&refresh_token=recovery-refresh&expires_in=3600&token_type=bearer&type=recovery");
  await expect(page.getByRole("heading", { name: "Set a new password" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel and sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  expect(scope).toBe("local");
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).scenarios[0].series.blueName, WORKSPACE_KEY)).toBe("Recovery draft");
});

test("authentication errors never echo a password", async ({ page }) => {
  await page.route("https://cloud.example.test/**", (route) => route.fulfill({ status: 400, json: { msg: "secret-password" } }));
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill("coach@example.test");
  await page.getByLabel("Password", { exact: true }).fill("secret-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("status")).not.toContainText("secret-password");
  await expect(page.getByRole("status")).toContainText("Could not sign in");
});