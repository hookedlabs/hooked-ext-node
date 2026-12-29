import os from 'node:os';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

// In test/, which hooked neither checks nor loads: at the root, its import of vitest would get the
// extension rejected. Paths are from the repository's root.
const ROOT = path.join(import.meta.dirname, '..');
// The hooked these tests run against, as for scripts/check.mjs: a clone of hookedlabs/hooked with
// its dependencies. `@hooked/<path>` names one of its files (`@hooked/server/auth.js`).
const HOOKED = path.resolve(ROOT, process.env.HOOKED_CHECKOUT || '../hooked');
// Folders hooked reads that no test should take from your machine (~/.claude, ~/.pi).
const NOWHERE = path.join(os.tmpdir(), 'hooked-ext-node-test-nowhere');

export default defineConfig({
  root: ROOT,
  resolve: {
    alias: [
      { find: /^@hooked\//, replacement: `${HOOKED}/` },
    ],
  },
  test: {
    include: ['test/**/*.test.mjs'],
    setupFiles: ['test/setup.mjs'],
    env: {
      HOOKED_CHECKOUT: HOOKED,
      HOOKED_PROJECTS_DIR: path.join(NOWHERE, 'projects'),
      HOOKED_PI_SESSIONS_DIR: path.join(NOWHERE, 'pi-sessions'),
      PI_CODING_AGENT_DIR: path.join(NOWHERE, 'pi-agent'),
    },
    // node:sqlite is a native module: loaded as is, never transformed by Vite (as in hooked).
    server: { deps: { external: [/^node:/] } },
  },
});
