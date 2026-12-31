import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { provideDistance } from '../../testing/test-distance';
import { AnalyticsComponent } from './analytics.component';

async function open(url: string, offered: boolean) {
  TestBed.configureTestingModule({
    providers: [
      ...provideDistance(offered),
      provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
      provideRouter(
        [{ path: 'analytics', component: AnalyticsComponent }],
        withComponentInputBinding(),
      ),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  for (let i = 0; i < 6; i++) {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }
  const element = harness.routeNativeElement as HTMLElement;
  return {
    labels: () => [...element.querySelectorAll('[role="tab"]')].map((t) => t.textContent.trim()),
    selected: () => element.querySelector('[role="tab"][aria-selected="true"]')!.textContent.trim(),
    notice: () => element.querySelector('lx-link-notice')!.textContent,
    url: () => TestBed.inject(Router).url,
  };
}

describe('Analytics: the Distance tab is there only where the distances are (ADR-0146)', () => {
  beforeAll(() => {
    const observer = class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    };
    vi.stubGlobal('ResizeObserver', observer);
    vi.stubGlobal('IntersectionObserver', observer);
  });
  afterAll(() => vi.unstubAllGlobals());

  it('stands after Groups and opens from a link', async () => {
    const page = await open('/analytics?tab=distance', true);
    const labels = page.labels();
    expect(labels).toHaveLength(10);
    expect(labels[labels.findIndex((l) => l.endsWith('Groups')) + 1]).toContain('Distance');
    expect(page.selected()).toContain('Distance');
    expect(page.url()).toContain('tab=distance');
  });

  it('leaves the other tabs where they were when it joins them', async () => {
    const page = await open('/analytics?tab=links', true);
    expect(page.selected()).toContain('Links found');
    expect(page.url()).toContain('tab=links');
  });

  it('is not offered without the view: a link to it says so and opens the first tab', async () => {
    const page = await open('/analytics?tab=distance', false);
    expect(page.labels()).toHaveLength(9);
    expect(page.labels().some((l) => l.includes('Distance'))).toBe(false);
    expect(page.selected()).toContain('Over time');
    expect(page.notice()).toContain('“distance” is not a tab of this page');
  });
});
