import { TestBed } from '@angular/core/testing';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { MAP_INK } from '../../../core/theme/palette';
import { GeoLevel } from '../../../interfaces/geography';
import { MapOverlay } from '../../../shared/map/choropleth-map/choropleth-map.component';
import { TEST_CONFIG } from '../../../testing/fake-data-source';
import { RelationsData } from '../../../testing/test-relations';
import { ClustersMapComponent } from './clusters-map.component';

/** The map of a level of Testland: communes in regions, regions in the country (which has no boundaries). */
async function open(level: GeoLevel) {
  TestBed.configureTestingModule({
    providers: [
      { provide: APP_CONFIG, useValue: TEST_CONFIG },
      { provide: LocatrixDataSource, useValue: new RelationsData() },
    ],
  });
  TestBed.overrideComponent(ClustersMapComponent, { set: { imports: [], schemas: [] } });
  TestBed.overrideTemplate(
    ClustersMapComponent,
    '@if (borders(); as b) { <p class="borders">{{ b.text }}</p> }',
  );
  const fixture = TestBed.createComponent(ClustersMapComponent);
  const inputs = { rows: [], classes: [], level, significance: 'p ≤ 0.05', placeLines: () => [] };
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  for (let i = 0; i < 4; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const map = fixture.componentInstance as unknown as { overlay: () => MapOverlay | null };
  return { overlay: map.overlay(), text: (fixture.nativeElement as HTMLElement).textContent };
}

describe('ClustersMapComponent', () => {
  it('draws the borders of the level the places lie in, and says what the lines are', async () => {
    const { overlay, text } = await open('lau');
    expect(overlay?.color).toBe(MAP_INK.line);
    expect(overlay?.boundaries).toEqual({ type: 'FeatureCollection', features: [] });
    expect(text).toContain('the borders between regions');
  });

  it('draws none where the level above has no boundaries', async () => {
    const { overlay, text } = await open('nuts3');
    expect(overlay).toBeNull();
    expect(text?.trim()).toBe('');
  });
});
