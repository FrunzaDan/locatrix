import { TestBed } from '@angular/core/testing';
import { APP_CONFIG } from '../config/app-config.constants';
import { LocatrixDataSource } from '../data/data-source.service';
import {
  FakeDataSource,
  TEST_CONFIG,
  TEST_CONTENT,
  withContent,
} from '../../testing/fake-data-source';
import { ContentStore } from './content-store.service';

async function store(
  source: FakeDataSource,
): Promise<{ content: ContentStore; source: FakeDataSource }> {
  TestBed.configureTestingModule({
    providers: [
      { provide: APP_CONFIG, useValue: TEST_CONFIG },
      { provide: LocatrixDataSource, useValue: source },
    ],
  });
  const content = TestBed.inject(ContentStore);
  TestBed.tick();
  await Promise.resolve();
  return { content, source };
}

describe('ContentStore (ADR-0063)', () => {
  afterEach(() => {
    $localize.locale = undefined;
  });

  it('reads the content on start and the examples only when a tab asks', async () => {
    const source = new FakeDataSource();
    const examples = vi.spyOn(source, 'contentExamples');
    const { content } = await store(source);
    expect(content.levelPlurals()).toEqual({ nuts3: 'Regions' });
    expect(content.dashboard()?.kpis.map((k) => k.label)).toEqual(['Population']);
    expect(content.correlationTemplates()).toBeUndefined();
    expect(examples).not.toHaveBeenCalled();

    content.loadExamples();
    TestBed.tick();
    await Promise.resolve();
    expect(examples).toHaveBeenCalledTimes(1);
    // Only the build language's file (ADR-0065).
    expect(examples).toHaveBeenCalledWith('XX', 'en');
    expect(content.correlationTemplates()?.map((t) => t.id)).toEqual([
      'doctors-and-people',
      'doctors-people-and-gdp',
      'unpublished',
    ]);
    expect(content.groupsTemplates()).toEqual([]);
    // TEST_EXAMPLES has no `gaps` member: absent means none (ADR-0070).
    expect(content.gapsTemplates()).toEqual([]);
  });

  it('shows the texts of the build language', async () => {
    // One build per language (ADR-0026): the Romanian build reads the Romanian texts.
    $localize.locale = 'ro';
    const { content } = await store(
      withContent(new FakeDataSource(), {
        levelPlurals: { nuts3: { en: 'Counties', ro: 'Județe' } },
      }),
    );
    expect(content.levelPlurals()).toEqual({ nuts3: 'Județe' });
  });

  it('asks for the examples of the build language only (ADR-0065)', async () => {
    $localize.locale = 'ro';
    const source = withContent(new FakeDataSource(), {}, { language: 'ro' });
    const { content } = await store(source);
    content.loadExamples();
    TestBed.tick();
    await Promise.resolve();
    expect(source.examplesLanguages).toEqual(['ro']);
    expect(content.correlationTemplates()?.[0].title).toBe('Doctors where people live');
  });

  it('offers nothing where no content or examples are published', async () => {
    const { content } = await store(withContent(new FakeDataSource(), null, null));
    expect(content.levelPlurals()).toEqual({});
    expect(content.dashboard()).toBeUndefined();
    content.loadExamples();
    TestBed.tick();
    await Promise.resolve();
    expect(content.correlationTemplates()).toEqual([]);
    expect(content.groupsTemplates()).toEqual([]);
    expect(content.gapsTemplates()).toEqual([]);
  });

  it('gives a written view its figures and words in the build language, and none a country lacks (ADR-0104)', async () => {
    $localize.locale = 'ro';
    const ref = { datasetId: 'xx-population', indicatorId: 'population' };
    const { content } = await store(
      withContent(new FakeDataSource(), {
        views: [
          {
            id: 'what-is-here',
            figures: [
              {
                id: 'people',
                refs: [ref],
                label: { en: 'People', ro: 'Oameni' },
                texts: { none: { en: 'None.' } },
              },
              { id: 'plain', refs: [ref] },
            ],
          },
        ],
      }),
    );
    const view = content.view('what-is-here');
    expect(view?.figures.map((f) => f.label)).toEqual(['Oameni', null]);
    expect(view?.figures[0].text('none')).toBe('None.');
    expect(view?.figures[1].text('none')).toBe('');
    expect(view?.text('anything')).toBe('');
    expect(content.view('another')).toBeUndefined();
  });

  it('sorts place names in the collation the content names', async () => {
    const { content } = await store(
      withContent(new FakeDataSource(), { ...TEST_CONTENT, collation: 'ro' }),
    );
    expect(['Ș', 'T', 'S'].sort(content.byName())).toEqual(['S', 'Ș', 'T']);
  });
});
