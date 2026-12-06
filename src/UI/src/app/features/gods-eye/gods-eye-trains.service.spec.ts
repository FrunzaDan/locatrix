import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TimetableClock } from './timetable/timetable-clock.service';
import { provideFakeData } from '../../testing/fake-data-source';
import { timetableCatalog } from '../../testing/test-timetable-catalog';
import { GodsEyeComponent } from './gods-eye.component';

// God's Eye scheduled trains in the link (GodsEyeTrains).

describe("God's Eye scheduled trains in the link", () => {
  @Component({ template: '' })
  class OtherPage {}

  async function openTrains(url: string) {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(timetableCatalog()),
        provideRouter(
          [
            { path: 'gods-eye', component: GodsEyeComponent },
            { path: 'other', component: OtherPage },
          ],
          withComponentInputBinding(),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, GodsEyeComponent);
    const stable = async () => {
      for (let i = 0; i < 3; i++) {
        await harness.fixture.whenStable();
        harness.detectChanges();
      }
    };
    await stable();
    const router = TestBed.inject(Router);
    return {
      el: harness.routeNativeElement as HTMLElement,
      router,
      stable,
      clock: TestBed.inject(TimetableClock),
      trains: () => router.parseUrl(router.url).queryParamMap.get('trains'),
      param: (key: string) => router.parseUrl(router.url).queryParamMap.get(key),
    };
  }

  it('switches the trains on from a link and keeps the switch in the link', async () => {
    const { el, stable, clock, trains } = await openTrains('/gods-eye?trains=1');
    expect(clock.enabled()).toBe(true);
    expect(trains()).toBe('1');
    const toggle = () =>
      el.querySelector<HTMLButtonElement>('lx-gods-eye-timetable mat-slide-toggle button')!;
    expect(toggle().getAttribute('aria-checked')).toBe('true');

    toggle().click();
    await stable();
    expect(clock.enabled()).toBe(false);
    expect(trains()).toBeNull();
    toggle().click();
    await stable();
    expect(clock.enabled()).toBe(true);
    expect(trains()).toBe('1');
  });

  it('restores the clock from tdate and ttime and writes it back while the trains are on', async () => {
    const { stable, clock, param, router } = await openTrains(
      '/gods-eye?trains=1&tdate=2026-12-14&ttime=2345',
    );
    expect(clock.chosenDate()).toBe('2026-12-14');
    expect(clock.chosenSeconds()).toBe(23 * 3600 + 45 * 60);
    expect(param('tdate')).toBe('2026-12-14');
    expect(param('ttime')).toBe('2345');

    clock.chosenSeconds.set(8 * 3600 + 5 * 60);
    await stable();
    expect(param('ttime')).toBe('0805');
    expect(param('tdate')).toBe('2026-12-14');

    clock.resetToNow();
    await stable();
    expect(param('ttime')).toBeNull();
    expect(param('tdate')).toBeNull();

    // An invalid value is no clock; the trains off write no clock.
    await router.navigateByUrl('/gods-eye?trains=1&tdate=2026-13-45&ttime=9999');
    await stable();
    expect(clock.chosenDate()).toBeNull();
    expect(clock.chosenSeconds()).toBeNull();
    clock.chosenSeconds.set(3600);
    clock.setEnabled(false);
    await stable();
    expect(param('ttime')).toBeNull();
  });

  it('follows a link without trains, and switches them off when the page goes', async () => {
    const { router, stable, clock, trains } = await openTrains('/gods-eye');
    expect(clock.enabled()).toBe(false);
    expect(trains()).toBeNull();
    clock.setEnabled(true);
    await stable();
    expect(trains()).toBe('1');

    await router.navigateByUrl('/gods-eye?layer=none');
    await stable();
    expect(clock.enabled()).toBe(false);

    clock.setEnabled(true);
    await stable();
    await router.navigateByUrl('/other');
    await stable();
    expect(clock.enabled()).toBe(false);
  });
});
