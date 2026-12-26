import { defineConfig, devices } from "@playwright/test";

const PORT = 3000; // The local Supabase stack only allows sign-in redirects to this port.

/** Needs `npx supabase start` and a production build. Set E2E_VISION=gemini or E2E_WEATHER=open-meteo for the real services. */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: "list",
  use: { ...devices["Pixel 7"], baseURL: `http://127.0.0.1:${PORT}` },
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://127.0.0.1:${PORT}/sign-in`,
    env: {
      VISION_PROVIDER: process.env.E2E_VISION ?? "mock",
      MODEL_PROVIDER: "mock",
      MODEL_LIMIT: "1000000",
      WEATHER_PROVIDER: process.env.E2E_WEATHER ?? "mock",
    },
  },
});
