import { defineConfig } from "@playwright/test";

const PORT = 4300;

/**
 * End-to-end tests against the dev server in demo mode (fixtures, no agent).
 * Uses the installed Google Chrome (`channel: "chrome"`), so no browser download is needed;
 * GitHub's Ubuntu runners ship Chrome too.
 */
export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env["CI"],
  retries: process.env["CI"] ? 1 : 0,
  reporter: process.env["CI"] ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: "chrome",
    viewport: { width: 1280, height: 800 },
    colorScheme: "dark",
  },
  projects: [
    { name: "e2e", testIgnore: "screenshots.spec.ts" },
    // README images, run on demand: `npm run screenshots -w web`.
    { name: "screenshots", testMatch: "screenshots.spec.ts" },
  ],
  webServer: {
    command: `npm start -- -c demo --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env["CI"],
    timeout: 180_000,
  },
});
