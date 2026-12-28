import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TabBarTab } from './tab-bar';
import { TabBarComponent } from './tab-bar.component';

const TABS: TabBarTab[] = [
  { id: 'overview', label: 'Overview', icon: 'dashboard' },
  { id: 'economy', label: 'Economy' },
  { id: 'data', label: 'Data and sources', icon: 'database' },
];

async function render(active = 'overview', clear: readonly string[] = []) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(TabBarComponent);
  fixture.componentRef.setInput('tabs', TABS);
  fixture.componentRef.setInput('active', active);
  fixture.componentRef.setInput('label', 'Parts of this page');
  fixture.componentRef.setInput('panelId', 'panels');
  fixture.componentRef.setInput('clear', clear);
  fixture.componentRef.setInput('testId', 'test-tabs');
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const links = [...el.querySelectorAll<HTMLAnchorElement>('[data-testid="test-tabs"] a')];
  return { fixture, el, links };
}

describe('TabBarComponent', () => {
  it('links every tab in the address and marks the current one', async () => {
    const { el, links } = await render('economy', ['twins']);
    expect(el.querySelector('nav')?.getAttribute('aria-label')).toBe('Parts of this page');
    expect(links.map((a) => a.textContent?.trim())).toEqual([
      'Overview',
      'Economy',
      'Data and sources',
    ]);
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/', '/?tab=economy', '/?tab=data']);
    expect(links.map((a) => a.getAttribute('aria-current'))).toEqual([null, 'page', null]);
    expect(links.every((a) => a.getAttribute('aria-controls') === 'panels')).toBe(true);
    // An icon only where the tab has one.
    expect(links.map((a) => a.querySelector('lx-icon') !== null)).toEqual([true, false, true]);
  });

  it('links the previous and next tab for the phone strip, named by where they go', async () => {
    const { el } = await render('economy');
    const previous = el.querySelector<HTMLAnchorElement>('a[data-step="previous"]')!;
    const next = el.querySelector<HTMLAnchorElement>('a[data-step="next"]')!;
    expect(previous.getAttribute('href')).toBe('/');
    expect(previous.getAttribute('aria-label')).toBe('Previous tab: Overview');
    expect(next.getAttribute('href')).toBe('/?tab=data');
    expect(next.getAttribute('aria-label')).toBe('Next tab: Data and sources');
  });

  it('has no previous link on the first tab and no next link on the last', async () => {
    const first = await render('overview');
    expect(first.el.querySelector('a[data-step="previous"]')).toBeNull();
    expect(first.el.querySelector('a[data-step="next"]')).not.toBeNull();
    TestBed.resetTestingModule();
    const last = await render('data');
    expect(last.el.querySelector('a[data-step="next"]')).toBeNull();
    expect(last.el.querySelectorAll('span.step[aria-hidden="true"]')).toHaveLength(1);
  });

  it('moves the focus with ← → Home End and leaves other keys alone', async () => {
    const { links } = await render();
    const press = (from: HTMLElement, key: string) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      from.dispatchEvent(event);
      return event.defaultPrevented;
    };
    links[0].focus();
    expect(press(links[0], 'ArrowRight')).toBe(true);
    expect(document.activeElement).toBe(links[1]);
    press(links[1], 'End');
    expect(document.activeElement).toBe(links[2]);
    press(links[2], 'ArrowRight');
    expect(document.activeElement).toBe(links[0]);
    press(links[0], 'ArrowLeft');
    expect(document.activeElement).toBe(links[2]);
    press(links[2], 'Home');
    expect(document.activeElement).toBe(links[0]);
    expect(press(links[0], 'Enter')).toBe(false);
    expect(document.activeElement).toBe(links[0]);
  });

  it('moves the marker and brings the current tab back into view when the row gets another width', async () => {
    const observed = new Map<Element, () => void>();
    class Observer {
      constructor(private readonly callback: () => void) {}
      observe(el: Element): void {
        observed.set(el, this.callback);
      }
      disconnect(): void {
        observed.clear();
      }
    }
    vi.stubGlobal('ResizeObserver', Observer);
    try {
      const { fixture, el, links } = await render('data');
      const row = el.querySelector<HTMLElement>('.links')!;
      const scrollTo = vi.fn();
      row.scrollTo = scrollTo;
      vi.spyOn(links[2], 'offsetLeft', 'get').mockReturnValue(1378);
      vi.spyOn(links[2], 'offsetWidth', 'get').mockReturnValue(100);
      const width = vi.spyOn(row, 'clientWidth', 'get');
      // Only its height changed (a theme opened): nothing moves.
      observed.get(row)!();
      expect(scrollTo).not.toHaveBeenCalled();
      width.mockReturnValue(800);
      observed.get(row)!();
      await fixture.whenStable();
      expect(scrollTo).toHaveBeenCalledWith({ left: 1028, behavior: 'auto' });
      expect(el.querySelector<HTMLElement>('.marker')?.style.transform).toContain('1378px');
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });
});
