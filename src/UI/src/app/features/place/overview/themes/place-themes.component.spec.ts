import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { LocatrixDataSource } from '../../../../core/data/data-source.service';
import { Catalog } from '../../../../interfaces/catalog';
import { GeoEntity } from '../../../../interfaces/geography';
import { KnowledgeArtifact } from '../../../../interfaces/knowledge';
import {
  FakeDataSource,
  provideFakeData,
  TEST_EXAMPLES,
} from '../../../../testing/fake-data-source';
import { placeCatalog } from '../../../../testing/place-fixture';
import { TEST_KNOWLEDGE } from '../../../../testing/test-knowledge';
import { RowView } from '../../place-dataset.component';
import { SectionView } from '../../place-page.views';
import { PlaceThemesComponent } from './place-themes.component';

const NORTH: GeoEntity = {
  id: 'XX1',
  countryCode: 'XX',
  name: 'North',
  level: 'nuts3',
  parentId: 'XX',
};

function catalogWithKnowledge(): Catalog {
  const catalog = placeCatalog();
  return {
    ...catalog,
    countries: catalog.countries.map((c) => ({ ...c, knowledge: 'knowledge/XX.json' })),
  };
}

function view(catalog: Catalog, id: string, value: string, more: Partial<RowView> = {}): RowView {
  const dataset = catalog.datasets.find((d) => d.id === id)!;
  const indicator = dataset.indicators[0];
  return {
    row: { dataset, indicator, series: [{ period: '2024', value: 1, flag: null }] },
    latest: { period: '2024', value: 1, of: 2, rank: 1, percentile: 100 },
    value,
    period: '2024',
    flag: null,
    comparison: null,
    rank: 'Highest of 2',
    percentile: 'Higher than 100% of regions',
    bandRank: null,
    from: null,
    place: NORTH,
    indicatorLink: { commands: ['/datasets', id], fragment: `indicator-${indicator.id}` },
    ...more,
  } as unknown as RowView;
}

async function render(
  knowledge: KnowledgeArtifact | null,
  rows: (catalog: Catalog) => RowView[],
  place: GeoEntity = NORTH,
): Promise<{ el: HTMLElement; source: FakeDataSource; stable: () => Promise<unknown> }> {
  const catalog = catalogWithKnowledge();
  const source = new FakeDataSource(catalog);
  source.knowledgeValue = knowledge;
  // The test's plain pair, at the regions' level.
  source.examplesValue = {
    ...TEST_EXAMPLES,
    correlations: TEST_EXAMPLES.correlations.map((c) => ({ ...c, level: 'nuts3' })),
  };
  TestBed.configureTestingModule({
    imports: [PlaceThemesComponent],
    providers: [
      ...provideFakeData(catalog),
      { provide: LocatrixDataSource, useValue: source },
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(PlaceThemesComponent);
  fixture.componentRef.setInput('place', place);
  fixture.componentRef.setInput('sections', [
    { datasets: rows(catalog).map((r) => ({ from: r.from, rows: [r] })), children: [] },
  ] as unknown as SectionView[]);
  await fixture.whenStable();
  return { el: fixture.nativeElement as HTMLElement, source, stable: () => fixture.whenStable() };
}

const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('PlaceThemesComponent (ADR-0100)', () => {
  it('answers each step with the place’s value, the larger area’s named as such, or says there is none', async () => {
    const { el } = await render(TEST_KNOWLEDGE, (c) => [
      view(c, 'xx-population', '300 persons'),
      view(c, 'xx-income', '900 EUR', {
        from: { id: 'XX', name: 'Testland', level: 'country' },
        rank: null,
        percentile: null,
      } as Partial<RowView>),
    ]);
    const steps = [...el.querySelectorAll('[data-testid="place-theme-step"]')].map(text);
    expect(steps).toHaveLength(3);
    // The first question has a picture of what it counts, for the eye only.
    const lead = el.querySelector('[data-testid="place-theme-step"] .ask lx-icon');
    expect(lead?.getAttribute('aria-hidden')).toBe('true');
    expect(steps[0]).toContain('How many people live here?300 persons');
    expect(steps[0]).toContain('Higher than 100% of regions (Highest of 2)');
    expect(steps[1]).toContain(
      'None of the sources used on this site publishes this for this place.',
    );
    // The first leading indicator is not in the catalog: the next one answers.
    expect(steps[2]).toContain('900 EUR');
    expect(steps[2]).toContain('this is the value of Testland');
  });

  it('says why a figure is withheld, and shows the counts behind a small group’s share (ADR-0102, ADR-0103)', async () => {
    const themes = TEST_KNOWLEDGE.themes.map((t) => ({
      ...t,
      steps: t.steps.map((s) => ({ ...s, none: { en: 'Withheld: it may be too long.' } })),
    }));
    const { el } = await render({ ...TEST_KNOWLEDGE, themes }, (c) => [
      view(c, 'xx-population', '27.3 %', {
        counts: '3 of 11 candidates',
        pooled: '2024–2026 together: 12 of 34 candidates (35.3 %)',
        rank: null,
        percentile: null,
      }),
    ]);
    const steps = [...el.querySelectorAll('[data-testid="place-theme-step"]')].map(text);
    expect(steps[0]).toContain('3 of 11 candidates');
    expect(steps[0]).toContain('2024–2026 together: 12 of 34 candidates (35.3 %)');
    expect(steps[1]).toContain('Withheld: it may be too long.');
    expect(steps[1]).not.toContain('None of the sources');
  });

  it('never says a figure is withheld at a level no source publishes it for', async () => {
    const themes = TEST_KNOWLEDGE.themes.map((t) => ({
      ...t,
      steps: t.steps.map((s) => ({ ...s, none: { en: 'Withheld: it may be too long.' } })),
    }));
    const { el } = await render({ ...TEST_KNOWLEDGE, themes }, () => [], {
      ...NORTH,
      level: 'nuts2',
    });
    const steps = [...el.querySelectorAll('[data-testid="place-theme-step"]')].map(text);
    expect(steps[1]).toContain(
      'None of the sources used on this site publishes this for this place.',
    );
  });

  it('offers the connected data under a value that has some, and reads no patterns for it', async () => {
    const lone: KnowledgeArtifact = { ...TEST_KNOWLEDGE, relations: [] };
    const rows = (c: Catalog) => [view(c, 'xx-population', '300 persons')];
    const links = vi.spyOn(FakeDataSource.prototype, 'links');
    onTestFinished(() => links.mockRestore());
    const { el } = await render(TEST_KNOWLEDGE, rows);
    const offers = [...el.querySelectorAll('[data-testid="value-details-connected"]')];
    expect(offers.map(text)).toEqual(['What is it connected to?']);
    expect(offers[0].getAttribute('aria-label')).toMatch(
      /^What is it connected to\? .*North, 2024$/,
    );
    expect(links).not.toHaveBeenCalled();

    TestBed.resetTestingModule();
    const without = await render(lone, rows);
    expect(without.el.querySelector('[data-testid="value-details-connected"]')).toBeNull();
  });

  it('sets a written question beside the step, with the place’s other figure and the chart it opens', async () => {
    const { el } = await render(TEST_KNOWLEDGE, (c) => [
      view(c, 'xx-population', '300 persons'),
      view(c, 'xx-doctors', '12 persons'),
    ]);
    const questions = [...el.querySelectorAll('.question')];
    expect(questions).toHaveLength(1);
    expect(text(questions[0])).toContain('The other figure here is 12 persons (Doctors, 2024).');
    const href = questions[0].querySelector('a')!.getAttribute('href')!;
    expect(href).toContain('/analytics?tab=correlation');
    expect(href).toContain('level=nuts3');
    expect(text(el)).toContain('does not show that one thing causes the other');
  });

  const second = { ...TEST_KNOWLEDGE.themes[0], id: 'second', title: { en: 'Second' } };
  const two = { ...TEST_KNOWLEDGE, themes: [...TEST_KNOWLEDGE.themes, second] };
  const pressed = (el: HTMLElement) =>
    [...el.querySelectorAll('.theme')].map((b) => b.getAttribute('aria-pressed'));

  it('shows a button per theme only when there are several, and names the one picked in the address', async () => {
    const { el, stable } = await render(two, (c) => [view(c, 'xx-population', '300 persons')]);
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('.theme')];
    expect(buttons.map(text)).toEqual(['Health', 'Second']);
    expect(pressed(el)).toEqual(['true', 'false']);
    buttons[1].click();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/?topic=second'));
    await stable();
    expect(pressed(el)).toEqual(['false', 'true']);
  });

  it('opens the theme the address names, and the first for one it does not know', async () => {
    const { el, stable } = await render(two, (c) => [view(c, 'xx-population', '300 persons')]);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/?topic=second');
    await stable();
    expect(pressed(el)).toEqual(['false', 'true']);
    await router.navigateByUrl('/?topic=gone');
    await stable();
    expect(pressed(el)).toEqual(['true', 'false']);
  });

  it('says when the file could not be read, and reads it again', async () => {
    const { el, source, stable } = await render(null, (c) => [
      view(c, 'xx-population', '300 persons'),
    ]);
    expect(text(el)).toContain('could not be loaded');
    source.knowledgeValue = TEST_KNOWLEDGE;
    el.querySelector<HTMLButtonElement>('.link-button')!.click();
    await stable();
    expect(text(el)).toContain('Understand this place');
  });
});
