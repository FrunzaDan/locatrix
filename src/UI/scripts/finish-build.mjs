// Finishes the production build (`npm run build` runs it after `ng build`; ADR-0026). Angular writes one folder per
// language (dist/locatrix-web/browser/en, …/ro), each with its own small assets. This script adds what the languages
// share, so it exists once:
//   browser/data/        the published data (public/data, ~314 MB), cloned/copied once; the builds read it as ../data
//   browser/index.html   the root page: sends `/` and old links without a language (/gods-eye?place=…) to
//                        /<language>/<same path and query>: the language chosen last (localStorage), else
//                        DEFAULT_LANGUAGE (languages.constants.ts).
// The languages and their folders come from angular.json (i18n), the app root from the built base href, so nothing
// here names a language. A host must serve the layout as described in Documentation/ADR/0026-localisation.md.
//   node scripts/finish-build.mjs
import { constants, cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const uiDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const angular = JSON.parse(readFileSync(join(uiDir, 'angular.json'), 'utf8'));
const [projectName, project] = Object.entries(angular.projects)[0];
const outputPath = project.architect.build.options.outputPath ?? `dist/${projectName}`;
const browserDir = join(
  uiDir,
  typeof outputPath === 'string' ? outputPath : outputPath.base,
  'browser',
);

// Languages in the order of angular.json: the source language first, then the translations.
const i18n = project.i18n ?? {};
const source =
  typeof i18n.sourceLocale === 'string' ? { code: i18n.sourceLocale } : (i18n.sourceLocale ?? {});
const languages = [
  { code: source.code ?? 'en-US', folder: source.subPath ?? source.code ?? 'en-US' },
  ...Object.entries(i18n.locales ?? {}).map(([code, options]) => ({
    code,
    folder: (typeof options === 'object' && !Array.isArray(options) && options.subPath) || code,
  })),
];

const built = languages.filter((l) => existsSync(join(browserDir, l.folder, 'index.html')));
if (built.length === 0) {
  console.log(
    `finish-build: no language folders in ${browserDir} (not a localized build); nothing to do.`,
  );
  process.exit(0);
}
for (const l of built) {
  if (existsSync(join(browserDir, l.folder, 'data'))) {
    console.error(
      `finish-build: ${l.folder}/data exists: public/data must not be copied per language (angular.json assets).`,
    );
    process.exit(1);
  }
}

// The app root: the source language's base href without its folder ("/en/" → "/", "/apps/x/en/" → "/apps/x/").
const firstIndex = readFileSync(join(browserDir, built[0].folder, 'index.html'), 'utf8');
const baseHref = /<base href="([^"]*)"/.exec(firstIndex)?.[1] ?? `/${built[0].folder}/`;
const root = baseHref.endsWith(`${built[0].folder}/`)
  ? baseHref.slice(0, -`${built[0].folder}/`.length) || '/'
  : '/';

// The published data, once. APFS/btrfs clone it instantly; other file systems copy it.
const dataSource = join(uiDir, 'public', 'data');
const dataTarget = join(browserDir, 'data');
rmSync(dataTarget, { recursive: true, force: true });
if (existsSync(dataSource)) {
  cpSync(dataSource, dataTarget, { recursive: true, mode: constants.COPYFILE_FICLONE });
} else {
  console.warn(
    'finish-build: public/data is missing (run the data pipeline); the app will report it.',
  );
}

// The languages' own names and the storage key, from the app's constants (one source for app and root page).
const constantsFile = readFileSync(
  join(uiDir, 'src/app/core/config/languages.constants.ts'),
  'utf8',
);
const names = Object.fromEntries(
  [...constantsFile.matchAll(/code: '([^']+)',\s+name: '([^']+)'/g)].map((m) => [m[1], m[2]]),
);
// Each language's page description: index.html is one file in the source language, so the built copies get their own.
for (const [, code, description] of constantsFile.matchAll(
  /code: '([^']+)',\s+name: '[^']+',\s+description:\s+'([^']+)'/g,
)) {
  const folder = built.find((l) => l.code === code)?.folder;
  if (!folder) continue;
  const file = join(browserDir, folder, 'index.html');
  const html = readFileSync(file, 'utf8');
  const patched = html.replace(
    /(<meta\s+name="description"\s+content=")[^"]*(")/,
    `$1${description}$2`,
  );
  if (!patched.includes(`content="${description}"`)) {
    console.error(`finish-build: no description to translate in ${folder}/index.html`);
    process.exit(1);
  }
  writeFileSync(file, patched);
}
const storageKey = /LANGUAGE_STORAGE_KEY = '([^']+)'/.exec(constantsFile)?.[1];
if (!storageKey) {
  console.error('finish-build: LANGUAGE_STORAGE_KEY not found in languages.constants.ts');
  process.exit(1);
}
const defaultCode = /DEFAULT_LANGUAGE = '([^']+)'/.exec(constantsFile)?.[1];
const defaultLanguage = built.find((l) => l.code === defaultCode);
if (!defaultLanguage) {
  console.error(
    `finish-build: DEFAULT_LANGUAGE (${defaultCode ?? 'not found'}) in languages.constants.ts is not a built language`,
  );
  process.exit(1);
}
const folders = built.map((l) => l.folder);
const links = built
  .map(
    (l) =>
      `<a href="${l.folder}/" lang="${l.code}" hreflang="${l.code}">${names[l.code] ?? l.code}</a>`,
  )
  .join(' · ');
writeFileSync(
  join(browserDir, 'index.html'),
  `<!doctype html>
<html lang="${defaultLanguage.code}">
  <head>
    <meta charset="utf-8" />
    <title>Clar</title>
    <base href="${root}" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <link rel="icon" type="image/x-icon" href="${defaultLanguage.folder}/favicon.ico" />
    <script>
      // Generated by scripts/finish-build.mjs (ADR-0026). Served for "/" and, by the host's fallback, for any address
      // outside the language folders: keeps the path and query and adds the language.
      (function () {
        var folders = ${JSON.stringify(folders)};
        var base = new URL(document.baseURI).pathname;
        var path = location.pathname;
        var rest = path.indexOf(base) === 0 ? path.slice(base.length) : path.replace(/^\\/+/, '');
        var first = rest.split('/')[0];
        var lang = null;
        try {
          lang = localStorage.getItem(${JSON.stringify(storageKey)});
        } catch (e) {}
        if (folders.indexOf(lang) < 0) lang = ${JSON.stringify(defaultLanguage.folder)};
        if (folders.indexOf(first) >= 0) {
          // A language folder without its own fallback on this host: go to its start page instead of looping.
          if (rest === first || rest === first + '/') {
            document.documentElement.setAttribute('data-misconfigured', '');
            return;
          }
          location.replace(base + first + '/');
          return;
        }
        location.replace(base + lang + '/' + rest + location.search + location.hash);
      })();
    </script>
  </head>
  <body>
    <p>${links}</p>
  </body>
</html>
`,
);
console.log(
  `finish-build: ${folders.map((f) => `${f}/`).join(', ')} + one data/ (${existsSync(dataTarget) ? 'copied' : 'missing'}) + root index.html (app root ${root})`,
);
