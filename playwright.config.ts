import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  workers: 1,
  use: { launchOptions: { executablePath: process.env.CHROMIUM_PATH }, baseURL: "http://localhost:3100", locale: "pt-BR" },
  webServer: { command: "npx next start -p 3100", url: "http://localhost:3100/entrar", reuseExistingServer: true, timeout: 60_000 },
});
