import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App, isEmbedUrl } from './app';
import { provideFakeData } from './testing/fake-data-source';

async function render(catalogAvailable: boolean): Promise<HTMLElement> {
  await TestBed.configureTestingModule({
    imports: [App],
    providers: [provideRouter([]), ...provideFakeData(catalogAvailable ? undefined : null)],
  }).compileComponents();
  const fixture = TestBed.createComponent(App);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('App shell', () => {
  it('renders the primary navigation', async () => {
    const el = await render(true);
    const labels = [...el.querySelectorAll('nav a')].map((a) => a.textContent?.trim());
    expect(labels).toEqual(
      expect.arrayContaining(['Dashboard', 'Explore', 'Datasets', 'Analytics']),
    );
  });

  it('shows the configured country from the catalog', async () => {
    const el = await render(true);
    expect(el.textContent).toContain('Testland');
    expect(el.querySelector('[role="alert"]')).toBeNull();
  });

  it('reports a catalog that cannot be loaded instead of failing silently', async () => {
    const el = await render(false);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('could not be loaded');
  });
});

describe('isEmbedUrl', () => {
  it('tells the embedded views, shown without the shell, from the pages', () => {
    expect(isEmbedUrl('/embed/map?dataset=x')).toBe(true);
    expect(isEmbedUrl('embed/map')).toBe(true);
    expect(isEmbedUrl('/explore?dataset=embed')).toBe(false);
    expect(isEmbedUrl('/embedded')).toBe(false);
    expect(isEmbedUrl('')).toBe(false);
  });
});
