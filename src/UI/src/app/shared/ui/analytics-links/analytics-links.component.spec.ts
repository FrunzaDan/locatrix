import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { StandoutsArtifact } from '../../../interfaces/standouts';
import { FakeDataSource, TEST_CONFIG, testCatalog } from '../../../testing/fake-data-source';
import { TEST_LINK_DATASETS } from '../../../testing/test-links';
import { TEST_STANDOUTS } from '../../../testing/test-standouts';
import { AnalyticsLinksComponent } from './analytics-links.component';

class StandoutsSource extends FakeDataSource {
  reads = 0;
  fails = false;
  constructor() {
    super(testCatalog([...TEST_LINK_DATASETS]));
  }
  controls = TEST_STANDOUTS.controls;
  override standouts(): Observable<StandoutsArtifact> {
    this.reads++;
    return this.fails
      ? throwError(() => new Error('offline'))
      : of({ ...TEST_STANDOUTS, controls: this.controls });
  }
}

describe('AnalyticsLinksComponent (ADR-0125)', () => {
  async function render(inputs: Record<string, unknown> = {}, source = new StandoutsSource()) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: LocatrixDataSource, useValue: source },
        { provide: APP_CONFIG, useValue: TEST_CONFIG },
      ],
    });
    const fixture = TestBed.createComponent(AnalyticsLinksComponent);
    const all = {
      indicator: { datasetId: 'xx-doctors', indicatorId: 'doctors' },
      level: 'nuts3',
      values: 42,
      period: '2023',
      ...inputs,
    };
    for (const [k, v] of Object.entries(all)) {
      fixture.componentRef.setInput(k, v);
    }
    const followed = vi.fn();
    fixture.componentInstance.followed.subscribe(followed);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const hrefs = [...el.querySelectorAll('a')].map((a) =>
      decodeURIComponent(a.getAttribute('href') ?? ''),
    );
    return { el, hrefs, source, followed };
  }

  it('leads to each tab at the figure, the level and the period', async () => {
    const { hrefs, source } = await render();
    expect(hrefs).toEqual([
      '/analytics?tab=relations&rlevel=nuts3&rind=xx-doctors/doctors',
      '/analytics?tab=groups&gind=xx-doctors/doctors&glevel=nuts3&gperiod=2023',
      '/analytics?tab=gaps&gapind=xx-doctors/doctors&gaplevel=nuts3&gapperiod=2023',
      '/analytics?tab=clusters&clind=xx-doctors/doctors&cllevel=nuts3&clperiod=2023',
    ]);
    // Without a place the file of the controls is not read.
    expect(source.reads).toBe(0);
  });

  it('asks how unusual a place is, and keeps the place', async () => {
    const { el, hrefs } = await render({ place: 'XX1' });
    expect(hrefs.at(-1)).toBe(
      '/analytics?tab=standouts&soind=xx-doctors/doctors&solevel=nuts3&soperiod=2023&soplace=XX1',
    );
    expect(el.querySelector('[data-question="standouts"]')?.textContent).toContain('North');
  });

  it('leaves it out for a figure of a dataset the build fits on, by the stand-outs file', async () => {
    const source = new StandoutsSource();
    const doctors = { datasetId: 'xx-doctors', indicatorId: 'doctors', period: '2024' };
    source.controls = [{ id: 'wealth', indicator: doctors }];
    expect((await render({ place: 'XX1' }, source)).hrefs.length).toBe(4);
  });

  it('leaves that question out for a place of another level, or when its file does not load', async () => {
    expect((await render({ place: 'XX' })).hrefs.length).toBe(4);
    TestBed.resetTestingModule();
    const offline = new StandoutsSource();
    offline.fails = true;
    expect((await render({ place: 'XX1' }, offline)).hrefs.length).toBe(4);
  });

  it('draws nothing while it is unknown whether a tab can show the figure', async () => {
    expect((await render({ values: null })).el.querySelector('nav')).toBeNull();
    TestBed.resetTestingModule();
    const unknown = { datasetId: 'xx-none', indicatorId: 'none' };
    expect((await render({ indicator: unknown })).el.querySelector('nav')).toBeNull();
  });

  it('says when a link is followed, for the dialog that holds it', async () => {
    const { el, followed } = await render();
    el.querySelector('a')!.click();
    expect(followed).toHaveBeenCalledOnce();
  });
});
