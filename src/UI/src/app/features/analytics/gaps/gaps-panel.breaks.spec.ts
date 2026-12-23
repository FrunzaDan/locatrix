import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideEchartsCore } from 'ngx-echarts';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { BrokenSeries } from '../../../testing/broken-series';
import { TEST_CONFIG } from '../../../testing/fake-data-source';
import { PanelUrlReport } from '../analytics-url-state';
import { GapsUrlState } from '../gaps-url-state';
import { GapsPanelComponent } from './gaps-panel.component';

/** Catching up and the change of a measure across a break in the series (ADR-0106). */
describe('GapsPanelComponent across a break in the series', () => {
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

  async function open(inputs: Record<string, string>) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: APP_CONFIG, useValue: TEST_CONFIG },
        { provide: LocatrixDataSource, useValue: new BrokenSeries() },
        provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
      ],
    });
    const fixture = TestBed.createComponent(GapsPanelComponent);
    const reports: PanelUrlReport<GapsUrlState>[] = [];
    fixture.componentInstance.stateChange.subscribe((r) => reports.push(r));
    for (const [name, value] of Object.entries({ gapind: 'xx-frost/frost', ...inputs })) {
      fixture.componentRef.setInput(name, value);
    }
    const stable = async () => {
      for (let i = 0; i < 5; i++) {
        await fixture.whenStable();
        fixture.detectChanges();
      }
    };
    await stable();
    const el = fixture.nativeElement as HTMLElement;
    return {
      stable,
      state: () => reports.at(-1)!.state,
      text: () => el.textContent!.replace(/\s+/g, ' '),
      chips: () =>
        (
          fixture.componentInstance as unknown as { catchChips: () => { n: string } | null }
        ).catchChips(),
      pick: () =>
        [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
          b.textContent?.includes('Compare from 2023'),
        ),
    };
  }

  it('starts catching up at the first year of the new method', async () => {
    const page = await open({ gapcatch: '1' });
    expect(page.state().from).toBe('2023');
    expect(page.chips()?.n).toBe('5');
    expect(page.pick()).toBeUndefined();
  });

  it('gives no figure from a start before the break, says why, and offers the nearest start', async () => {
    const page = await open({ gapcatch: '1', gapfrom: '2022' });
    expect(page.state().from).toBe('2022');
    expect(page.chips()).toBeNull();
    expect(page.text()).toContain('the method changed in 2023');
    page.pick()!.click();
    await page.stable();
    expect(page.state().from).toBe('2023');
    expect(page.chips()?.n).toBe('5');
  });

  it('counts the change of a measure from the new method, and says so', async () => {
    const page = await open({});
    expect(page.text()).toContain('From 2023, when the method changed');
  });
});
