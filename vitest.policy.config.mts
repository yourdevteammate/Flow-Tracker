import { defineConfig } from "vitest/config";
import path from "node:path";
export default defineConfig({
  resolve: { alias: { "@": path.resolve(process.cwd(), "src") } },
  test: { include: ["src/lib/integrations/policy.test.ts"], environment: "node" },
});
