import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    env: {
      DATABASE_QUERY_TIMEOUT_MS: "15000",
      STORAGE_LOCAL_DIRECTORY: "test-results/blueprint-redaction-storage",
    },
    include: [
      "apps/worker/test/safe-logger.test.ts",
      "apps/worker/test/blueprint-worker.integration.test.ts",
    ],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    passWithNoTests: false,
    restoreMocks: true,
  },
});
