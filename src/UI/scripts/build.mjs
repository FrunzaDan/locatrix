// The production build (`npm run build`): `ng build`, then scripts/finish-build.mjs, while holding the dist write lock
// (ADR-0072). The lock is `dist/.build-lock` with this process's id; the e2e config refuses to start while a live
// process holds it, so no test reads a half-written dist (wave 21: 404s in analytics-gallery). The build refuses in
// turn while an e2e run reads dist (`dist/.e2e-running`, written by e2e/playwright.config.ts). A lock whose process
// is gone is stale and ignored. Arguments go to `ng build`.
//   node scripts/build.mjs [ng build options…]
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILD_LOCK, E2E_RUNNING, liveHolder } from './dist-lock.mjs';

const uiDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const lock = join(uiDir, BUILD_LOCK);

const reader = liveHolder(join(uiDir, E2E_RUNNING));
if (reader) {
  console.error(
    `build: an e2e run (process ${reader}) is reading dist/; build after it ends (or stop it).`,
  );
  process.exit(1);
}
const writer = liveHolder(lock);
if (writer) {
  console.error(`build: another build (process ${writer}) is writing dist/.`);
  process.exit(1);
}

mkdirSync(dirname(lock), { recursive: true });
writeFileSync(lock, String(process.pid));
const removeLock = () => rmSync(lock, { force: true });
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    removeLock();
    process.exit(130);
  });
}
let status = 1;
try {
  const run = (command, args) =>
    spawnSync(command, args, { cwd: uiDir, stdio: 'inherit' }).status ?? 1;
  status = run(join(uiDir, 'node_modules', '.bin', 'ng'), ['build', ...process.argv.slice(2)]);
  if (status === 0) {
    status = run(process.execPath, [join(uiDir, 'scripts', 'finish-build.mjs')]);
  }
} finally {
  removeLock();
}
process.exit(status);
