// Which e2e specs a change can affect, for a quick run while working (the full suite still runs in ./build-test.sh).
// Playwright's own --only-changed follows the imports of test files only; these specs never import the app, so it
// would pick nothing for an app change. Instead:
//   changed app file → the files that import it, up to the pages (routes in app.routes.ts) → the specs that open them;
//   the shell, global styles, config, test helpers or data → every spec; a changed spec → itself;
//   a Romanian translation file → i18n.spec.ts. Files outside src/UI do not affect the browser tests.
//   node e2e/affected.mjs [--base <ref>] [--files a,b,…] [--run]
// Changed files: `git diff --name-only <ref>` (default HEAD) plus untracked ones, or --files (paths from the repo root).
// Prints the specs (relative to src/UI), or ALL, or nothing. --run builds nothing: it runs them on the current
// production build, the "desktop" project then the "timing" one (playwright.config.ts), like build-test.sh.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const UI = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = resolve(UI, '../..');
const SRC = join(UI, 'src');
const E2E = join(UI, 'e2e');

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const run = args.includes('--run');

function changedFiles() {
  const listed = option('--files');
  if (listed !== undefined) {
    return listed.split(',').filter(Boolean);
  }
  const git = (...a) =>
    execFileSync('git', a, { cwd: REPO, encoding: 'utf8' }).split('\n').filter(Boolean);
  const base = option('--base') ?? 'HEAD';
  return [
    ...new Set([
      ...git('diff', '--name-only', base),
      ...git('ls-files', '--others', '--exclude-standard'),
    ]),
  ];
}

function walk(dir, keep, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      walk(path, keep, out);
    } else if (keep(path)) {
      out.push(path);
    }
  }
  return out;
}

/** Relative imports of every app source file, reversed: file → the files that import it. */
function importers() {
  const files = walk(SRC, (p) => p.endsWith('.ts') && !p.endsWith('.spec.ts'));
  const reverse = new Map();
  const target = (from, spec) => {
    const base = resolve(dirname(from), spec);
    return [`${base}.ts`, join(base, 'index.ts'), base].find(
      (c) => existsSync(c) && statSync(c).isFile(),
    );
  };
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(/(?:from\s+|import\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const to = target(file, m[1]);
      if (to) {
        if (!reverse.has(to)) reverse.set(to, new Set());
        reverse.get(to).add(file);
      }
    }
  }
  return reverse;
}

/** Route component file → the route's first path segment ("places" for places/:id). */
function routeFiles() {
  const text = readFileSync(join(SRC, 'app', 'app.routes.ts'), 'utf8');
  const routes = new Map();
  for (const m of text.matchAll(/import\('\.\/([^']+)'\)/g)) {
    const before = text.slice(0, m.index);
    const path = [...before.matchAll(/path:\s*'([^']*)'/g)].at(-1)?.[1] ?? '';
    routes.set(join(SRC, 'app', `${m[1]}.ts`), path.split('/')[0]);
  }
  return routes;
}

/** Files every page is built with: a change there can show up anywhere. */
const EVERYWHERE = [
  /^src\/UI\/src\/(main\.ts|index\.html|styles\.scss|styles\/)/,
  /^src\/UI\/src\/app\/app(\.config|\.routes)?\.ts$/,
  /^src\/UI\/src\/app\/components\/shell\//,
  /^src\/UI\/(angular\.json|package(-lock)?\.json|tsconfig[^/]*\.json)$/,
  /^src\/UI\/public\//,
  /^src\/UI\/e2e\/(?!.*\.spec\.ts$)/,
];

/** Content handed to the app through injection (environments/country-content.ts), read by one page only. */
const READ_BY = {
  'src/UI/src/environments/correlation-templates.ts': ['analytics'],
};

function affected(files) {
  const ui = files.filter((f) => f.startsWith('src/UI/'));
  if (ui.some((f) => EVERYWHERE.some((re) => re.test(f)))) {
    return 'ALL';
  }
  const specs = new Set();
  const start = [];
  const pages = new Set();
  for (const f of ui) {
    if (READ_BY[f]) {
      READ_BY[f].forEach((page) => pages.add(page));
    } else if (/^src\/UI\/e2e\/.+\.spec\.ts$/.test(f)) {
      specs.add(relative(UI, join(REPO, f)));
    } else if (/^src\/UI\/src\/locale\/.+\.xlf$/.test(f)) {
      specs.add('e2e/i18n.spec.ts');
    } else if (/^src\/UI\/src\/.+\.(ts|html|scss)$/.test(f) && !f.endsWith('.spec.ts')) {
      // A template or stylesheet belongs to the component file beside it.
      const ts = join(REPO, f).replace(/\.(html|scss)$/, '.ts');
      if (existsSync(ts)) {
        start.push(ts);
      } else {
        return 'ALL';
      }
    }
  }
  const reverse = importers();
  const routes = routeFiles();
  const seen = new Set(start);
  const queue = [...start];
  while (queue.length) {
    const file = queue.shift();
    if (routes.has(file)) {
      // A page: the route table above it loads every page lazily, so the change stays on this page.
      pages.add(routes.get(file));
      continue;
    }
    if (file === join(SRC, 'app', 'app.ts') || file === join(SRC, 'main.ts')) {
      return 'ALL';
    }
    for (const by of reverse.get(file) ?? []) {
      if (!seen.has(by)) {
        seen.add(by);
        queue.push(by);
      }
    }
  }
  if (pages.size) {
    const keys = [...pages].map((p) => p || 'dashboard');
    for (const spec of readdirSync(E2E).filter((n) => n.endsWith('.spec.ts'))) {
      const text = readFileSync(join(E2E, spec), 'utf8');
      const opens = (key) =>
        new RegExp(`[\`'"/]${key}(?=[/?#'"\`$])`).test(text) ||
        (key === 'dashboard' && /goto\(\s*['"`]\/?['"`]/.test(text));
      if (keys.some(opens)) {
        specs.add(`e2e/${spec}`);
      }
    }
  }
  return [...specs].sort();
}

const result = affected(changedFiles());
if (!run) {
  console.log(result === 'ALL' ? 'ALL' : result.join('\n'));
  process.exit(0);
}
if (result !== 'ALL' && result.length === 0) {
  console.log('No browser test is affected by the changed files.');
  process.exit(0);
}
console.log(
  result === 'ALL'
    ? 'Running every spec.'
    : `Running ${result.length} specs:\n  ${result.join('\n  ')}`,
);
const files = result === 'ALL' ? [] : result;
let status = 0;
for (const [project, env] of [
  ['desktop', {}],
  ['timing', { E2E_REPORT: '../playwright-report-timing' }],
]) {
  const r = spawnSync(
    'npx',
    [
      'playwright',
      'test',
      '-c',
      'e2e/playwright.config.ts',
      `--project=${project}`,
      '--pass-with-no-tests',
      ...files,
    ],
    { cwd: UI, stdio: 'inherit', env: { ...process.env, ...env } },
  );
  status ||= r.status ?? 1;
}
process.exit(status);
