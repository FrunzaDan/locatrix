import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { GodsEyeFollow } from './follow/gods-eye-follow.service';
import { TIMETABLE_TRAINS_LAYER, TimetableClock } from './timetable/timetable-clock.service';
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
      harness,
      el: harness.routeNativeElement as HTMLElement,
      router,
      stable,
      clock: TestBed.inject(TimetableClock),
      trains: () => router.parseUrl(router.url).queryParamMap.get('trains'),
      param: (key: string) => router.parseUrl(router.url).queryParamMap.get(key),
    };
  }

  const notice = (el: HTMLElement) =>
    el.querySelector('lx-link-notice [role="status"]')?.textContent ?? '';

  it('says that the timetable does not cover the link’s date, and which day it shows', async () => {
    const { el, clock } = await openTrains('/gods-eye?trains=1&tdate=2020-01-01');
    expect(clock.date()).toBe('2026-12-13');
    expect(notice(el)).toContain('The timetable does not cover 1 Jan 2020');
    expect(notice(el)).toContain('(it is valid 13 Dec 2026 – 11 Dec 2027)');
    expect(notice(el)).toContain('the scheduled clock shows 13 Dec 2026.');
  });

  it('says it when the timetable loads later, once, and never about a date the reader chose', async () => {
    const { el, stable, clock } = await openTrains('/gods-eye?tdate=2030-01-01');
    expect(notice(el)).toBe('');
    clock.want();
    await stable();
    expect(notice(el)).toContain('the scheduled clock shows 11 Dec 2027.');
    el.querySelector<HTMLButtonElement>('lx-link-notice button')!.click();
    await stable();
    clock.chosenDate.set('2031-01-01');
    await stable();
    expect(notice(el)).toBe('');
  });

  it('keeps the trains a link asks for while a card follows one of them', async () => {
    for (const asked of [false, true]) {
      const { harness, stable, clock } = await openTrains('/gods-eye');
      const follow = harness.fixture.debugElement
        .query((e) => e.componentInstance instanceof GodsEyeComponent)
        .injector.get(GodsEyeFollow);
      follow.followFrom({ layerId: TIMETABLE_TRAINS_LAYER, featureId: 'x' }, () =>
        clock.setEnabled(true),
      );
      expect(follow.trainsLent()).toBe(true);
      if (asked) {
        await harness.navigateByUrl('/gods-eye?trains=1');
        await stable();
      }
      follow.clear();
      expect(clock.enabled()).toBe(asked);
      TestBed.resetTestingModule();
    }
  });

  it('says nothing about a date the timetable covers', async () => {
    const { el, clock } = await openTrains('/gods-eye?trains=1&tdate=2026-12-22');
    expect(clock.date()).toBe('2026-12-22');
    expect(notice(el)).toBe('');
  });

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
