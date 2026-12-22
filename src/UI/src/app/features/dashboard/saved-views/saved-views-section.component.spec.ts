import { TestBed } from '@angular/core/testing';
import { Clipboard } from '@angular/cdk/clipboard';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  encodeViews,
  SAVED_VIEWS_LIMIT,
  SAVED_VIEWS_STORAGE,
  SavedViewsService,
} from '../../../core/stores/saved-views.service';
import { SavedViewsSectionComponent } from './saved-views-section.component';

async function render(param?: string) {
  const copied: string[] = [];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'dashboard', component: SavedViewsSectionComponent }]),
      { provide: SAVED_VIEWS_STORAGE, useValue: null },
      { provide: Clipboard, useValue: { copy: (t: string) => (copied.push(t), true) } },
    ],
  });
  const views = TestBed.inject(SavedViewsService);
  views.save('Population, 2024', '/explore?dataset=pop&period=2024');
  views.save('Gaps', '/analytics?tab=gaps');
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(param ? `/dashboard?views=${param}` : '/dashboard');
  const el = harness.routeNativeElement!;
  document.body.append(harness.fixture.nativeElement);
  const text = () => el.textContent?.replace(/\s+/g, ' ') ?? '';
  return { harness, el, text, views, copied };
}

describe('SavedViewsSectionComponent', () => {
  it('lists the saved views as links to their pages, with the page name', async () => {
    const { el, text } = await render();
    const links = [...el.querySelectorAll<HTMLAnchorElement>('a.name')];
    expect(links.map((a) => a.textContent?.trim())).toEqual(['Population, 2024', 'Gaps']);
    expect(links[0].getAttribute('href')).toBe('/explore?dataset=pop&period=2024');
    expect(text()).toContain('Explore');
  });

  it('moves and removes a view', async () => {
    const { harness, el, views } = await render();
    const down = el.querySelector<HTMLButtonElement>(
      'button[aria-label="Move Population, 2024 down"]',
    )!;
    down.click();
    await harness.fixture.whenStable();
    expect(views.views().map((v) => v.name)).toEqual(['Gaps', 'Population, 2024']);
    // Last now, so its "down" is disabled: the focus goes to "up".
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Move Population, 2024 up');
    el.querySelector<HTMLButtonElement>('button[aria-label="Remove Gaps"]')!.click();
    await harness.fixture.whenStable();
    expect(views.views().map((v) => v.name)).toEqual(['Population, 2024']);
    // The focus stays in the list, on the row that took its place.
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Remove Population, 2024');
    expect(el.textContent).toContain('Removed Gaps.');
  });

  it('copies one link holding every view', async () => {
    const { el, copied } = await render();
    const copy = [...el.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Copy link to all'),
    )!;
    copy.click();
    expect(copied.length).toBe(1);
    const param = new URL(copied[0]).searchParams.get('views');
    expect(param).toBeTruthy();
  });

  it('offers the views a shared link holds and adds the new ones', async () => {
    const param = encodeViews([
      { name: 'Gaps', url: '/analytics?tab=gaps' },
      { name: 'Counties', url: '/find?level=nuts3' },
    ]);
    const { harness, el, text, views } = await render(param);
    expect(text()).toContain('Saved views in this link: Gaps, Counties.');
    const add = [...el.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Add to my saved views'),
    )!;
    add.click();
    await harness.fixture.whenStable();
    expect(views.views().map((v) => v.name)).toEqual(['Population, 2024', 'Gaps', 'Counties']);
    expect(TestBed.inject(Router).url).toBe('/dashboard');
    expect(text()).not.toContain('Saved views in this link');
    expect(document.querySelector('mat-snack-bar-container')?.textContent).toContain(
      'Added 1 view.',
    );
    expect(document.activeElement?.id).toBe('saved-views-heading');
  });

  it('keeps the offer and says why when the list is full', async () => {
    const param = encodeViews([
      { name: 'One more', url: '/find?level=nuts3' },
      { name: 'Two more', url: '/find?level=lau' },
    ]);
    const { harness, el, text, views } = await render(param);
    for (let i = views.views().length; i < SAVED_VIEWS_LIMIT - 1; i++) {
      views.save(`View ${i}`, `/explore?period=${i}`);
    }
    const add = [...el.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Add to my saved views'),
    )!;
    add.click();
    await harness.fixture.whenStable();
    expect(views.views().length).toBe(SAVED_VIEWS_LIMIT);
    expect(text()).toContain('Saved views in this link: One more, Two more.');
    expect(text()).toContain('You have saved 20 views, the most kept.');
    expect(TestBed.inject(Router).url).toContain('views=');
  });

  it('shows nothing when nothing is saved', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: SAVED_VIEWS_STORAGE, useValue: null }],
    });
    const fixture = TestBed.createComponent(SavedViewsSectionComponent);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('section')).toBeNull();
  });
});
