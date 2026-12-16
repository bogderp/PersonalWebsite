/// <reference types="vitest/config" />
import { getViteConfig } from "astro/config";

// Units use injected time, so the timeout only catches a hang; 5 s failed heavy formation builds on a busy machine.
export default getViteConfig({ test: { include: ["tests/unit/**/*.test.ts"], testTimeout: 60_000 } });
