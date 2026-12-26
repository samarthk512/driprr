import path from "node:path";
import { defineConfig } from "vitest/config";

const alias = {
  "@": path.resolve(import.meta.dirname, "src"),
  // `server-only` throws outside a React server bundle, so tests use an empty module.
  "server-only": path.resolve(import.meta.dirname, "tests/stubs/empty.ts"),
};

export default defineConfig({
  test: {
    projects: [
      // Fast, no network, no database.
      { resolve: { alias }, test: { name: "unit", include: ["src/**/*.test.ts"] } },
      // Needs `npx supabase start`.
      { resolve: { alias }, test: { name: "db", include: ["tests/db/**/*.test.ts"], testTimeout: 20_000 } },
    ],
  },
});
