import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  workers: 1,
  timeout: 60000,
  use: {
    viewport: { width: 1400, height: 1040 },
    launchOptions: { executablePath: process.env.CHROME_BIN || undefined },
  },
});
