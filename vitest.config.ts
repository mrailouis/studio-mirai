import { defineConfig } from "vitest/config";
// Image-heavy tests (600 dpi pages, every template × every paper) need more than the 5 s default
// when test files run in parallel.
export default defineConfig({ test: { testTimeout: 60000, hookTimeout: 60000 } });
