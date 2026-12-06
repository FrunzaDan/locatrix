import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideEchartsCore } from 'ngx-echarts';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { provideFakeData } from '../../../testing/fake-data-source';
import { SeriesBreakDataSource } from '../../../testing/flagged-data';
import { LineChartComponent } from '../../../shared/charts/line-chart/line-chart.component';
import { ComparePanelComponent } from './compare-panel.component';

describe('ComparePanelComponent source flags', () => {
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

  it('shows flagged values in words in the table and passes the flags to the chart', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: new SeriesBreakDataSource() },
        provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
      ],
    });
    const fixture = TestBed.createComponent(ComparePanelComponent);
    fixture.componentRef.setInput('indicator', 'xx-population/population');
    fixture.componentRef.setInput('places', 'XX1,XX');
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
    const el = fixture.nativeElement as HTMLElement;
    const rows = [...el.querySelectorAll('tbody tr')].map((r) =>
      [...r.querySelectorAll('th, td')].map((c) => c.textContent?.replace(/\s+/g, ' ').trim()),
    );
    expect(rows).toEqual([
      ['2024', '100 people Source flag: provisional', '300 people Source flag: provisional'],
      ['2023', '95 people Source flag: break in time series', '295 people'],
      ['2022', '–', '290 people'],
    ]);
    expect(el.querySelector('td lx-value-flag')?.getAttribute('title')).toBe(
      'Source flag “p”: provisional',
    );
    expect(el.querySelector('.table-wrap + .flag-legend')?.textContent?.trim()).toBe(
      'Flags set by the source: b = break in time series; p = provisional.',
    );
    const chart = fixture.debugElement.query(By.directive(LineChartComponent))
      .componentInstance as LineChartComponent;
    const north = chart.series().find((s) => s.id === 'XX1');
    expect(north?.points.map((p) => p.flag?.code ?? null)).toEqual(['b', 'p']);
  });

  it('adds a flag column after each place in the CSV when the source flags a compared value', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: new SeriesBreakDataSource() },
        provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
      ],
    });
    const fixture = TestBed.createComponent(ComparePanelComponent);
    fixture.componentRef.setInput('indicator', 'xx-population/population');
    fixture.componentRef.setInput('places', 'XX1,XX');
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLButtonElement>('.table-head button')!
        .click();
    } finally {
      vi.restoreAllMocks();
    }
    const lines = (await blobs[0].text()).replace('\uFEFF', '').split('\r\n');
    expect(lines[0]).toMatch(
      /^period,[^,]+ \(XX1\),[^,]+ \(XX1\) flag,[^,]+ \(XX\),[^,]+ \(XX\) flag$/,
    );
    expect(lines.slice(1, 4)).toEqual([
      '2024,100,provisional,300,provisional',
      '2023,95,break in time series,295,',
      '2022,,,290,',
    ]);
  });
});
