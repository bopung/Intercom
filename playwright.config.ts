import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "retain-on-failure",
    launchOptions: {
      args: [
        "--autoplay-policy=no-user-gesture-required",
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
      ],
    },
  },
  webServer: {
    command: "node dist/server/index.js",
    url: "http://127.0.0.1:3100/api/health",
    reuseExistingServer: !process.env.CI,
    env: {
      PORT: "3100",
      DATA_DIR: ".test-data",
      LIVEKIT_PUBLIC_URL: process.env.LIVEKIT_E2E ? "ws://127.0.0.1:7880" : "",
      LIVEKIT_API_KEY: process.env.LIVEKIT_E2E ? "devkey" : "",
      LIVEKIT_API_SECRET: process.env.LIVEKIT_E2E ? "devsecretdevsecretdevsecretdevsecret" : "",
    },
  },
});
