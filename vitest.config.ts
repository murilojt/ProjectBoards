import { defineConfig } from "vitest/config";
import path from "node:path";
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: { include: ["tests/unit/**/*.test.ts"], fileParallelism: false, globalSetup: ["./tests/setup-db.ts"], setupFiles: ["dotenv/config", "./tests/use-test-db.ts"] },
});
