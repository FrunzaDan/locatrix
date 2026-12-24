import { ComponentFixture, TestBed } from '@angular/core/testing';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { provideFakeData } from '../../../testing/fake-data-source';
import { PlaceRepresentationComponent } from './place-representation.component';

async function render(placeIds: string[], onlyPlace = false): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    imports: [PlaceRepresentationComponent],
    providers: [...provideFakeData()],
  });
  if (onlyPlace) {
    const geography = TestBed.inject(GeographyStore);
    vi.spyOn(geography, 'children').mockReturnValue([
      { id: placeIds[0], name: 'Capital', level: 'lau', parentId: placeIds[1], countryCode: 'XX' },
    ]);
  }
  const fixture: ComponentFixture<PlaceRepresentationComponent> = TestBed.createComponent(
    PlaceRepresentationComponent,
  );
  fixture.componentRef.setInput('placeIds', placeIds);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('PlaceRepresentationComponent', () => {
  it('lists the latest legislature by name with links to the official pages and the counters', async () => {
    const el = await render(['XX1', 'XX']);
    const rows = Array.from(
      el.querySelectorAll('[data-testid="legislature-deputies-2024"] + .table-wrap tbody tr'),
    );
    expect(rows.map((r) => r.querySelector('th')?.textContent?.trim())).toEqual([
      'Alpha Al',
      'Zeta Zoe',
    ]);
    expect(el.querySelector<HTMLAnchorElement>('tbody a')?.href).toBe(
      'https://chamber.example/m/1',
    );
    expect(rows[1].textContent).toContain('AAA');
    expect(rows[1].textContent).toContain('BBB');
    expect(rows[1].textContent).toContain('Group B');
    expect(el.textContent).toContain('not a measure of quality');
  });

  it('puts the older legislatures behind a disclosure and credits the source with the reading date', async () => {
    const el = await render(['XX1']);
    const older = el.querySelector('details.earlier');
    expect(older?.textContent).toContain('Old Member');
    const credit = el.querySelector('[data-testid="representation-source-deputies"]');
    expect(credit?.querySelector('a')?.textContent).toContain(
      'Chamber of Deputies, chamber.example',
    );
    expect(credit?.querySelector('a')?.getAttribute('href')).toBe(
      'https://www.chamber.example/members',
    );
    expect(credit?.textContent).toContain('2026');
  });

  it('shows the senators as a second headed group, by name, with their own credit', async () => {
    const el = await render(['XX1']);
    const heads = Array.from(el.querySelectorAll('h3.chamber-heading')).map((h) =>
      h.textContent?.trim(),
    );
    expect(heads).toEqual(['Deputies', 'Senators']);
    const rows = Array.from(
      el.querySelectorAll('[data-testid="legislature-senate-2024"] + .table-wrap tbody tr'),
    );
    expect(rows.map((r) => r.querySelector('th')?.textContent?.trim())).toEqual([
      'Abel Ana',
      'Senator Sam',
    ]);
    expect(rows[1].textContent).toContain('DDD');
    expect(rows[1].textContent).toContain('Senate Group');
    const credit = el.querySelector('[data-testid="representation-source-senate"]');
    expect(credit?.querySelector('a')?.getAttribute('href')).toBe(
      'https://www.senate.example/senators',
    );
  });

  it('says the deputies are the county’s on a lower level page', async () => {
    const lower = await render(['XX1_9', 'XX1']);
    expect(lower.textContent).toContain('these are the deputies and senators of its county');
  });

  it("takes them for the place's own where it is the only place of its county", async () => {
    const capital = await render(['XX1_9', 'XX1'], true);
    expect(capital.querySelector('[data-testid="place-representation"]')).not.toBeNull();
    expect(capital.textContent).not.toContain('of its county');
  });

  it('shows nothing for a place outside every constituency', async () => {
    const none = await render(['XX2', 'XX']);
    expect(none.querySelector('[data-testid="place-representation"]')).toBeNull();
  });

  it('has no ranking control', async () => {
    const el = await render(['XX1']);
    expect(el.querySelectorAll('button, [aria-sort]').length).toBe(0);
  });
});
