import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  CorrelationGalleryComponent,
  CorrelationGalleryMemory,
  GalleryExample,
} from './correlation-gallery.component';

const SECOND = 'two';
const EXAMPLE: GalleryExample = {
  id: 'one',
  title: 'Doctors and people',
  question: 'Do more people mean more doctors?',
  theme: 'health',
  themeLabel: 'Health',
  searchable: [],
  params: { x: 'a/b' },
  levelLabel: 'Counties',
  axes: [
    { letter: 'X', name: 'Population', icon: 'groups' },
    { letter: 'Y', name: 'Doctors', icon: 'medical_services' },
  ],
  badges: { threeD: false, change: false, twoSources: false, sensitive: false },
};

function create(): ComponentFixture<CorrelationGalleryComponent> {
  const fixture = TestBed.createComponent(CorrelationGalleryComponent);
  fixture.componentRef.setInput('items', [EXAMPLE]);
  fixture.componentRef.setInput('shown', [EXAMPLE]);
  fixture.componentRef.setInput('themes', [{ id: 'health', label: 'Health', count: 1 }]);
  return fixture;
}

function reducedMotion(on: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: on && query.includes('reduce'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

describe('CorrelationGalleryComponent fold', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    reducedMotion(false);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function press(fixture: ComponentFixture<CorrelationGalleryComponent>): Promise<void> {
    (fixture.nativeElement as HTMLElement).querySelector('summary')!.click();
    await fixture.whenStable();
  }

  it('unfolds on a press, then folds up with the body kept until the fold ends', async () => {
    const fixture = create();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const details = el.querySelector('details')!;
    expect(details.open).toBe(false);
    expect(el.querySelector('.fold')).toBeNull();

    await press(fixture);
    expect(details.open).toBe(true);
    expect(details.classList).toContain('unfolded');
    expect(el.querySelector('.fold.unfolded')).not.toBeNull();
    expect(el.querySelectorAll('a.example')).toHaveLength(1);

    // Closing: the <details> stays open and the body stays drawn (inert) while it folds; the chevron turns back at once.
    await press(fixture);
    expect(details.open).toBe(true);
    expect(details.classList).not.toContain('unfolded');
    const fold = el.querySelector<HTMLElement>('.fold')!;
    expect(fold.classList).not.toContain('unfolded');
    expect(fold.inert).toBe(true);

    // A press mid-fold opens it again.
    await press(fixture);
    expect(el.querySelector('.fold.unfolded')).not.toBeNull();

    await press(fixture);
    // No transitions in a test DOM: the body goes after the fold's time.
    await new Promise((resolve) => setTimeout(resolve, 520));
    await fixture.whenStable();
    expect(el.querySelector('.fold')).toBeNull();
    expect(details.open).toBe(false);
  });

  it('ends the fold on its own transition end', async () => {
    const fixture = create();
    await fixture.whenStable();
    await press(fixture);
    await press(fixture);
    const el = fixture.nativeElement as HTMLElement;
    const fold = el.querySelector<HTMLElement>('.fold')!;
    // A card's transition bubbling up does not end it.
    const card = new Event('transitionend', { bubbles: true });
    Object.assign(card, { propertyName: 'transform' });
    el.querySelector('a.example')!.dispatchEvent(card);
    await fixture.whenStable();
    expect(el.querySelector('.fold')).not.toBeNull();
    const own = new Event('transitionend');
    Object.assign(own, { propertyName: 'grid-template-rows' });
    fold.dispatchEvent(own);
    await fixture.whenStable();
    expect(el.querySelector('.fold')).toBeNull();
  });

  describe('as a dropdown', () => {
    async function opened() {
      const fixture = create();
      fixture.componentRef.setInput('shown', [EXAMPLE, { ...EXAMPLE, id: SECOND }]);
      fixture.componentRef.setInput('items', [EXAMPLE, { ...EXAMPLE, id: SECOND }]);
      const chosen: string[] = [];
      fixture.componentInstance.go.subscribe((e) => chosen.push(e.id));
      const el = fixture.nativeElement as HTMLElement;
      document.body.append(el);
      await fixture.whenStable();
      await press(fixture);
      const unfolded = () => el.querySelector('details.unfolded') !== null;
      const card = (id: string) => el.querySelector<HTMLElement>(`a[data-example="${id}"]`)!;
      return { fixture, el, chosen, unfolded, card };
    }

    it('closes when an example is chosen, the focus back on the summary', async () => {
      const { fixture, el, chosen, unfolded, card } = await opened();
      card(SECOND).focus();
      // Enter on a link is a click too.
      card(SECOND).click();
      await fixture.whenStable();
      expect(chosen).toEqual([SECOND]);
      expect(unfolded()).toBe(false);
      expect(document.activeElement).toBe(el.querySelector('summary'));
      expect(TestBed.inject(CorrelationGalleryMemory).open()).toBe(false);
    });

    it('stays open for a new tab and while the arrows step through the cards', async () => {
      const { fixture, chosen, unfolded, card } = await opened();
      const newTab = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true });
      // The test page has no new tab to open: the browser's own part is held back.
      window.addEventListener('click', (e) => e.preventDefault(), { once: true });
      card(EXAMPLE.id).dispatchEvent(newTab);
      await fixture.whenStable();
      expect(chosen).toEqual([]);
      expect(unfolded()).toBe(true);

      card(EXAMPLE.id).focus();
      card(EXAMPLE.id).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
      );
      await fixture.whenStable();
      expect(chosen).toEqual([SECOND]);
      expect(unfolded()).toBe(true);
      expect(document.activeElement).toBe(card(SECOND));
    });

    it('closes on Escape, which first empties a search', async () => {
      const { fixture, el, unfolded } = await opened();
      const field = el.querySelector<HTMLInputElement>('input[type="search"]')!;
      const escape = async () => {
        field.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
        );
        await fixture.whenStable();
      };
      field.value = 'doctors';
      field.dispatchEvent(new Event('input'));
      await escape();
      expect(fixture.componentInstance.query()).toBe('');
      expect(unfolded()).toBe(true);
      await escape();
      expect(unfolded()).toBe(false);
      expect(document.activeElement).toBe(el.querySelector('summary'));
    });
  });

  it('closes at once under reduced motion', async () => {
    reducedMotion(true);
    const fixture = create();
    await fixture.whenStable();
    await press(fixture);
    await press(fixture);
    expect((fixture.nativeElement as HTMLElement).querySelector('.fold')).toBeNull();
  });

  it('follows the element when a script opens it', async () => {
    const fixture = create();
    await fixture.whenStable();
    const details = (fixture.nativeElement as HTMLElement).querySelector('details')!;
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('.fold.unfolded')).not.toBeNull();
  });

  it('comes back open, without the unfold or the stagger, on the other tab', async () => {
    const first = create();
    await first.whenStable();
    await press(first);
    expect(TestBed.inject(CorrelationGalleryMemory).open()).toBe(true);
    first.destroy();

    const second = create();
    await second.whenStable();
    const el = second.nativeElement as HTMLElement;
    expect(el.querySelector('details')!.open).toBe(true);
    expect(el.querySelector('.fold.unfolded.instant')).not.toBeNull();
    expect(el.querySelector('.example-list')!.classList).not.toContain('lx-stagger');
    // The next press folds it as usual.
    await press(second);
    expect(el.querySelector('.fold.instant')).toBeNull();
    expect(TestBed.inject(CorrelationGalleryMemory).open()).toBe(false);
  });

  it('shows the theme icons on the chips and cards, next to their words', async () => {
    const fixture = create();
    await fixture.whenStable();
    await press(fixture);
    const el = fixture.nativeElement as HTMLElement;
    const chip = el.querySelectorAll('.theme-chip')[1];
    expect(chip.querySelector('lx-icon')?.getAttribute('aria-hidden')).toBe('true');
    expect(chip.textContent?.replace(/\s+/g, ' ').trim()).toBe('Health 1');
    expect(el.querySelectorAll('a.example .axis lx-icon')).toHaveLength(2);
    expect(el.querySelector('a.example .axis')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'X Population',
    );
  });
});
