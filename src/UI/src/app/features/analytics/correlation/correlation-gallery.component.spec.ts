import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  CorrelationGalleryComponent,
  CorrelationGalleryMemory,
  GalleryExample,
} from './correlation-gallery.component';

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
