import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ContentStore } from '../../../core/stores/content-store.service';
import { WrittenView } from '../../../core/stores/country-content';
import { GeoEntity } from '../../../interfaces/geography';
import { PlaceArtifact } from '../../../interfaces/place';
import { provideFakeData } from '../../../testing/fake-data-source';
import { placeCatalog } from '../../../testing/place-fixture';
import { PlacePrintComponent } from './place-print.component';
import { SheetPrint } from './sheet-print.service';

const NORTH: GeoEntity = {
  id: 'XX1',
  countryCode: 'XX',
  name: 'North',
  level: 'nuts3',
  parentId: 'XX',
};
const VIEW: WrittenView = {
  text: () => '',
  figures: [
    {
      id: 'registered',
      group: 'people',
      refs: [{ datasetId: 'xx-population', indicatorId: 'population' }],
      label: null,
      text: () => '',
    },
  ],
};
const FILE = {
  neighbours: ['XX2'],
  peers: { count: 2 },
  datasets: [
    {
      id: 'xx-population',
      version: '1',
      periods: ['2024'],
      indicators: [{ id: 'population', values: [100] }],
    },
  ],
} as unknown as PlaceArtifact;

async function render(active: string, view?: WrittenView): Promise<ComponentFixture<unknown>> {
  TestBed.configureTestingModule({
    imports: [PlacePrintComponent],
    providers: [provideRouter([]), ...provideFakeData(placeCatalog())],
  });
  vi.spyOn(TestBed.inject(ContentStore), 'view').mockImplementation((id) =>
    id === 'one-page' ? view : undefined,
  );
  const fixture = TestBed.createComponent(PlacePrintComponent);
  fixture.componentRef.setInput('place', NORTH);
  fixture.componentRef.setInput('file', FILE);
  fixture.componentRef.setInput('active', active);
  fixture.componentRef.setInput('sources', []);
  fixture.autoDetectChanges();
  await fixture.whenStable();
  return fixture;
}
const sheet = (f: ComponentFixture<unknown>) =>
  (f.nativeElement as HTMLElement).querySelector('lx-place-sheet');
const event = (name: string) => window.dispatchEvent(new Event(name));

describe('PlacePrintComponent', () => {
  afterEach(() => event('afterprint'));

  it('builds the page about the place for the Overview only while printing, in the same moment', async () => {
    const f = await render('overview', VIEW);
    expect(sheet(f)).toBeNull();
    event('beforeprint');
    // No waiting: the browser takes its picture right after the event.
    expect(sheet(f)?.textContent).toContain('In 2024, 100 people are registered here.');
    expect(sheet(f)?.textContent).toContain('South');
    expect((f.nativeElement as HTMLElement).classList).toContain('has-sheet');
    event('afterprint');
    await f.whenStable();
    expect(sheet(f)).toBeNull();
  });

  it('leaves another tab to print itself, unless the button asked for the page', async () => {
    const f = await render('economy', VIEW);
    event('beforeprint');
    expect(sheet(f)).toBeNull();
    event('afterprint');
    const print = vi.spyOn(window, 'print').mockImplementation(() => {
      event('beforeprint');
      expect(sheet(f)).not.toBeNull();
      event('afterprint');
    });
    TestBed.inject(SheetPrint).print();
    expect(print).toHaveBeenCalledOnce();
    await f.whenStable();
    expect(sheet(f)).toBeNull();
  });

  it('prints the open tab where the country has no such page', async () => {
    const f = await render('overview');
    event('beforeprint');
    expect(sheet(f)).toBeNull();
  });
});
