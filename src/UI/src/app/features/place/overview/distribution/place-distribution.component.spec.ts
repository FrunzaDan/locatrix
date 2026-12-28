import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { GeoEntity } from '../../../../interfaces/geography';
import { FakeDataSource, provideFakeData, testDataset } from '../../../../testing/fake-data-source';
import { ScaleReference } from '../../../../shared/colour/color-scale';
import { RowView } from '../../place-dataset.component';
import { PointedPlace } from '../../../../shared/pointed-place/pointed-place.service';
import { PlaceDistributionComponent } from './place-distribution.component';
import { LocatrixDataSource } from '../../../../core/data/data-source.service';
import { withSameNames } from '../../../../testing/same-names';

const PLACE: GeoEntity = {
  id: 'XX1',
  countryCode: 'XX',
  name: 'North',
  level: 'nuts3',
  parentId: 'XX',
};

function view(indicator: Record<string, unknown> = {}): RowView {
  const dataset = testDataset();
  const definition = { ...dataset.indicators[0], ...indicator };
  return {
    row: { dataset, indicator: definition, series: [], entry: {} },
    latest: { period: '2024', value: 100, countryValue: 300 },
    indicatorLink: { commands: ['/datasets', dataset.id], fragment: 'indicator-population' },
  } as unknown as RowView;
}

async function render(
  values: Map<string, number>,
  row: RowView = view(),
  source = new FakeDataSource(),
  reference?: ScaleReference,
) {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: source },
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(PlaceDistributionComponent);
  fixture.componentRef.setInput('place', PLACE);
  fixture.componentRef.setInput('values', values);
  fixture.componentRef.setInput('view', row);
  fixture.componentRef.setInput('period', '2024');
  fixture.componentRef.setInput('reference', reference);
  fixture.componentRef.setInput('parent', { id: 'XX', name: 'Testland' });
  await fixture.whenStable();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, text: () => el.textContent?.replace(/\s+/g, ' ') ?? '' };
}

const VALUES = new Map([
  ['XX1', 100],
  ['XX2', 200],
  ['XX3', 50],
  ['XX4', 400],
  ['XX5', 75],
]);

describe('PlaceDistributionComponent', () => {
  it('draws one dot for each place, hides the drawing from assistive technology and ringed-marks the place', async () => {
    const { el } = await render(VALUES);
    expect(el.querySelectorAll('circle.dot')).toHaveLength(VALUES.size);
    expect(chartSvg(el)?.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelector('.me-ring')).not.toBeNull();
    expect(el.querySelector('.me-label')?.textContent?.trim()).toBe('North');
    expect(el.querySelectorAll('circle.dot.place')).toHaveLength(1);
  });

  it('says where the place sits in words and lists the places just above and below with links', async () => {
    const { el, text } = await render(VALUES);
    expect(el.querySelector('[data-testid="place-distribution-position"]')?.textContent).toMatch(
      /than \d+(\.\d)? ?% of/,
    );
    const links = [...el.querySelectorAll<HTMLAnchorElement>('.near a')].map((a) =>
      a.getAttribute('href'),
    );
    expect(links).toContain('/places/XX2#value-xx-population/population');
    expect(links).toContain('/places/XX5#value-xx-population/population');
    expect(text()).toContain('Just above');
    expect(text()).toContain('Just below');
  });

  it('tells a near place of the same name apart by its parent', async () => {
    const { el } = await render(VALUES, view(), withSameNames(new FakeDataSource()));
    const near = [...el.querySelectorAll('.near a')].map((a) => a.textContent?.trim());
    expect(near).toContain('Alba, West');
  });

  it('draws the reference the map compares with, whatever the period, and credits the source', async () => {
    // The map stepped back to a year whose national value (250) is not the place file's latest (300).
    const { el, text } = await render(
      VALUES,
      view({ aggregation: 'none', unit: '%', decimals: 0 }),
      new FakeDataSource(),
      { value: 250, label: 'Testland', direction: 'higher-is-better', sense: 'better' },
    );
    expect(el.querySelector('.ref-label')?.textContent).toContain('Testland');
    expect(el.querySelector('.ref-label')?.textContent).toContain('250');
    expect(text()).toContain('in 2024');
    expect(el.querySelector('lx-source-chip')?.textContent).toContain('Test statistics');
  });

  it('rings and names the dot another view points at, and points at a near place from its link', async () => {
    const pointed = new PointedPlace();
    TestBed.configureTestingModule({ providers: [{ provide: PointedPlace, useValue: pointed }] });
    const { el, fixture } = await render(VALUES);
    expect(el.querySelector('circle.pointed')).toBeNull();
    const map = {};
    pointed.point(map, 'XX4');
    await fixture.whenStable();
    expect(el.querySelector('circle.pointed')).not.toBeNull();
    expect(el.querySelector('.tip')?.textContent).toContain('400');
    pointed.point(map, null);
    el.querySelector('.near li')!.dispatchEvent(new MouseEvent('mouseenter'));
    expect(pointed.elsewhere(map)).toBe('XX2');
  });

  it('names the parent’s places in the legend', async () => {
    const { text } = await render(VALUES);
    expect(text()).toContain('This place');
    expect(text()).toContain('Every other place');
  });

  it('draws nothing for a sensitive or categorical indicator, or fewer than three places', async () => {
    const sensitive = await render(VALUES, view({ sensitivity: 'identity' }));
    expect(chartSvg(sensitive.el)).toBeNull();
    expect(sensitive.el.querySelector('.near')).toBeNull();
    TestBed.resetTestingModule();
    const categorical = await render(VALUES, view({ categories: [{ code: 1, label: 'A' }] }));
    expect(chartSvg(categorical.el)).toBeNull();
    TestBed.resetTestingModule();
    const few = await render(
      new Map([
        ['XX1', 1],
        ['XX2', 2],
      ]),
    );
    expect(chartSvg(few.el)).toBeNull();
  });
});

/** The chart's svg, not the heading's icon. */
function chartSvg(root: ParentNode): SVGElement | null {
  return Array.from(root.querySelectorAll('svg')).find((s) => !s.closest('lx-icon')) ?? null;
}
