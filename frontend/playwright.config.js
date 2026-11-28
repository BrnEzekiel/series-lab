import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  use: { browserName: "chromium" },
  projects: [
    { name: "local", testMatch: "rehearsal.spec.js", use: { baseURL: "http://127.0.0.1:31761" } },
    { name: "cloud", testMatch: "cloud.spec.js", use: { baseURL: "http://127.0.0.1:32789" } },
  ],
  webServer: [
    { command: "npm run dev -- --host 127.0.0.1 --port 31761 --strictPort", url: "http://127.0.0.1:31761", reuseExistingServer: false, env: { VITE_SUPABASE_URL: "", VITE_SUPABASE_ANON_KEY: "" } },
    { command: "npm run dev -- --host 127.0.0.1 --port 32789 --strictPort", url: "http://127.0.0.1:32789", reuseExistingServer: false, env: { VITE_SUPABASE_URL: "https://cloud.example.test", VITE_SUPABASE_ANON_KEY: "test-public-key" } },
  ],
});