// @ts-check
const eslint = require('@eslint/js');
const { defineConfig } = require('eslint/config');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');

/**
 * Import boundaries (ADR-0062). Imports are relative, so a zone refuses specifiers that climb (`../`) to a folder of
 * `src/app/` it may not reach. Folders: `core/` (config, data access, stores, theme, i18n), `shared/` (UI, map, charts,
 * indicators, analytics, …), `features/<page>/`, `shell/` (the app's frame), `interfaces/` (the artifact contract),
 * `testing/` (spec helpers). No folder inside a layer is named like a layer or a feature, so the match is exact.
 */
const FEATURES = [
  'about',
  'admin',
  'analytics',
  'dashboard',
  'datasets',
  'embed',
  'explore',
  'gods-eye',
  'place',
];

/** A pattern refusing imports that climb to one of `folders` (an app top-level folder, or a feature by name). */
function refuse(folders, message) {
  return { regex: `^(\\.\\./)+(${folders.join('|')})(/|$)`, message: `${message} (ADR-0062).` };
}

/** One zone: the files, then the patterns their imports must not match. Specs may also import `testing/`. */
function zone(files, patterns, specPatterns = patterns) {
  return [
    {
      files,
      ignores: ['**/*.spec.ts'],
      rules: { 'no-restricted-imports': ['error', { patterns }] },
    },
    {
      files: files.map((f) => f.replace(/\*\*\/\*\.ts$/, '**/*.spec.ts')),
      rules: { 'no-restricted-imports': ['error', { patterns: specPatterns }] },
    },
  ];
}

const TESTING = refuse(['testing'], 'Only specs import testing/');
const LAYERS = [
  // interfaces → nothing.
  ...zone(
    ['src/app/interfaces/**/*.ts'],
    [
      refuse(
        ['core', 'shared', 'features', 'shell', 'testing'],
        'interfaces/ imports nothing of the app',
      ),
    ],
    [refuse(['core', 'shared', 'features', 'shell'], 'interfaces/ imports nothing of the app')],
  ),
  // core → interfaces.
  ...zone(
    ['src/app/core/**/*.ts'],
    [refuse(['shared', 'features', 'shell'], 'core/ imports only core/ and interfaces/'), TESTING],
    [refuse(['shared', 'features', 'shell'], 'core/ imports only core/ and interfaces/')],
  ),
  // shared → core, interfaces.
  ...zone(
    ['src/app/shared/**/*.ts'],
    [refuse(['features', 'shell'], 'shared/ imports only shared/, core/ and interfaces/'), TESTING],
    [refuse(['features', 'shell'], 'shared/ imports only shared/, core/ and interfaces/')],
  ),
  // The shell (the root's frame) → shared, core, interfaces; never a page.
  ...zone(
    ['src/app/shell/**/*.ts'],
    [refuse(['features'], 'The shell never imports a page'), TESTING],
    [refuse(['features'], 'The shell never imports a page')],
  ),
  // features → shared, core, interfaces; a feature never imports another (nor the shell).
  ...FEATURES.flatMap((feature) => {
    const others = refuse(
      ['features', 'shell', ...FEATURES.filter((f) => f !== feature)],
      `A page (features/${feature}) never imports another page or the shell; move shared code to shared/`,
    );
    return zone([`src/app/features/${feature}/**/*.ts`], [others, TESTING], [others]);
  }),
];

/** Files over 600 lines today (ADR-0059); remove a line once the file is split. None left (wave M5). */
const NOT_YET_SPLIT = [];

/**
 * The app holds no dataset id (ADR-0063): a country's ids ('ro-…') reach it only through the published catalog and
 * content (`content/<CC>.json`), never as a string in the code. Specs and test fixtures may name ids of their own.
 */
const NO_COUNTRY_IDS = {
  files: ['src/app/**/*.ts', 'src/environments/**/*.ts'],
  ignores: ['**/*.spec.ts', 'src/app/testing/**'],
  rules: {
    'no-restricted-syntax': [
      'error',
      ...['Literal[value=/^ro-/]', 'TemplateElement[value.raw=/^ro-/]'].map((selector) => ({
        selector,
        message:
          'No dataset, indicator, overlay or level id in the app: read it from the catalog or the country content (ADR-0063).',
      })),
    ],
  },
};

module.exports = defineConfig([
  {
    files: ['**/*.ts'],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.recommended,
      tseslint.configs.stylistic,
      angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'lx',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: 'lx',
          style: 'kebab-case',
        },
      ],
    },
  },
  {
    files: ['**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
    rules: {},
  },
  // Layer boundaries (ADR-0062; ARCHITECTURE_AND_DESIGN.md §7).
  ...LAYERS,
  // Country content is published data (ADR-0063).
  NO_COUNTRY_IDS,
  // A file stays small enough to read whole (ADR-0059): at most 600 lines. A ratchet: the files listed are longer
  // today and are split over the modularity waves; the list may only shrink.
  {
    files: ['src/**/*.ts'],
    ignores: ['**/*.spec.ts', 'src/app/interfaces/generated/**', ...NOT_YET_SPLIT],
    rules: {
      'max-lines': ['error', { max: 600 }],
    },
  },
]);
