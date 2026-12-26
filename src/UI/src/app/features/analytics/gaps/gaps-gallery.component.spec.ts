import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { GapsGalleryComponent } from './gaps-gallery.component';
import { gapsCards } from './gaps-templates';

const CARDS = gapsCards(
  [
    {
      id: 'catch-up',
      theme: 'economy',
      title: 'Are the poorer regions catching up?',
      question: 'Did the regions behind gain more?',
      indicator: { datasetId: 'xx-gdp', indicatorId: 'gdp' },
      level: 'nuts3',
      catchUp: true,
      lookFor: 'The slope.',
    },
    {
      id: 'spread',
      title: 'Spread',
      question: 'Is GDP more even?',
      indicator: { datasetId: 'xx-gdp', indicatorId: 'gdp_total' },
      level: 'nuts3',
      lookFor: 'The Gini line.',
    },
  ],
  () => ({
    id: 'gdp',
    name: 'GDP per inhabitant',
    unit: 'EUR',
    aggregation: 'none',
    decimals: 0,
    derivedLevels: [],
  }),
  () => 'Regions',
);

async function create(activeId: string | null) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(GapsGalleryComponent);
  fixture.componentRef.setInput('cards', CARDS);
  fixture.componentRef.setInput('activeId', activeId);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('GapsGalleryComponent (wave 21)', () => {
  it('shows one link per example, open at first, with its theme, badge, indicator and level', async () => {
    const el = await create(null);
    expect(el.querySelector('details')?.open).toBe(true);
    expect(el.querySelector('.summary-count')?.textContent?.trim()).toBe('2');
    const links = el.querySelectorAll<HTMLAnchorElement>('a.example');
    expect(links).toHaveLength(2);
    expect(links[0].getAttribute('href')).toContain('gapind=xx-gdp%2Fgdp');
    expect(links[0].getAttribute('href')).toContain('gapcatch=1');
    expect(links[0].textContent).toContain('Economy and jobs');
    expect(links[0].querySelector('.badge')?.textContent).toContain('Catching up');
    expect(links[0].textContent).toContain('GDP per inhabitant');
    expect(links[0].textContent).toContain('Regions');
    expect(links[1].querySelector('.badge')).toBeNull();
    expect(links[1].textContent).toContain('Other');
    expect(el.querySelector('[aria-current]')).toBeNull();
  });

  it('marks the example the view is', async () => {
    const el = await create('spread');
    const current = el.querySelector('a[aria-current="true"]');
    expect(current?.getAttribute('data-example')).toBe('spread');
    expect(current?.classList).toContain('active');
  });

  it('filters the examples by the categories they use, from the examples alone', async () => {
    const el = await create(null);
    const chips = Array.from(el.querySelectorAll<HTMLButtonElement>('.theme-chip'));
    // "All", then one chip per category the examples have (economy; the one without a theme is "other").
    expect(chips.map((c) => c.dataset['theme'] ?? 'all')).toEqual(['all', 'economy', 'other']);
    expect(chips[0].getAttribute('aria-pressed')).toBe('true');
    chips[1].click();
    await TestBed.inject(ApplicationRef).whenStable();
    expect(chips[1].getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelectorAll('a.example')).toHaveLength(1);
    expect(el.querySelector('a.example')?.getAttribute('data-example')).toBe('catch-up');
    expect(el.querySelector('.summary-count')?.textContent?.trim()).toBe('1');
    // The same chip again clears the filter.
    chips[1].click();
    await TestBed.inject(ApplicationRef).whenStable();
    expect(el.querySelectorAll('a.example')).toHaveLength(2);
  });

  it('keeps the filter when an example is opened: its link never writes gtheme', async () => {
    const el = await create(null);
    expect(el.querySelector('a.example')?.getAttribute('href')).not.toContain('gtheme');
  });

  it('closes when an example is chosen, not when it opens in a new tab', async () => {
    const el = await create(null);
    document.body.append(el);
    const details = el.querySelector('details')!;
    window.addEventListener('click', (e) => e.preventDefault(), { once: true });
    el.querySelector('a.example')!.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true }),
    );
    await TestBed.inject(ApplicationRef).whenStable();
    expect(details.open).toBe(true);

    el.querySelector<HTMLElement>('a.example')!.click();
    await TestBed.inject(ApplicationRef).whenStable();
    expect(details.open).toBe(false);
    expect(el.querySelectorAll('a.example')).toHaveLength(0);
    expect(document.activeElement).toBe(el.querySelector('summary'));
  });

  it('goes up to its summary after a choice only when that is above the window', async () => {
    const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined);
    for (const [top, moves] of [
      [200, 0],
      [-300, 1],
    ]) {
      const el = await create(null);
      const details = el.querySelector('details')!;
      // The browser reports the first opening a task later.
      await new Promise((resolve) => setTimeout(resolve));
      vi.spyOn(details, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, top, 800, 48));
      el.querySelector<HTMLElement>('a.example')!.click();
      await TestBed.inject(ApplicationRef).whenStable();
      details.dispatchEvent(new Event('toggle'));
      await TestBed.inject(ApplicationRef).whenStable();
      expect(details.open).toBe(false);
      expect(scroll).toHaveBeenCalledTimes(moves);
      TestBed.resetTestingModule();
    }
    vi.restoreAllMocks();
  });

  it('draws the cards only while open', async () => {
    const el = await create(null);
    const details = el.querySelector('details')!;
    details.open = false;
    details.dispatchEvent(new Event('toggle'));
    await TestBed.inject(ApplicationRef).whenStable();
    expect(el.querySelectorAll('a.example')).toHaveLength(0);
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    await TestBed.inject(ApplicationRef).whenStable();
    expect(el.querySelectorAll('a.example')).toHaveLength(2);
  });
});
