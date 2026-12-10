import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { IndicatorDefinition } from '../../../../interfaces/catalog';
import { GeoEntity } from '../../../../interfaces/geography';
import { provideFakeData } from '../../../../testing/fake-data-source';
import { RowView } from '../../place-dataset.component';
import { SectionView } from '../../place-page.views';
import { leftOutLine, PlaceChangesComponent } from './place-changes.component';

const NORTH: GeoEntity = {
  id: 'XX1',
  countryCode: 'XX',
  name: 'North',
  level: 'nuts3',
  parentId: 'XX',
  codes: [],
};

function row(
  dataset: string,
  indicator: Partial<IndicatorDefinition> & { id: string },
  points: readonly (readonly [string, number, string?])[],
  explore = true,
): RowView {
  const definition: IndicatorDefinition = {
    name: `Name of ${indicator.id}`,
    unit: 'persons',
    aggregation: 'sum',
    decimals: 0,
    derivedLevels: [],
    ...indicator,
  };
  const series = points.map(([period, value, flag]) => ({ period, value, flag: flag ?? null }));
  const last = series.at(-1)!;
  return {
    row: {
      dataset: {
        id: dataset,
        indicators: [definition],
        sourceIds: ['src-a'],
        temporalResolution: 'annual',
        flags: [{ code: 'b', label: 'break in time series', seriesBreak: true }],
      },
      indicator: definition,
      series,
    },
    latest: { period: last.period, value: last.value, of: 10 },
    meter: 0.5,
    explore: explore
      ? { dataset, indicator: indicator.id, level: 'nuts3', place: 'XX1', period: last.period }
      : null,
    from: null,
  } as unknown as RowView;
}

function section(id: string, rows: RowView[]): SectionView {
  return {
    id,
    name: id,
    notes: [],
    sources: [],
    datasets: rows.map((r) => ({
      dataset: r.row.dataset,
      rows: [r],
      compositions: [],
      from: null,
      sources: [],
    })),
    children: [],
  };
}

async function render(sections: SectionView[]): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    imports: [PlaceChangesComponent],
    providers: [...provideFakeData(), provideRouter([])],
  });
  const fixture = TestBed.createComponent(PlaceChangesComponent);
  fixture.componentRef.setInput('place', NORTH);
  fixture.componentRef.setInput('sections', sections);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

const text = (el: Element | null | undefined) =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('PlaceChangesComponent', () => {
  it('shows each move with both published values, the computed change, and its links', async () => {
    const el = await render([
      section('economy', [
        row('gdp', { id: 'gdp', unit: 'percent', decimals: 1, direction: 'higher-is-better' }, [
          ['2022', 10],
          ['2023', 12.5],
        ]),
      ]),
      section('population', [
        row(
          'people',
          { id: 'people' },
          [
            ['2023', 2000],
            ['2024', 1500],
          ],
          false,
        ),
      ]),
    ]);
    expect(text(el.querySelector('h2'))).toBe('What changed');
    expect(text(el.querySelector('.lx-card-subtitle'))).toContain('(b − a) / a × 100');
    expect([...el.querySelectorAll('.year-mark')].map(text)).toEqual(['2024', '2023']);

    const entries = [...el.querySelectorAll('[data-testid="place-change"]')];
    expect(entries.length).toBe(2);
    const [people, gdp] = entries;
    // Without a better side: "lower" in words, ochre, never red.
    expect(text(people.querySelector('.change'))).toBe('-25.0 % lower');
    expect(people.querySelector('.change')?.classList).toContain('lx-verdict-lower');
    expect(people.querySelectorAll('[data-testid="place-change-explore"]').length).toBe(0);
    expect(text(people.querySelector('.ends'))).toContain('2023: 2,000 people');

    // With a better side: "better" and green; both values as the page formats them, each to Explore at its period.
    expect(text(gdp.querySelector('.change'))).toBe('+25.0 % better');
    expect(gdp.querySelector('.change')?.classList).toContain('lx-verdict-better');
    const values = [...gdp.querySelectorAll('[data-testid="place-change-explore"]')];
    expect(values.map(text)).toEqual(['10.0 %', '12.5 %']);
    expect(values[0].getAttribute('href')).toBe(
      '/explore?dataset=gdp&indicator=gdp&level=nuts3&period=2022&place=XX1',
    );
    expect(values[1].getAttribute('href')).toContain('period=2023');
    const tab = gdp.querySelector('[data-testid="place-change-tab"]');
    expect(text(tab)).toBe('Name of gdp');
    expect(tab?.getAttribute('href')).toBe('/?tab=economy#place-ds-gdp');
    expect(gdp.querySelector('lx-source-chip')).not.toBeNull();
    expect(el.querySelector('[data-testid="place-changes-left-out"]')).toBeNull();
  });

  it('says what it left out in one muted line', async () => {
    const el = await render([
      section('s', [
        row('a', { id: 'a' }, [
          ['2019', 100],
          ['2020', 110, 'b'],
          ['2022', 120],
          ['2023', 130],
        ]),
      ]),
    ]);
    expect(el.querySelectorAll('[data-testid="place-change"]').length).toBe(1);
    expect(text(el.querySelector('[data-testid="place-changes-left-out"]'))).toBe(
      'Pairs of values not shown: 1 across a break in the series; 1 with a flagged value.',
    );
  });

  it('shows nothing without a pair of values', async () => {
    const el = await render([section('s', [row('a', { id: 'a' }, [['2023', 1]])])]);
    expect(el.querySelector('section')).toBeNull();
  });

  it('words every reason', () => {
    expect(leftOutLine({ breaks: 0, flagged: 0, gaps: 0, base: 0 })).toBeNull();
    expect(leftOutLine({ breaks: 0, flagged: 2, gaps: 0, base: 1 })).toBe(
      'Pairs of values not shown: 2 with a flagged value; 1 from a value of 0 or below.',
    );
  });
});
