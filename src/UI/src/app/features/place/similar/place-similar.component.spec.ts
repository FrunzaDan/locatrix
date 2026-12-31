import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { provideFakeData } from '../../../testing/fake-data-source';
import { PeersSource } from '../../../testing/test-peers';
import { PlaceSimilarComponent } from './place-similar.component';

/** The tab on a page of its own: the place is in the path, as on the place's page. */
@Component({
  imports: [PlaceSimilarComponent],
  template: `@if (geography.entity(id()); as e) {
    <lx-place-similar [place]="e" />
  }`,
})
class HostComponent {
  protected readonly geography = inject(GeographyStore);
  private readonly router = inject(Router);
  protected readonly id = () => /places\/(\w+)/.exec(this.router.url)?.[1] ?? '';
}

async function open(url: string, source = new PeersSource()) {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: source },
      provideRouter([{ path: 'places/:id', component: HostComponent }]),
    ],
  });
  const harness = await RouterTestingHarness.create(url);
  const el = harness.routeNativeElement as HTMLElement;
  const settle = async () => {
    await harness.fixture.whenStable();
    harness.detectChanges();
    await harness.fixture.whenStable();
  };
  await settle();
  return { el, settle, router: TestBed.inject(Router) };
}

const text = (el: Element | null | undefined) =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const trait = (el: HTMLElement, id: string) =>
  el.querySelector<HTMLButtonElement>(`[data-trait="${id}"]`)!;
const part = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="${id}"]`);
const listed = (el: HTMLElement) =>
  [...el.querySelectorAll('tbody tr')].map((tr) => tr.getAttribute('data-place'));

describe('PlaceSimilarComponent', () => {
  it('says what alike means and lists the closest places under the place itself', async () => {
    const { el } = await open('/places/T10');
    expect(text(el.querySelector('h2'))).toBe('Places like this one');
    expect(text(el)).toContain('Alike means close on three things.');
    expect(['people', 'old', 'far'].map((id) => text(trait(el, id)))).toEqual([
      'Residents 102,400 people 2024',
      'Older people 20 % 2024',
      'Distance from a city 50 km 2024',
    ]);
    expect(listed(el)).toHaveLength(21);
    expect(listed(el).slice(0, 3)).toEqual(['T10', 'T09', 'T11']);
    expect(text(part(el, 'place-similar-status'))).toBe('The 20 most alike, out of 24.');
    const row = el.querySelector('[data-place="T09"]');
    expect(text(row?.querySelector('.names'))).toBe('Town 9 South');
    expect(row?.querySelector('a')?.getAttribute('href')).toBe('/places/T09?tab=similar');
  });

  it('sets the place beside them on each measure, in words and never as better or worse', async () => {
    const { el } = await open('/places/T10');
    const money = el.querySelector('[data-measure="money"]');
    expect(text(money?.querySelector('.value'))).toBe('1,000 EUR 2024');
    expect(text(money?.querySelector('.position'))).toBe('Higher than 10 of 20');
    expect(money?.querySelector('h3 a')?.getAttribute('href')).toBe(
      '/places/T10#value-xx-money/money',
    );
    expect(money?.querySelector('lx-source-chip')).not.toBeNull();
    expect(text(el.querySelector('[data-measure="homes"] .period'))).toBe('mean of 2022–2024');
    expect(text(el.querySelector('[data-measure="marks"] .position'))).toContain('Too few');
    expect(text(el)).not.toMatch(/better|worse|score/i);
    expect(part(el, 'place-similar-check')).toBeNull();
  });

  it('leaves a trait out and back in, in the address, and says which ones count now', async () => {
    const { el, settle, router } = await open('/places/T10?tab=similar');
    trait(el, 'old').click();
    await settle();
    expect(router.url).toBe('/places/T10?tab=similar&alike=people,far');
    expect(trait(el, 'old').getAttribute('aria-pressed')).toBe('false');
    expect(text(part(el, 'place-similar-status'))).toContain(
      'Compared now only by: Residents; Distance from a city.',
    );
    expect(el.querySelector('[data-place="T09"] a')?.getAttribute('href')).toBe(
      '/places/T09?tab=similar&alike=people,far',
    );
    // Two at least stay: the others are refused, and say so.
    expect(trait(el, 'people').getAttribute('aria-disabled')).toBe('true');
    trait(el, 'people').click();
    await settle();
    expect(router.url).toContain('alike=people,far');
    trait(el, 'old').click();
    await settle();
    expect(router.url).toBe('/places/T10?tab=similar');
  });

  it('says why a place without a trait has no similar places, and finds them without it', async () => {
    const { el, settle } = await open('/places/T24');
    expect(text(part(el, 'place-similar-missing'))).toContain('no value for: Distance from a city');
    expect(el.querySelector('table')).toBeNull();
    trait(el, 'far').click();
    await settle();
    expect(part(el, 'place-similar-missing')).toBeNull();
    expect(listed(el).slice(0, 2)).toEqual(['T24', 'T23']);
  });

  it('says a place is unlike the others, and on which traits', async () => {
    const { el } = await open('/places/T00');
    expect(text(part(el, 'place-similar-unlike'))).toBe('Few places are like this one.');
    expect(text(part(el, 'place-similar-outside'))).toContain('lower than all of them');
  });

  it('warns where many registered people live elsewhere', async () => {
    const { el } = await open('/places/T03');
    expect(text(part(el, 'place-similar-check'))).toContain('31 %');
  });

  it('takes up to two ticked places to the Compare page', async () => {
    const { el, settle } = await open('/places/T10');
    const boxes = [...el.querySelectorAll<HTMLInputElement>('.tick')];
    expect(part(el, 'place-similar-compare')).toBeNull();
    boxes[0].click();
    boxes[1].click();
    await settle();
    expect(part(el, 'place-similar-compare')?.getAttribute('href')).toBe(
      '/compare?places=T10,T09,T11',
    );
    boxes[2].click();
    await settle();
    expect(boxes.map((b) => b.checked).filter(Boolean)).toHaveLength(2);
    expect(boxes[2].getAttribute('aria-disabled')).toBe('true');
    boxes[0].click();
    await settle();
    expect(part(el, 'place-similar-compare')?.getAttribute('href')).toBe('/compare?places=T10,T11');
  });

  it('downloads every place and figure with the sources', async () => {
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
      blobs.push(b as Blob);
      return 'blob:x';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      const { el } = await open('/places/T10?alike=people,far');
      [...el.querySelectorAll('button')].find((b) => text(b) === 'Download CSV')!.click();
      const lines = (await blobs[0].text()).split('\r\n');
      const rows = lines.slice(1).filter((l) => !l.startsWith('#'));
      // 21 places with three traits and three measures each.
      expect(rows).toHaveLength(21 * 6);
      expect(rows[0]).toBe(
        '0,T10,Town 10,North,trait,Residents,xx-people,people,2024,2024,102400,persons',
      );
      expect(rows[1]).toContain('trait left out');
      const notes = lines.filter((l) => l.startsWith('#')).join('\n');
      expect(notes).toContain('Residents; Distance from a city');
      expect(notes).toContain('New homes (mean of 2022–2024)');
      expect(notes).toContain('Test statistics');
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('says when the values cannot be loaded', async () => {
    const { el } = await open('/places/T10', new PeersSource(null));
    expect(text(el)).toContain('The similar places could not be loaded.');
  });
});
