import { defineConfig } from 'vitest/config';

// Every test runs its own in-process Postgres, which can take several seconds on a busy machine.
export default defineConfig({ test: { testTimeout: 20_000 } });
