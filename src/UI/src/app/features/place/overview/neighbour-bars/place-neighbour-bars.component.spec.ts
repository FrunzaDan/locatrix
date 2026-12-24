import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { IndicatorSelectComponent } from '../../../../shared/indicators/indicator-select/indicator-select.component';
import { By } from '@angular/platform-browser';
import { provideFakeData, testCatalog, testDataset } from '../../../../testing/fake-data-source';
import { RowView } from '../../place-dataset.component';
import { neighbourBars } from '../place-overview';
import { PlaceNeighbourBarsComponent } from './place-neighbour-bars.component';

const DATASET = testDataset();
const VIEW = {
  row: { dataset: DATASET, indicator: DATASET.indicators[0], series: [] },
  indicatorLink: { commands: ['/datasets', DATASET.id], fragment: 'indicator-population' },
} as unknown as RowView;
const KEY = 'xx-population/population';

async function render(values: Record<string, number>, inputs: Record<string, unknown> = {}) {
  TestBed.configureTestingModule({
    providers: [...provideFakeData(testCatalog([DATASET])), provideRouter([])],
  });
  const fixture = TestBed.createComponent(PlaceNeighbourBarsComponent);
  const all = {
    placeId: 'XX1',
    view: VIEW,
    color: () => 'red',
    period: '2024',
    figures: [{ label: 'Population', items: [{ label: 'Population', value: KEY }] }],
    bars: neighbourBars(new Map(Object.entries(values)), { id: 'XX1', name: 'North' }, [
      { id: 'XX2', name: 'South' },
      { id: 'XX3', name: 'West' },
    ]),
    ...inputs,
  };
  for (const [name, value] of Object.entries(all)) {
    fixture.componentRef.setInput(name, value);
  }
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('PlaceNeighbourBarsComponent (ADR-0121)', () => {
  it('compares the figure with each neighbour over time, and says which figure in the link', async () => {
    const { el } = await render({ XX1: 100, XX2: 200, XX3: 50 });
    const links = [...el.querySelectorAll('[data-testid="neighbour-compare"]')];
    expect(links.map((a) => a.getAttribute('aria-label'))).toEqual([
      'Population over time, with South',
      'Population over time, with West',
    ]);
    expect(decodeURIComponent(links[0].getAttribute('href')!)).toBe(
      `/analytics?tab=compare&indicator=${KEY}&places=XX1,XX2`,
    );
    // The place has nothing to be compared with but itself.
    expect(el.querySelector('.me [data-testid="neighbour-compare"]')).toBeNull();
    expect(el.querySelector('.bar-row a.bar-name')?.getAttribute('href')).toBe(
      `/places/XX2#value-${KEY}`,
    );
  });

  it('passes on the figure picked', async () => {
    const { fixture } = await render({ XX1: 100, XX2: 200 });
    const picked: string[] = [];
    fixture.componentInstance.figurePicked.subscribe((key) => picked.push(key));
    const select = fixture.debugElement.query(By.directive(IndicatorSelectComponent))
      .componentInstance as IndicatorSelectComponent;
    expect(select.value()).toBe(KEY);
    select.valueChange.emit('xx-income/income');
    expect(picked).toEqual(['xx-income/income']);
  });

  it('names the neighbours without a value, marks a flagged one and says why a bar is missing', async () => {
    const flag = { code: 'p', label: 'provisional' };
    const { el } = await render(
      { XX1: 100, XX2: -20 },
      { without: [{ name: 'West' }], flagOf: (id: string) => (id === 'XX2' ? flag : null) },
    );
    expect(text(el.querySelector('[data-testid="neighbours-without"]'))).toBe('No value for West.');
    expect(el.querySelectorAll('lx-value-flag')).toHaveLength(1);
    expect(text(el)).toContain('A value below zero has no bar.');
  });

  it('keeps the picker while values load, when none compares, and for a figure the place lacks', async () => {
    const { el, fixture } = await render({}, { loading: true, notHere: 'Trams' });
    expect(text(el)).toContain('Loading the neighbours’ values…');
    expect(text(el.querySelector('[data-testid="neighbours-not-here"]'))).toBe(
      '“Trams” has no value for this place, so another figure is shown.',
    );
    fixture.componentRef.setInput('loading', false);
    await fixture.whenStable();
    expect(text(el)).toContain('fewer than two of these places have a value');
    expect(el.querySelector('lx-indicator-select')).not.toBeNull();
  });
});
