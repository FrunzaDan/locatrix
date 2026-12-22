// Tests of the e2e selection (affected.mjs, ADR-0072) with node's own runner: `node --test e2e/affected-tests.mjs`
// (./build-test.sh runs them with the web unit tests). The code cases read the app's real import graph and specs;
// the data cases use small changelogs and stamps.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CATALOG_PARTS,
  codeAffected,
  context,
  dataAffected,
  dataChanges,
  dataDir,
  dataStamp,
  namesId,
  opensPage,
} from './affected.mjs';

const ctx = context();
const specsOf = (result) => {
  assert.equal(result.all, undefined, `expected some specs, got every spec: ${result.all}`);
  return [...result.specs.keys()];
};

const entry = (id, version, kind = 'dataset', date = '2026-12-07') => ({
  date,
  kind,
  id,
  change: 'changed',
  version,
});

describe('code changes', () => {
  it('select the specs that open the page a changed component belongs to', () => {
    const specs = specsOf(
      codeAffected(['src/UI/src/app/features/analytics/links/links-panel.component.ts'], ctx),
    );
    assert.ok(specs.includes('e2e/analytics-links.spec.ts'));
    assert.ok(!specs.includes('e2e/timetable.spec.ts'));
  });

  it('select every spec for the shell, global styles, config and e2e helpers', () => {
    for (const f of [
      'src/UI/src/app/shell/shell.component.ts',
      'src/UI/src/styles.scss',
      'src/UI/angular.json',
      'src/UI/e2e/fixtures.ts',
    ]) {
      assert.match(codeAffected([f], ctx).all ?? '', /shell|styles|config|helper/, f);
    }
  });

  it('select a changed spec itself, i18n for a translation and nothing outside src/UI', () => {
    assert.deepEqual(specsOf(codeAffected(['src/UI/e2e/scenes.spec.ts'], ctx)), [
      'e2e/scenes.spec.ts',
    ]);
    assert.deepEqual(specsOf(codeAffected(['src/UI/src/locale/gaps.ro.xlf'], ctx)), [
      'e2e/i18n.spec.ts',
    ]);
    assert.deepEqual(specsOf(codeAffected(['README.md', 'src/API/x.cs'], ctx)), []);
  });
});

describe('data changes since the last passing run', () => {
  const stamp = {
    changelogEntries: 2,
    changelogTop: '2026-12-06 dataset a changed v2',
    hashes: { geo: 'g' },
  };
  const old = [
    { ...entry('a', 'v2', 'dataset', '2026-12-06') },
    { ...entry('b', 'v1', 'dataset', '2026-12-05') },
  ];

  it('are the changelog entries above the recorded ones and the entries whose hash moved', () => {
    const changes = dataChanges([entry('c', 'v3', 'overlay'), ...old], stamp, {
      geo: 'g2',
      twins: 't',
    });
    assert.deepEqual([...changes.ids.keys()], ['c']);
    assert.deepEqual(changes.entries, ['geo', 'twins']);
    const none = dataChanges(old, stamp, { geo: 'g' });
    assert.deepEqual([...none.ids.keys()], []);
    assert.deepEqual(none.entries, []);
  });

  it('are everything without a record, or when the changelog is not the recorded one continued', () => {
    assert.match(dataChanges(old, null, {}).all, /no record/);
    assert.match(dataChanges([entry('x', 'v9')], stamp, {}).all, /does not continue/);
    assert.match(
      dataChanges([entry('c', 'v3'), entry('a', 'v7'), old[1]], stamp, {}).all,
      /does not continue/,
    );
  });

  it('select the specs that name a changed id, never a longer id that starts with it', () => {
    assert.ok(namesId("published.dataset('ro-city-transit')", 'ro-city-transit'));
    assert.ok(!namesId("'ro-city-transit-per-1000'", 'ro-city-transit'));
    const specs = specsOf(
      dataAffected({ ids: new Map([['ro-city-transit', 'changed']]), entries: [] }, ctx),
    );
    assert.ok(specs.includes('e2e/city-transit.spec.ts'));
    assert.ok(!specs.includes('e2e/scenes.spec.ts'));
  });

  it('select the pages that read another published file, or every spec when every page does', () => {
    // The value details dialog shows the links too, so God's Eye and the place pages read them; the shell must not.
    const links = specsOf(dataAffected({ ids: new Map(), entries: ['links.json'] }, ctx));
    assert.ok(links.includes('e2e/analytics-links.spec.ts'));
    assert.ok(links.includes('e2e/timetable.spec.ts'));
    assert.ok(!links.includes('e2e/find.spec.ts'));
    const timetables = specsOf(dataAffected({ ids: new Map(), entries: ['timetables'] }, ctx));
    assert.ok(timetables.includes('e2e/timetable.spec.ts'));
    assert.ok(!timetables.includes('e2e/analytics-links.spec.ts'));
    const scenes = specsOf(dataAffected({ ids: new Map(), entries: ['catalog.json#scenes'] }, ctx));
    assert.ok(scenes.includes('e2e/scenes.spec.ts'));
    assert.ok(CATALOG_PARTS.scenes);
    for (const all of ['catalog.json#countries', 'geo', 'knowledge', 'something-new']) {
      assert.ok(dataAffected({ ids: new Map(), entries: [all] }, ctx).all, all);
    }
  });

  it('opens a page when a spec goes to it', () => {
    assert.ok(opensPage("page.goto('gods-eye?layer=x')", 'gods-eye'));
    assert.ok(opensPage("page.goto('/')", 'dashboard'));
    assert.ok(!opensPage("page.goto('gods-eye-like')", 'gods-eye'));
  });

  it('records the published data: the changelog and a hash per entry it does not cover', () => {
    const stampNow = dataStamp(dataDir());
    assert.ok(stampNow.changelogEntries > 0);
    assert.ok(stampNow.hashes['catalog.json#countries']);
    for (const covered of [
      'datasets',
      'overlays',
      'places',
      'changelog.json',
      'build-report.json',
      'build-freshness.json',
    ]) {
      assert.equal(stampNow.hashes[covered], undefined, covered);
    }
  });
});
