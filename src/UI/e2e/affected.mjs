// The tiered browser gate (ADR-0072): which e2e specs a change can affect, and the runs of each tier.
// Playwright's own --only-changed follows the imports of test files only; these specs never import the app, so it
// would pick nothing for an app change. Instead:
//   code: changed app file → the files that import it, up to the pages (routes in app.routes.ts) → the specs that open
//     them; the shell, global styles, config or the e2e helpers → every spec; a changed spec → itself; a Romanian
//     translation file → i18n.spec.ts. Files outside src/UI do not affect the browser tests.
//   data (published data is outside git): what changed since the data of the last passing run (its record,
//     test-results/e2e-data-stamp.json). A dataset or overlay in changelog.json → the specs that name its id; another
//     published file (catalog without its dataset/overlay entries, content, geo, links, twins, timetables, …) → the
//     pages whose code reads it through the data source, and the specs that name it. No record, or a changelog that is
//     not the recorded one continued (a new data bundle) → every spec.
//   node e2e/affected.mjs [--base <ref>] [--files a,b,…] [--run] [--full] [--explain]
// Changed files: `git diff --name-only <ref>` (default HEAD) plus untracked ones, or --files (paths from the repo root).
// Without --run: prints the specs (relative to src/UI), or ALL, or nothing (--explain: why, on stderr).
// --run (the default tier of ./build-test.sh): the @smoke tests, then the affected specs (desktop project, smoke tests
// not again), then the affected timing specs (one worker); ALL runs both projects whole. --full: both projects whole.
// Builds nothing: runs on the current production build. A passing run records the data it ran on (the data stamp);
// a passing --full (or ALL) run also writes test-results/e2e-full-pass.json (tools/data/pack.sh reads it).
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TIMING } from './projects.mjs';

const UI = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = resolve(UI, '../..');
const SRC = join(UI, 'src');
const E2E = join(UI, 'e2e');
const RESULTS = join(UI, 'test-results');
export const DATA_STAMP = join(RESULTS, 'e2e-data-stamp.json');
export const FULL_PASS = join(RESULTS, 'e2e-full-pass.json');
/** The tag of the smoke tests (`test('…', { tag: '@smoke' }, …)`): they run in every tier. */
export const SMOKE = '@smoke';
/** Specs of the "timing" project (projects.mjs): one worker, after the rest. Re-exported for affected-tests.mjs. */
export { TIMING };

/** The data the e2e run reads: the production build's copy, else the pipeline's output. */
export function dataDir() {
  const built = join(UI, 'dist', 'locatrix-web', 'browser', 'data');
  return existsSync(join(built, 'catalog.json')) ? built : join(UI, 'public', 'data');
}

function changedFiles(base) {
  const git = (...a) =>
    execFileSync('git', a, { cwd: REPO, encoding: 'utf8' }).split('\n').filter(Boolean);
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

const appFiles = () => walk(SRC, (p) => p.endsWith('.ts') && !p.endsWith('.spec.ts'));

/** Relative imports of every app source file, reversed: file → the files that import it. */
function importers(files) {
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
export const EVERYWHERE = [
  /^src\/UI\/src\/(main\.ts|index\.html|styles\.scss|styles\/)/,
  /^src\/UI\/src\/app\/app(\.config|\.routes)?\.ts$/,
  /^src\/UI\/src\/app\/shell\//,
  /^src\/UI\/(angular\.json|package(-lock)?\.json|tsconfig[^/]*\.json)$/,
  /^src\/UI\/public\//,
  /^src\/UI\/e2e\/(?!.*\.spec\.ts$)/,
];

/**
 * Files handed to one page only through injection; none since the country content is published data (ADR-0063,
 * `content/<CC>.json`, rebuilt by the pipeline, not a web change).
 */
const READ_BY = {};

/**
 * Published files other than the datasets and overlays (those come from changelog.json), each with the data source
 * methods that read it: the app files calling one (`dataSource.<method>(`) lead to the pages, as a code change does. `places/` is left out
 * (built from the datasets: their ids select the place specs that name them), and so are the build's own records
 * (changelog, build report, build inputs), which change with every build and whose content is the datasets' changes.
 * A published entry not listed here selects every spec.
 */
export const DATA_READERS = {
  'catalog-texts': ['catalog'],
  'catalog-details.json': ['catalogDetails'],
  'catalog-descriptions': ['descriptions'],
  content: ['content', 'contentExamples'],
  geo: ['geography', 'boundaries', 'boundaryBounds'],
  'checks.json': ['checks'],
  'links.json': ['links'],
  knowledge: ['knowledge'],
  twins: ['twins'],
  representation: ['representation'],
  timetables: ['timetable'],
};
/**
 * Members of catalog.json (other than datasets and overlays) → the pages that show them; a member not listed here
 * (countries and their levels, the contract version) selects every spec. A new or changed source comes with its
 * datasets, whose ids select their specs as well.
 */
export const CATALOG_PARTS = {
  sources: ['about', 'admin', 'datasets'],
  categories: ['dashboard', 'datasets'],
  scenes: ['gods-eye'],
  live: ['gods-eye'],
};
/** Published entries whose changes the stamp does not compare (see DATA_READERS). */
export const DATA_FOLLOWS_CHANGELOG = new Set([
  'datasets',
  'overlays',
  'places',
  'changelog.json',
  'build-report.json',
  'build-freshness.json',
  'build-inputs.json',
]);

/** Pages a set of app files reaches through their importers, or 'ALL' when the shell or the app root is reached. */
function pagesFrom(start, reverse, routes) {
  const pages = new Set();
  const seen = new Set(start);
  const queue = [...start];
  while (queue.length) {
    const file = queue.shift();
    if (routes.has(file)) {
      // A page: the route table above it loads every page lazily, so the change stays on this page.
      pages.add(routes.get(file) || 'dashboard');
      continue;
    }
    if (
      file === join(SRC, 'app', 'app.ts') ||
      file === join(SRC, 'main.ts') ||
      file.startsWith(join(SRC, 'app', 'shell'))
    ) {
      return 'ALL';
    }
    for (const by of reverse.get(file) ?? []) {
      if (!seen.has(by)) {
        seen.add(by);
        queue.push(by);
      }
    }
  }
  return pages;
}

/** Whether a spec's text opens a page (route key, "dashboard" also for the root). */
export function opensPage(text, key) {
  return (
    new RegExp(`[\`'"/]${key}(?=[/?#'"\`$])`).test(text) ||
    (key === 'dashboard' && /goto\(\s*['"`]\/?['"`]/.test(text))
  );
}

/** Whether a spec's text names a published id ("ro-city-transit", not inside "ro-city-transit-per-1000"). */
export function namesId(text, id) {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`).test(text);
}

/** Every spec file → its text. */
function specTexts() {
  return new Map(
    readdirSync(E2E)
      .filter((n) => n.endsWith('.spec.ts'))
      .map((n) => [`e2e/${n}`, readFileSync(join(E2E, n), 'utf8')]),
  );
}

/**
 * The specs the changed files affect: 'ALL', or { specs, why } (spec → reasons).
 * @param files paths from the repo root
 */
export function codeAffected(files, ctx = context()) {
  const why = new Map();
  const add = (spec, reason) => why.set(spec, [...(why.get(spec) ?? []), reason]);
  const ui = files.filter((f) => f.startsWith('src/UI/'));
  const everywhere = ui.find((f) => EVERYWHERE.some((re) => re.test(f)));
  if (everywhere) {
    return { all: `${everywhere} (shell, styles, config, public or an e2e helper)` };
  }
  const start = [];
  const pageReasons = new Map();
  for (const f of ui) {
    if (READ_BY[f]) {
      READ_BY[f].forEach((page) => pageReasons.set(page, f));
    } else if (/^src\/UI\/e2e\/.+\.spec\.ts$/.test(f)) {
      add(relative(UI, join(REPO, f)), `${f} changed`);
    } else if (/^src\/UI\/src\/locale\/.+\.xlf$/.test(f)) {
      add('e2e/i18n.spec.ts', `${f} (translation)`);
    } else if (/^src\/UI\/src\/.+\.(ts|html|scss)$/.test(f) && !f.endsWith('.spec.ts')) {
      // A template or stylesheet belongs to the component file beside it.
      const ts = join(REPO, f).replace(/\.(html|scss)$/, '.ts');
      if (!existsSync(ts)) {
        return { all: `${f} (no component file beside it)` };
      }
      const pages = pagesFrom([ts], ctx.reverse, ctx.routes);
      if (pages === 'ALL') {
        return { all: `${f} (reaches the shell or the app root)` };
      }
      pages.forEach((p) => pageReasons.set(p, f));
    }
  }
  for (const [spec, text] of ctx.specs) {
    for (const [page, f] of pageReasons) {
      if (opensPage(text, page)) {
        add(spec, `opens ${page} (${f})`);
      }
    }
  }
  return { specs: why };
}

/** The catalog's parts as `catalog.json#<member>` → hash, without what changelog.json covers (datasets, overlays). */
export function catalogHashes(path) {
  const catalog = JSON.parse(readFileSync(path, 'utf8'));
  const hashes = {};
  for (const [key, value] of Object.entries(catalog)) {
    if (!['generatedAt', 'datasets', 'overlays'].includes(key)) {
      hashes[`catalog.json#${key}`] = createHash('sha1')
        .update(JSON.stringify(value))
        .digest('hex');
    }
  }
  return hashes;
}

/** Bytes of a published entry (file or folder) as one hash. */
export function entryHash(dir, name) {
  const hash = createHash('sha1');
  const path = join(dir, name);
  if (statSync(path).isDirectory()) {
    for (const file of walk(path, () => true).sort()) {
      hash.update(relative(path, file)).update(readFileSync(file));
    }
  } else {
    hash.update(readFileSync(path));
  }
  return hash.digest('hex');
}

/** The record of a data folder: the changelog's length and newest entry, and a hash per other published entry. */
export function dataStamp(dir) {
  const entries = JSON.parse(readFileSync(join(dir, 'changelog.json'), 'utf8')).entries;
  const hashes = {};
  for (const name of readdirSync(dir).sort()) {
    if (name === 'catalog.json') {
      Object.assign(hashes, catalogHashes(join(dir, name)));
    } else if (!DATA_FOLLOWS_CHANGELOG.has(name) && !name.startsWith('.')) {
      hashes[name] = entryHash(dir, name);
    }
  }
  return { changelogEntries: entries.length, changelogTop: entryKey(entries[0]), hashes };
}

const entryKey = (e) => (e ? `${e.date} ${e.kind} ${e.id} ${e.change} ${e.version}` : '');

/**
 * What changed in the data since a stamp: { all: reason } or { ids: Map id → change, entries: [names] }.
 * @param changelog the changelog's entries, newest first
 * @param stamp the record of the last passing run (null when there is none)
 * @param hashes the current hash per published entry (dataStamp().hashes)
 */
export function dataChanges(changelog, stamp, hashes) {
  if (!stamp) {
    return {
      all: 'no record of the data the last passing run used (test-results/e2e-data-stamp.json)',
    };
  }
  const added = changelog.length - stamp.changelogEntries;
  if (added < 0 || entryKey(changelog[added]) !== stamp.changelogTop) {
    return { all: 'changelog.json does not continue the recorded one (a new data bundle?)' };
  }
  const ids = new Map();
  for (const e of changelog.slice(0, added)) {
    ids.set(e.id, `${e.kind} ${e.id} ${e.change} (${e.date})`);
  }
  const names = new Set([...Object.keys(hashes), ...Object.keys(stamp.hashes)]);
  const entries = [...names].filter((n) => hashes[n] !== stamp.hashes[n]).sort();
  return { ids, entries };
}

/** The specs a data change affects: 'ALL' as { all }, or { specs } (spec → reasons). */
export function dataAffected(changes, ctx = context()) {
  if (changes.all) {
    return { all: changes.all };
  }
  const why = new Map();
  const add = (spec, reason) => why.set(spec, [...(why.get(spec) ?? []), reason]);
  for (const [spec, text] of ctx.specs) {
    for (const [id, change] of changes.ids) {
      if (namesId(text, id)) {
        add(spec, change);
      }
    }
  }
  for (const entry of changes.entries) {
    let pages;
    if (entry.startsWith('catalog.json#')) {
      const shownOn = CATALOG_PARTS[entry.slice('catalog.json#'.length)];
      if (!shownOn) {
        return { all: `published ${entry} changed (every page reads it)` };
      }
      pages = new Set(shownOn);
    } else {
      const reader = DATA_READERS[entry];
      if (!reader) {
        return { all: `published ${entry} changed (no known reader)` };
      }
      const calls = new RegExp(`\\bdataSource\\s*\\.\\s*(?:${reader.join('|')})\\(`);
      const callers = ctx.files.filter(
        (f) => !f.startsWith(join(SRC, 'app', 'core', 'data')) && calls.test(ctx.text(f)),
      );
      pages = pagesFrom(callers, ctx.reverse, ctx.routes);
    }
    if (pages === 'ALL') {
      return { all: `published ${entry} changed (read by the shell or every page)` };
    }
    for (const [spec, text] of ctx.specs) {
      const opened = [...pages].find((p) => opensPage(text, p));
      // Named as a published path: "links.json", "timetables/".
      if (
        opened ||
        (!entry.includes('#') && text.includes(entry.endsWith('.json') ? entry : `${entry}/`))
      ) {
        add(spec, `published ${entry} changed${opened ? ` (read on ${opened})` : ''}`);
      }
    }
  }
  return { specs: why };
}

/** The app's import graph, routes and specs, read once. */
export function context() {
  const files = appFiles();
  const texts = new Map();
  return {
    files,
    text: (f) => texts.get(f) ?? texts.set(f, readFileSync(f, 'utf8')).get(f),
    reverse: importers(files),
    routes: routeFiles(),
    specs: specTexts(),
  };
}

/** Code and data together: { all: reason } or { specs: Map spec → reasons }. */
export function affected(files, changes, ctx = context()) {
  const code = codeAffected(files, ctx);
  if (code.all) return code;
  const data = dataAffected(changes, ctx);
  if (data.all) return data;
  const specs = new Map(code.specs);
  for (const [spec, reasons] of data.specs) {
    specs.set(spec, [...(specs.get(spec) ?? []), ...reasons]);
  }
  return { specs: new Map([...specs].sort(([a], [b]) => a.localeCompare(b))) };
}

let runs = 0;
function playwright(project, extra, env = {}) {
  // One JSON report per run (E2E_JSON=<file>.json → <file>.<n>-<project>.json), so a later run does not overwrite it.
  const json = process.env['E2E_JSON'];
  if (json) {
    env = { ...env, E2E_JSON: json.replace(/(\.json)?$/, `.${++runs}-${project}.json`) };
  }
  const r = spawnSync(
    'npx',
    ['playwright', 'test', '-c', 'e2e/playwright.config.ts', `--project=${project}`, ...extra],
    { cwd: UI, stdio: 'inherit', env: { ...process.env, ...env } },
  );
  return r.status ?? 1;
}

const TIMING_ENV = { E2E_REPORT: '../playwright-report-timing' };

function main(args) {
  const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const listed = option('--files');
  const files =
    listed !== undefined
      ? listed.split(',').filter(Boolean)
      : changedFiles(option('--base') ?? 'HEAD');
  const full = args.includes('--full');
  const dir = dataDir();
  const now = dataStamp(dir);
  const stamp = existsSync(DATA_STAMP) ? JSON.parse(readFileSync(DATA_STAMP, 'utf8')) : null;
  const changelog = JSON.parse(readFileSync(join(dir, 'changelog.json'), 'utf8')).entries;
  const result = full
    ? { all: '--full' }
    : affected(files, dataChanges(changelog, stamp, now.hashes));

  if (!args.includes('--run')) {
    if (result.all) {
      console.log('ALL');
      if (args.includes('--explain')) console.error(`every spec: ${result.all}`);
    } else {
      console.log([...result.specs.keys()].join('\n'));
      if (args.includes('--explain')) {
        for (const [spec, reasons] of result.specs) console.error(`${spec}: ${reasons.join('; ')}`);
      }
    }
    return 0;
  }

  let status = 0;
  const started = Date.now();
  if (result.all) {
    console.log(`Running every spec: ${result.all}.`);
    // Both projects always run; the gate fails if either does.
    status = playwright('desktop', []) || status;
    status = playwright('timing', [], TIMING_ENV) || status;
  } else {
    const specs = [...result.specs.keys()];
    const desktop = specs.filter((s) => !TIMING.test(s));
    const timing = specs.filter((s) => TIMING.test(s));
    console.log(`Smoke tests (${SMOKE}), then ${specs.length} affected specs:`);
    for (const [spec, reasons] of result.specs) console.log(`  ${spec}: ${reasons.join('; ')}`);
    // Its own report and output folder, so the affected run after it does not delete its traces.
    const smoke = ['--grep', SMOKE, '--output', 'test-results/e2e-smoke'];
    status = playwright('desktop', smoke, { E2E_REPORT: '../test-results/report-smoke' }) || status;
    const some = '--pass-with-no-tests';
    if (desktop.length)
      status = playwright('desktop', ['--grep-invert', SMOKE, some, ...desktop]) || status;
    if (timing.length) status = playwright('timing', [some, ...timing], TIMING_ENV) || status;
  }
  console.log(
    `Browser tests: ${Math.round((Date.now() - started) / 1000)} s, ${status ? 'failed' : 'passed'}.`,
  );
  if (status === 0) {
    mkdirSync(RESULTS, { recursive: true });
    writeFileSync(DATA_STAMP, JSON.stringify({ ...now, at: new Date().toISOString() }, null, 1));
    if (result.all) {
      const generatedAt = JSON.parse(readFileSync(join(dir, 'catalog.json'), 'utf8')).generatedAt;
      writeFileSync(
        FULL_PASS,
        JSON.stringify({ at: new Date().toISOString(), catalogGeneratedAt: generatedAt }, null, 1),
      );
    }
  }
  return status;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  process.exit(main(process.argv.slice(2)));
}
