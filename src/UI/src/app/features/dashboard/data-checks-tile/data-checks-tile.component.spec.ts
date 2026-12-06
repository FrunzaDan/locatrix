import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ChecksArtifact } from '../../../interfaces/checks';
import { provideFakeData } from '../../../testing/fake-data-source';
import { provideChecks, TEST_CHECKS } from '../../../testing/test-checks';
import { DataChecksTileComponent } from './data-checks-tile.component';

async function render(checks: ChecksArtifact | null): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    providers: [...provideFakeData(), provideChecks(checks), provideRouter([])],
  });
  const fixture = TestBed.createComponent(DataChecksTileComponent);
  for (let i = 0; i < 3; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  return fixture.nativeElement as HTMLElement;
}

describe('DataChecksTileComponent', () => {
  it("lists the country's findings with the places listed and both periods, linking to Data operations", async () => {
    const el = await render(TEST_CHECKS);
    expect(el.querySelector('h2')?.textContent).toContain('Data checks');
    const items = el.querySelectorAll('li');
    expect(items.length).toBe(1);
    const link = items[0].querySelector('a')!;
    expect(link.textContent).toBe('Schools: the register and the map');
    expect(link.getAttribute('href')).toBe('/admin#xx-schools');
    expect(items[0].querySelector('.meta')?.textContent).toBe('1 place listed · 2024 · 2026');
    // Each finding links the datasets it compares and names their sources (About entries).
    expect(items[0].querySelectorAll('a[href^="/datasets/"]').length).toBeGreaterThan(0);
    expect(el.querySelector('a.more')?.getAttribute('href')).toBe('/admin#two-sources');
  });

  it('shows nothing when checks.json cannot be loaded or has no finding for the country', async () => {
    expect((await render(null)).querySelector('section')).toBeNull();
    TestBed.resetTestingModule();
    expect((await render({ ...TEST_CHECKS, findings: [] })).querySelector('section')).toBeNull();
  });
});
