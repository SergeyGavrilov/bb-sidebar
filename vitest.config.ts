import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    environment: "jsdom",
    globalSetup: ["@get-bb/plugin-sdk/testing/vitest-global-setup"],
  },
});
