import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { FakeDataSource, TEST_CONFIG } from '../../../testing/fake-data-source';
import { placeCatalog } from '../../../testing/place-fixture';
import { TEST_KNOWLEDGE } from '../../../testing/test-knowledge';
import { CategoryConceptsComponent } from './category-concepts.component';

describe('CategoryConceptsComponent (ADR-0100)', () => {
  async function render(scope: string[], published = true) {
    const catalog = placeCatalog();
    const source = new FakeDataSource({
      ...catalog,
      countries: catalog.countries.map((c) =>
        published ? { ...c, knowledge: 'knowledge/XX.json' } : c,
      ),
    });
    source.knowledgeValue = TEST_KNOWLEDGE;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LocatrixDataSource, useValue: source },
        { provide: APP_CONFIG, useValue: TEST_CONFIG },
      ],
    });
    const fixture = TestBed.createComponent(CategoryConceptsComponent);
    fixture.componentRef.setInput('scope', scope);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('lists what the category’s figures measure, each leading to its connected data', async () => {
    const el = await render(['economy', 'health']);
    expect([...el.querySelectorAll('li a')].map((a) => a.textContent)).toEqual([
      'Doctors',
      'Income',
    ]);
    expect(el.querySelector('li')?.textContent).toContain('Figures: 1 · Datasets: 1');
    expect(el.querySelectorAll('li a')[1].getAttribute('href')).toBe(
      '/datasets/xx-income#connected-income',
    );
  });

  it('draws nothing where no knowledge is published', async () => {
    expect((await render(['economy'], false)).children).toHaveLength(0);
  });
});
