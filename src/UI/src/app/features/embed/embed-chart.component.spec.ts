import { provideEchartsCore } from 'ngx-echarts';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { LineChartComponent } from '../../shared/charts/line-chart/line-chart.component';
import { FakeDataSource, provideFakeData } from '../../testing/fake-data-source';
import { placeCatalog } from '../../testing/place-fixture';
import { EmbedChartComponent } from './embed-chart.component';
import { withSameNames } from '../../testing/same-names';

async function open(url: string, source = new FakeDataSource(placeCatalog())) {
  const catalog = placeCatalog();
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(catalog),
      provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
      { provide: LocatrixDataSource, useValue: source },
      provideRouter(
        [{ path: 'embed/chart', component: EmbedChartComponent }],
        withComponentInputBinding(),
      ),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, EmbedChartComponent);
  for (let i = 0; i < 3; i++) {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }
  return {
    el: harness.routeNativeElement as HTMLElement,
    chart: () =>
      harness.fixture.debugElement.query(By.directive(LineChartComponent))?.componentInstance as
        LineChartComponent | undefined,
  };
}

describe('EmbedChartComponent', () => {
  beforeAll(() =>
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    ),
  );
  afterAll(() => vi.unstubAllGlobals());

  it('draws the place series with its title, range, credits, disclaimer and an absolute link', async () => {
    const { el, chart } = await open('/embed/chart?place=XX1&dataset=xx-income&indicator=income');
    const line = chart()!;
    expect(line.series()).toHaveLength(1);
    expect(line.series()[0].points.map((p) => p.value)).toEqual([900, 1200]);
    // The flagged value keeps its flag for the chart to mark.
    expect(line.series()[0].points[1].flag?.code).toBe('p');
    expect(el.querySelector('h1')?.textContent).toContain('Income per person, North');
    expect(el.querySelector('.sub')?.textContent).toContain('2022 – 2024');
    expect(el.querySelector('lx-source-attribution')?.textContent).toContain('Test office');
    expect(el.querySelector('lx-data-disclaimer')?.textContent).toContain('Not affiliated');
    const link = el.querySelector<HTMLAnchorElement>('a.view-link')!;
    expect(link.target).toBe('_blank');
    expect(new URL(link.href).pathname.endsWith('/places/XX1')).toBe(true);
    expect(el.querySelector('button, input, select, nav')).toBeNull();
  });

  it('gives the chart the years the dataset publishes, so a missing one is a gap', async () => {
    const { chart } = await open('/embed/chart?place=XX1&dataset=xx-income&indicator=income');
    const income = placeCatalog().datasets.find((d) => d.id === 'xx-income')!;
    expect(chart()!.resolution()).toBe(income.temporalResolution);
    expect(chart()!.periods()).toEqual(income.periods);
  });

  it('names a place with its parent when another has the same name', async () => {
    const source = withSameNames(new FakeDataSource(placeCatalog()));
    const { el } = await open('/embed/chart?place=XX1&dataset=xx-income&indicator=income', source);
    expect(el.querySelector('h1')?.textContent).toContain('Income per person, Alba, East');
  });

  it('says plainly that the address lacks a place, a dataset or an indicator', async () => {
    const { el } = await open('/embed/chart');
    expect(el.querySelector('.problem')?.textContent).toContain(
      'needs a place, a dataset and an indicator',
    );
    expect(el.querySelector('lx-line-chart')).toBeNull();
  });

  it('says plainly that the place does not exist', async () => {
    const { el } = await open('/embed/chart?place=ZZ&dataset=xx-income&indicator=income');
    expect(el.querySelector('.problem')?.textContent).toContain('no such place');
  });

  it('says plainly that the place has no values of the indicator', async () => {
    const { el } = await open('/embed/chart?place=XX1&dataset=xx-income&indicator=nope');
    expect(el.querySelector('.problem')?.textContent).toContain('no values of that indicator');
  });
});
