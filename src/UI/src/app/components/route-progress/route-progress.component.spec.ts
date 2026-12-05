import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ROUTE_PROGRESS_DELAY_MS, RouteProgressComponent } from './route-progress.component';

@Component({ template: '' })
class PageComponent {}

describe('RouteProgressComponent', () => {
  it('shows the bar only when a navigation is slower than the delay', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<boolean>((resolve) => (release = () => resolve(true)));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'slow', component: PageComponent, canActivate: [() => gate] },
          { path: 'fast', component: PageComponent },
        ]),
      ],
    });
    const fixture = TestBed.createComponent(RouteProgressComponent);
    const router = TestBed.inject(Router);
    const el = fixture.nativeElement as HTMLElement;

    await router.navigateByUrl('/fast');
    fixture.detectChanges();
    expect(el.querySelector('.bar')).toBeNull();

    vi.useFakeTimers();
    const slow = router.navigateByUrl('/slow');
    await vi.advanceTimersByTimeAsync(ROUTE_PROGRESS_DELAY_MS + 10);
    fixture.detectChanges();
    expect(el.querySelector('.bar')?.getAttribute('aria-hidden')).toBe('true');
    vi.useRealTimers();
    release();
    await slow;
    fixture.detectChanges();
    expect(el.querySelector('.bar')).toBeNull();
  });
});
