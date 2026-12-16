import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(process.cwd(), "web/src") },
  },
  test: {
    environment: "node",
    include: ["server/src/**/*.test.ts", "web/src/**/*.test.ts"],
    reporters: "default",
  },
});
