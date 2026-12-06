import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { provideFakeData } from '../../../testing/fake-data-source';
import { ProvincesAndParishes } from '../../../testing/other-levels';
import { ComparePanelComponent } from './compare-panel.component';

describe('ComparePanelComponent place names', () => {
  beforeAll(() =>
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    ),
  );
  afterAll(() => vi.unstubAllGlobals());

  it('names a place with its parent when the parent is at a mapped level, whatever the levels are', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: new ProvincesAndParishes() },
        provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
      ],
    });
    const fixture = TestBed.createComponent(ComparePanelComponent);
    fixture.componentRef.setInput('indicator', 'xx-population/population');
    fixture.componentRef.setInput('places', 'X_1,X_3,P1');
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
    const chips = [...(fixture.nativeElement as HTMLElement).querySelectorAll('mat-chip-row')].map(
      (c) => c.textContent?.trim(),
    );
    // Two parishes named "Ash" told apart by their province; a province's parent (the country) has no boundaries.
    expect(chips).toEqual(['Ash, Upland', 'Ash, Lowland', 'Upland']);
  });
});
