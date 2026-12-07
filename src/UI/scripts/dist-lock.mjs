// The dist write lock (ADR-0072): markers under dist/ holding a process id. scripts/build.mjs writes BUILD_LOCK while
// it writes dist/; e2e/playwright.config.ts writes E2E_RUNNING while a run reads it (and checks BUILD_LOCK the same
// way, inline, as the config cannot import this module). Paths are relative to src/UI.
import { existsSync, readFileSync, rmSync } from 'node:fs';

export const BUILD_LOCK = 'dist/.build-lock';
export const E2E_RUNNING = 'dist/.e2e-running';

/** The process id in a marker file when that process still runs; a stale marker is removed. */
export function liveHolder(file) {
  if (!existsSync(file)) {
    return null;
  }
  const pid = Number(readFileSync(file, 'utf8').trim());
  if (Number.isInteger(pid) && pid > 0 && pid !== process.pid) {
    try {
      process.kill(pid, 0);
      return pid;
    } catch (error) {
      if (error.code === 'EPERM') {
        return pid;
      }
    }
  }
  rmSync(file, { force: true });
  return null;
}
