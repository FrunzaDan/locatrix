// Adds Material Symbols to the app: `npm run icons:add -- train tram`.
// Copies each path unchanged from the pinned package (Apache License 2.0; outlined, weight 400) into the lazy table
// `icons-more.constants.ts` and its name into `MORE_ICON_NAMES`, both in alphabetical order. The package is downloaded to
// a temporary folder: it is no dependency of the app. A name the app already has is left alone; an unknown one fails.
// The two files are written last, when everything (Prettier too) has worked: a failure leaves both as they were.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGE = '@material-symbols/svg-400@0.50.0';
/** The file `npm pack` makes of it: "@scope/name@1.2.3" → "scope-name-1.2.3.tgz". */
const TARBALL = `${PACKAGE.replace(/^@/, '').replace(/[/@]/g, '-')}.tgz`;
const UI = join(dirname(fileURLToPath(import.meta.url)), '..');
const NAMES_FILE = join(UI, 'src/app/core/config/icons.constants.ts');
const PATHS_FILE = join(UI, 'src/app/core/config/icons-more.constants.ts');

const asked = [...new Set(process.argv.slice(2))];
if (asked.length === 0 || asked.some((n) => !/^[a-z][a-z0-9_]*$/.test(n))) {
  console.error(
    'Usage: npm run icons:add -- <name> [<name>…]   (names: https://fonts.google.com/icons)',
  );
  process.exit(2);
}

const temp = mkdtempSync(join(tmpdir(), 'lx-icons-'));
try {
  const names = readFileSync(NAMES_FILE, 'utf8');
  const paths = readFileSync(PATHS_FILE, 'utf8');
  const LIST = /(export const MORE_ICON_NAMES = \[\n)([\s\S]*?)(\n\] as const;)/;
  const block = LIST.exec(names);
  if (!block) {
    throw new Error(
      `No "export const MORE_ICON_NAMES = [ … ] as const;" in ${NAMES_FILE}: if it was renamed or reshaped, change LIST in scripts/add-icon.mjs too. Nothing was written.`,
    );
  }
  const end = paths.lastIndexOf('};');
  if (end < 0) {
    throw new Error(`No table ending in "};" in ${PATHS_FILE}. Nothing was written.`);
  }
  const listed = [...block[2].matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]);
  const wanted = asked.filter(
    (n) => !new RegExp(`^  ${n}:`, 'm').test(names) && !listed.includes(n),
  );
  if (wanted.length === 0) {
    console.log('The app already has every one of them.');
  } else {
    const added = download(wanted);
    const list = [...listed, ...wanted].sort().map((n) => `  '${n}',`);
    const files = [
      [NAMES_FILE, names.replace(LIST, (_, open, _list, close) => open + list.join('\n') + close)],
      [PATHS_FILE, withPaths(paths, added)],
    ].map(([file, text]) => [file, formatted(file, text)]);
    for (const [file, text] of files) {
      writeFileSync(file, text);
    }
    console.log(`Added: ${wanted.join(', ')}`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  rmSync(temp, { recursive: true, force: true });
}

/** The path of each icon, out of the package. */
function download(wanted) {
  execFileSync('npm', ['pack', PACKAGE, '--silent', '--pack-destination', temp], { cwd: temp });
  execFileSync('tar', ['xzf', TARBALL], { cwd: temp });
  return wanted.map((name) => {
    const file = join(temp, 'package/outlined', `${name}.svg`);
    if (!existsSync(file)) {
      throw new Error(`${PACKAGE} has no outlined icon "${name}".`);
    }
    // Only the shape the tables can hold: the package's own view box and one path.
    const svg = /viewBox="0 -960 960 960"><path d="([^"']+)"\/><\/svg>\s*$/.exec(
      readFileSync(file, 'utf8'),
    );
    if (!svg) {
      throw new Error(`"${name}" is not a single path in the view box 0 -960 960 960.`);
    }
    return [name, svg[1]];
  });
}

/** The table with each entry before the first one that sorts after it, else last. */
function withPaths(table, added) {
  let text = table;
  for (const [name, path] of added) {
    const next = [...text.matchAll(/^  ([a-z][a-z0-9_]*):/gm)].find((m) => m[1] > name);
    const at = next ? next.index : text.lastIndexOf('};');
    text = `${text.slice(0, at)}  ${name}: '${path}',\n${text.slice(at)}`;
  }
  return text;
}

/** The text as Prettier writes that file. */
function formatted(file, text) {
  return execFileSync('npx', ['prettier', '--stdin-filepath', file], {
    cwd: UI,
    input: text,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
}
