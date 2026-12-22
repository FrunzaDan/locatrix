import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { APP_CONFIG } from '../../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../../core/data/data-source.service';
import { FakeDataSource, TEST_CONFIG, testDataset } from '../../../../testing/fake-data-source';
import { placeCatalog } from '../../../../testing/place-fixture';
import { TEST_KNOWLEDGE } from '../../../../testing/test-knowledge';
import { DatasetConnectedComponent } from './dataset-connected.component';

const base = testDataset().indicators[0];
const beds = testDataset({
  id: 'xx-beds',
  title: 'Beds',
  indicators: ['alone', 'total', 'surgery'].map((id) => ({ ...base, id, name: id })),
});

describe('DatasetConnectedComponent (ADR-0100)', () => {
  async function render(asked: string | null) {
    const catalog = placeCatalog();
    const source = new FakeDataSource({
      ...catalog,
      datasets: [...catalog.datasets, beds],
      countries: catalog.countries.map((c) => ({ ...c, knowledge: 'knowledge/XX.json' })),
    });
    source.knowledgeValue = {
      ...TEST_KNOWLEDGE,
      concepts: [],
      relations: [
        { kind: 'part-of', relations: [{ from: 'xx-beds/surgery', to: 'xx-beds/total' }] },
      ],
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LocatrixDataSource, useValue: source },
        { provide: APP_CONFIG, useValue: TEST_CONFIG },
      ],
    });
    const fixture = TestBed.createComponent(DatasetConnectedComponent);
    fixture.componentRef.setInput('dataset', beds);
    fixture.componentRef.setInput('asked', asked);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return { el, fixture, select: () => el.querySelector('select')! };
  }

  it('shows the asked indicator’s connections and offers only those that have some', async () => {
    const { el, fixture, select } = await render('surgery');
    expect([...select().options].map((o) => o.value)).toEqual(['total', 'surgery']);
    expect(select().value).toBe('surgery');
    expect(el.querySelector('[data-kind="part-of"] a')?.textContent?.trim()).toBe('total');
    select().value = 'total';
    select().dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(el.querySelector('[data-kind="parts"] a')?.textContent?.trim()).toBe('surgery');
  });

  it('names another indicator when the asked one has no connections', async () => {
    const { select } = await render('alone');
    expect(select().value).toBe('total');
  });
});
