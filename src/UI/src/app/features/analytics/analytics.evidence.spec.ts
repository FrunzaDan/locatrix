import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { Observable, of, throwError } from 'rxjs';
import { DataVersionError } from '../../core/data/contract-version';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { GeoLevel } from '../../interfaces/geography';
import { ObservationsArtifact } from '../../interfaces/observations';
import {
  RelationsArtifact,
  RelationsContextArtifact,
  RelationsEarlierArtifact,
  RelationsEarlierFile,
} from '../../interfaces/relations';
import { provideFakeData } from '../../testing/fake-data-source';
import { relationsCatalog, RelationsData, testRelations } from '../../testing/test-relations';
import { AnalyticsComponent } from './analytics.component';

/** The test level with a second indicator that has an earlier period, so a pair can be checked against it. */
function fileWithTwin(): RelationsArtifact {
  const file = testRelations();
  const doctors = file.indicators.find((i) => i.indicatorId === 'doctors')!;
  const shifted = (values: readonly (number | null)[]) =>
    values.map((v, i) => (v === null ? null : v + (i % 4) / 10));
  const twin = {
    ...doctors,
    datasetId: 'xx-nurses',
    indicatorId: 'nurses',
    values: shifted(doctors.values),
    earlierValues: shifted(doctors.earlierValues!),
  };
  return { ...file, indicators: [...file.indicators, twin] };
}

/** The relations test data with observations that are the file's own values, and a record of the files read. */
class EvidenceData extends RelationsData {
  readonly read: string[] = [];

  constructor(private readonly artifact = fileWithTwin()) {
    super(relationsCatalog(artifact), artifact);
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const i = this.artifact.indicators.find((x) => x.datasetId === datasetId)!;
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: i.values.flatMap((v, p) =>
        v === null ? [] : [[i.indicatorId, this.artifact.places[p], i.period, v] as const],
      ),
    });
  }

  override relations(): Observable<RelationsArtifact> {
    this.read.push('whole');
    return of(this.artifact);
  }

  override relationsContext(
    countryCode: string,
    level: GeoLevel,
  ): Observable<RelationsContextArtifact | null> {
    this.read.push(`context ${level}`);
    return super.relationsContext(countryCode, level);
  }

  override relationsEarlier(file: RelationsEarlierFile): Observable<RelationsEarlierArtifact> {
    this.read.push(file.path);
    return super.relationsEarlier(file);
  }
}

const URL_OF = (x: string, y: string) =>
  `/analytics?tab=correlation&x=xx-${x}/${x}&y=xx-${y}/${y}&level=lau`;

/** "How sure is this pattern?" reads the small relations files and says when one could not be read (ADR-0091). */
describe('Correlation evidence and its files', () => {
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

  async function open(url: string, source: LocatrixDataSource) {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: source },
        provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
        provideRouter(
          [{ path: 'analytics', component: AnalyticsComponent }],
          withComponentInputBinding(),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, AnalyticsComponent);
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toContain('tab=correlation');
    const block = harness.routeNativeElement!.querySelector('.evidence-block')!;
    const row = (label: string) =>
      [...block.querySelectorAll('.check')].find((c) =>
        c.querySelector('.label')?.textContent?.includes(label),
      );
    return { block, row };
  }

  it('checks the pair at its earlier period from the two sides’ files, never the whole relations file', async () => {
    const data = new EvidenceData();
    const { block, row } = await open(URL_OF('doctors', 'nurses'), data);
    expect(row('Earlier period')?.getAttribute('data-status')).toBe('pass');
    expect(row('Earlier period')?.textContent).toContain('In 2019: ρ = ');
    expect(block.querySelector('.evidence-problem')).toBeNull();
    expect([...new Set(data.read)].sort()).toEqual([
      'context lau',
      'relations/XX/lau/xx-doctors.doctors.json',
      'relations/XX/lau/xx-nurses.nurses.json',
    ]);
  });

  it('reads no earlier file for a pair without an earlier period on both sides', async () => {
    const data = new EvidenceData();
    const { block, row } = await open(URL_OF('doctors', 'jobs'), data);
    expect(row('Earlier period')?.getAttribute('data-status')).toBe('na');
    expect(block.querySelector('.evidence-problem')).toBeNull();
    expect([...new Set(data.read)]).toEqual(['context lau']);
  });

  it('says that the earlier check could not be made when a file of it is missing', async () => {
    const data = new EvidenceData();
    data.relationsEarlier = (file) =>
      file.path.includes('nurses')
        ? throwError(() => new Error('404'))
        : RelationsData.prototype.relationsEarlier.call(data, file);
    const { block, row } = await open(URL_OF('doctors', 'nurses'), data);
    expect(block.querySelector('.evidence-problem')?.textContent).toContain(
      'could not be checked: the earlier values could not be loaded',
    );
    expect(row('Earlier period')?.getAttribute('data-status')).toBe('na');
    expect(row('Earlier period')?.textContent).toContain('Could not be made');
    expect(block.querySelector('.grade')?.getAttribute('data-grade')).not.toBe('robust');
  });

  it('says that the checks could not be made when the context file could not be read, and why', async () => {
    const data = new EvidenceData();
    data.relationsContext = () =>
      throwError(() => new DataVersionError('relations/XX/lau.context.json', 9, true));
    const { block, row } = await open(URL_OF('doctors', 'nurses'), data);
    const problems = [...block.querySelectorAll('.evidence-problem')].map((p) => p.textContent);
    expect(problems[0]).toContain('the relations file of this level could not be loaded');
    expect(problems[1]).toContain('newer than this version of the app');
    expect(block.textContent).not.toContain('which this build did not publish');
    expect(row('Earlier period')?.getAttribute('data-status')).toBe('na');
    expect(block.querySelector('.grade')?.getAttribute('data-grade')).not.toBe('robust');
  });
});
