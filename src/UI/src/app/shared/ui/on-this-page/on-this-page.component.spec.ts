import { Clipboard } from '@angular/cdk/clipboard';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MIN_SECTIONS, OnThisPageComponent, READ_AGAIN_MS } from './on-this-page.component';
import { currentSection, pageSections } from './page-sections';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OnThisPageComponent],
  template: `
    <h2 id="outside">Outside</h2>
    <div #panels>
      <div [hidden]="tab() !== 'a'">
        <h2 id="one">
          <span>Where it</span>
          ranks <span class="count">35</span>
        </h2>
        <h2>No address</h2>
        <h2 id="empty">{{ none }}</h2>
        <h3 id="plain">Not a section</h3>
        <div id="data-set" data-page-section="Population">Table</div>
        @if (late()) {
          <h2 id="late">Late</h2>
        }
      </div>
      <div [hidden]="tab() !== 'b'"><h2 id="other">Other tab</h2></div>
    </div>
    <lx-on-this-page [within]="panels" />
  `,
})
class PageComponent {
  readonly none = '';
  readonly tab = signal('a');
  readonly late = signal(true);
}

describe('OnThisPageComponent', () => {
  let copied: string[];
  let snacks: string[];
  let refuse: boolean;

  /** The page is read a moment after it changes. */
  const settle = async (harness: RouterTestingHarness) => {
    await new Promise((resolve) => setTimeout(resolve, READ_AGAIN_MS + 50));
    await harness.fixture.whenStable();
  };

  async function render(late = true) {
    copied = [];
    snacks = [];
    refuse = false;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'page', component: PageComponent }]),
        {
          provide: Clipboard,
          useValue: { copy: (text: string) => !refuse && copied.push(text) > 0 },
        },
        { provide: MatSnackBar, useValue: { open: (message: string) => snacks.push(message) } },
      ],
    });
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/page?tab=x', PageComponent);
    page.late.set(late);
    await settle(harness);
    const el = harness.routeNativeElement!;
    const toggle = () => el.querySelector<HTMLButtonElement>('[data-testid="on-this-page"]');
    return {
      page,
      el,
      toggle,
      list: () => el.querySelector<HTMLElement>('nav'),
      links: () => [...el.querySelectorAll<HTMLAnchorElement>('nav a')],
      stable: () => harness.fixture.whenStable(),
      open: async () => {
        toggle()!.click();
        await harness.fixture.whenStable();
      },
    };
  }

  it('lists the sections shown, in order, as links that keep the rest of the address', async () => {
    const { open, links, list, toggle } = await render();
    expect(list()).toBeNull();
    expect(toggle()!.getAttribute('aria-expanded')).toBe('false');
    await open();
    expect(toggle()!.getAttribute('aria-expanded')).toBe('true');
    expect(links().map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Where it ranks', '/page?tab=x#one'],
      ['Population', '/page?tab=x#data-set'],
      ['Late', '/page?tab=x#late'],
    ]);
    expect(list()!.querySelectorAll('li.nested')).toHaveLength(1);
  });

  it('is its icon alone once the page is scrolled, its name kept', async () => {
    const { toggle, stable } = await render();
    expect(toggle()!.classList).not.toContain('small');
    Object.defineProperty(window, 'scrollY', { value: 300, configurable: true });
    window.dispatchEvent(new Event('scroll'));
    await stable();
    expect(toggle()!.classList).toContain('small');
    expect(toggle()!.textContent).toContain('On this page');
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });

  it('is there only for a page with enough sections, and follows what loads or is hidden later', async () => {
    expect(MIN_SECTIONS).toBe(3);
    const { page, toggle } = await render(false);
    // Waited for, not timed: a busy computer takes longer than READ_AGAIN_MS to read the page again.
    await vi.waitFor(() => expect(toggle()).toBeNull());
    page.late.set(true);
    await vi.waitFor(() => expect(toggle()).not.toBeNull());
    page.tab.set('b');
    await vi.waitFor(() => expect(toggle()).toBeNull());
  });

  it('closes after a choice, on Escape (the focus returns to the button) and on a press outside', async () => {
    const { el, open, links, list, toggle, stable } = await render();
    await open();
    links()[1].click();
    await stable();
    expect(list()).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/page?tab=x#data-set');

    await open();
    links()[0].focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    await stable();
    expect(list()).toBeNull();
    expect(document.activeElement).toBe(toggle());

    await open();
    list()!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await stable();
    expect(list()).not.toBeNull();
    el.querySelector('#outside')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await stable();
    expect(list()).toBeNull();
  });

  it('copies the full address of a section, and says when the browser refuses', async () => {
    const { el, open, stable } = await render();
    await open();
    const copy = () => el.querySelectorAll<HTMLButtonElement>('nav .copy')[1];
    expect(copy().getAttribute('aria-label')).toBe('Copy the link to Population');
    copy().click();
    await stable();
    expect(copied).toEqual([`${location.origin}/page?tab=x#data-set`]);
    expect(copy().classList.contains('done')).toBe(true);
    refuse = true;
    copy().click();
    await stable();
    expect(copy().classList.contains('done')).toBe(false);
    expect(snacks).toEqual(['Link copied', 'The link could not be copied']);
  });
});

describe('currentSection', () => {
  /** A page of three sections whose tops stand at these places in a window of 768 px. */
  function page(tops: readonly number[], end = false) {
    const root = document.createElement('div');
    root.innerHTML = tops.map((_, i) => `<h2 id="s${i}">S${i}</h2>`).join('');
    document.body.append(root);
    tops.forEach((top, i) => {
      root.querySelector<HTMLElement>(`#s${i}`)!.getBoundingClientRect = () => new DOMRect(0, top);
    });
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(5000);
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(end ? 5000 - window.innerHeight : 500);
    return root;
  }
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });
  const at = (root: HTMLElement, asked: string | null = null) =>
    currentSection(root, pageSections(root), asked);

  it('is the last section that has reached the bars; none before the first', () => {
    expect(at(page([-900, 72, 600]))).toBe('s1');
    document.body.replaceChildren();
    expect(at(page([300, 900, 1500]))).toBeNull();
  });

  it('counts the height of the tab bar when the page has one', () => {
    const root = page([-900, 200, 600]);
    expect(at(root)).toBe('s0');
    root.style.setProperty('--lx-scroll-top', '203px');
    expect(at(root)).toBe('s1');
  });

  it('at the end of the page is the one asked for when it is in view, else the last', () => {
    const root = page([-900, 300, 600], true);
    expect(at(root, 's1')).toBe('s1');
    expect(at(root, 's0')).toBe('s2');
    expect(at(root)).toBe('s2');
  });
});
