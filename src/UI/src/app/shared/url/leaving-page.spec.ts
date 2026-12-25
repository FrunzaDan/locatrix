import { Component, Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { first, ReplaySubject } from 'rxjs';
import { leavingPage } from './leaving-page';

@Component({ template: '' })
class PageComponent {}

describe('leavingPage', () => {
  async function open() {
    const gate = new ReplaySubject<boolean>(1);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'one', component: PageComponent, runGuardsAndResolvers: 'always' },
          { path: 'two', component: PageComponent, canActivate: [() => gate.pipe(first())] },
        ]),
      ],
    });
    await RouterTestingHarness.create('/one?a=1');
    const router = TestBed.inject(Router);
    const leaving = runInInjectionContext(TestBed.inject(Injector), () => leavingPage());
    return { gate, router, leaving };
  }

  it('is true from the start of a navigation to another page until it ends', async () => {
    const { gate, router, leaving } = await open();
    expect(leaving()).toBe(false);
    const navigation = router.navigateByUrl('/two');
    await vi.waitFor(() => expect(leaving()).toBe(true));
    gate.next(true);
    await navigation;
    expect(router.url).toBe('/two');
    expect(leaving()).toBe(false);
  });

  it('is false again when the navigation is refused', async () => {
    const { gate, router, leaving } = await open();
    const navigation = router.navigateByUrl('/two');
    await vi.waitFor(() => expect(leaving()).toBe(true));
    gate.next(false);
    await navigation;
    expect(router.url).toBe('/one?a=1');
    expect(leaving()).toBe(false);
  });

  it('stays false for a change of query alone', async () => {
    const { router, leaving } = await open();
    const seen: boolean[] = [];
    router.events.subscribe(() => seen.push(leaving()));
    await router.navigateByUrl('/one?a=2');
    expect(seen.length).toBeGreaterThan(0);
    expect(seen).not.toContain(true);
  });
});
