import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // jsdom gives us DOM globals for the popup-adjacent code and a WHATWG URL;
    // the pure logic tests run fine under it too.
    environment: "jsdom",
    include: ["test/**/*.test.ts"],
    globals: false,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.json"],
    },
  },
});
