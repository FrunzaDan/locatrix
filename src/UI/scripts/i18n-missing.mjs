// What is still untranslated (ADR-0026, ai_docs/i18n.md). Compares the messages extracted from the code
// (`npm run extract-i18n` → tmp/i18n/messages.xlf, XLIFF 2 with source locations) with each locale's translation
// files listed in angular.json, and reports, per locale:
//   - missing translations, grouped by the folder of the code that uses them (from the extracted locations);
//   - translations whose message no longer exists (stale), ids in the wrong area's file, ids in two files;
//   - targets identical to their source (fine for names such as "Locatrix", worth a look otherwise).
//   npm run i18n:missing                         extract, then report everything
//   node scripts/i18n-missing.mjs [--folder src/app/components/gods-eye] [--xliff] [--strict]
//     --folder <prefix>  only messages used under this folder (repeatable)
//     --xliff            also print the missing units, ready to paste into the area's file and translate
//     --strict           exit 1 when anything is missing or misplaced (for CI, once every area is translated)
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const uiDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const folders = args.flatMap((a, i) => (args[i - 1] === '--folder' ? [a.replace(/\/$/, '')] : []));
const printXliff = args.includes('--xliff');
const strict = args.includes('--strict');

const angular = JSON.parse(readFileSync(join(uiDir, 'angular.json'), 'utf8'));
const project = Object.values(angular.projects)[0];
const extractOptions = project.architect['extract-i18n']?.options ?? {};
const extracted = join(uiDir, extractOptions.outputPath ?? '.', extractOptions.outFile ?? 'messages.xlf');
if (!existsSync(extracted)) {
  console.error(`No extracted messages in ${extracted}: run "npm run extract-i18n" first.`);
  process.exit(2);
}

/** Units of an XLIFF 2 file: id → { source, target, locations, raw }. */
function units(file) {
  const text = readFileSync(file, 'utf8');
  const result = new Map();
  for (const m of text.matchAll(/<unit id="([^"]+)"[^>]*>([\s\S]*?)<\/unit>/g)) {
    const body = m[2];
    result.set(m[1], {
      source: /<source>([\s\S]*?)<\/source>/.exec(body)?.[1] ?? '',
      target: /<target[^>]*>([\s\S]*?)<\/target>/.exec(body)?.[1],
      locations: [...body.matchAll(/<note category="location">([^<]+)<\/note>/g)].map((n) =>
        n[1].replace(/:[\d,]+$/, ''),
      ),
      raw: m[0],
    });
  }
  return result;
}

const messages = units(extracted);
const inScope = (unit) =>
  folders.length === 0 || unit.locations.some((l) => folders.some((f) => l.startsWith(`${f}/`)));
/** The area of a translation file from its name: src/locale/maps.ro.xlf → "maps" (ids start with "maps."). */
const areaOf = (file) => file.split('/').pop().split('.')[0];
const plain = (xml) => xml.replace(/<ph [^>]*equiv="([^"]+)"[^>]*\/>/g, '{$$$1}').trim();

let problems = 0;
for (const [locale, options] of Object.entries(project.i18n?.locales ?? {})) {
  const list = typeof options === 'object' && !Array.isArray(options) ? options.translation : options;
  const files = (Array.isArray(list) ? list : [list]).filter(Boolean);
  const translated = new Map();
  const misplaced = [];
  const duplicates = [];
  for (const file of files) {
    for (const [id, unit] of units(join(uiDir, file))) {
      if (translated.has(id)) {
        duplicates.push(`${id} (${translated.get(id).file} and ${file})`);
      }
      if (!id.startsWith(`${areaOf(file)}.`)) {
        misplaced.push(`${id} in ${file}`);
      }
      translated.set(id, { ...unit, file });
    }
  }

  const missing = [...messages].filter(([id, u]) => inScope(u) && !translated.get(id)?.target?.trim());
  const stale = [...translated.keys()].filter((id) => !messages.has(id));
  const same = [...messages].filter(([id, u]) => {
    const t = translated.get(id);
    return inScope(u) && t?.target !== undefined && plain(t.target) === plain(u.source);
  });
  const total = [...messages.values()].filter(inScope).length;
  console.log(
    `\n${locale}: ${total - missing.length} of ${total} messages translated` +
      (folders.length ? ` under ${folders.join(', ')}` : '') +
      ` (files: ${files.join(', ')})`,
  );

  const byFolder = new Map();
  for (const [id, unit] of missing) {
    for (const folder of new Set(unit.locations.map((l) => dirname(l)))) {
      if (folders.length === 0 || folders.some((f) => folder === f || folder.startsWith(`${f}/`))) {
        byFolder.set(folder, [...(byFolder.get(folder) ?? []), `${id}  "${plain(unit.source)}"`]);
      }
    }
  }
  for (const [folder, ids] of [...byFolder].sort(([a], [b]) => a.localeCompare(b))) {
    console.log(`  missing in ${folder} (${ids.length}):`);
    ids.forEach((line) => console.log(`    ${line}`));
  }
  const report = (title, lines) => {
    if (lines.length > 0) {
      console.log(`  ${title} (${lines.length}):`);
      lines.forEach((line) => console.log(`    ${line}`));
    }
  };
  report('stale: translated but no longer in the code', stale);
  report('in the wrong area file (ids start with the file name)', misplaced);
  report('translated in two files', duplicates);
  report(
    'target identical to the source (check)',
    same.map(([id, u]) => `${id}  "${plain(u.source)}"`),
  );
  problems += missing.length + misplaced.length + duplicates.length;

  if (printXliff && missing.length > 0) {
    console.log(`\n  <!-- ${missing.length} unit(s) to translate: copy each to its area's ${locale} file. -->`);
    for (const [, unit] of missing) {
      const withTarget = unit.raw
        .replace(/\s*<note category="location">[^<]*<\/note>/g, '')
        .replace(/<notes>\s*<\/notes>\s*/, '')
        .replace(/(<source>[\s\S]*?<\/source>)/, (s) => `${s}\n        <target>${unit.source.replace(/ disp="[^"]*"/g, '')}</target>`);
      console.log(`    ${withTarget}`);
    }
  }
}
process.exit(strict && problems > 0 ? 1 : 0);
