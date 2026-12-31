import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { map, of, throwError } from 'rxjs';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { GeoLevel } from '../../../interfaces/geography';
import { RelationsExample } from '../../../interfaces/content';
import { weighEvidence } from '../../../shared/analytics/evidence';
import { TEST_CONFIG, TEST_EXAMPLES } from '../../../testing/fake-data-source';
import { RelationsData, relationsCatalog, testRelations } from '../../../testing/test-relations';
import { PanelUrlReport } from '../analytics-url-state';
import { RelationsUrlState } from '../relations-url-state';
import { IndicatorSelectComponent } from '../../../shared/indicators/indicator-select/indicator-select.component';
import {
  GRADE_ORDER,
  prepareRelations,
  PreparedRelations,
  rowEvidenceInput,
  scanWith,
} from './relations-data';
import { RelationsPanelComponent } from './relations-panel.component';
import { RelationsWithComponent } from './relations-with.component';
import { SLICE_MS } from './slices';

const LOADING = 'Loading the values of every indicator';

/** Waits for the timers of the slices (12 ms each) until `done`. */
async function until(fixture: ComponentFixture<unknown>, done: () => boolean) {
  for (let i = 0; i < 1000 && !done(); i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  }
  expect(done()).toBe(true);
}

/** Opens the panel; `wait: false` leaves it while its calculations still run. */
async function open(
  inputs: Record<string, string>,
  data = new RelationsData(),
  { wait = true } = {},
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: APP_CONFIG, useValue: TEST_CONFIG },
      { provide: LocatrixDataSource, useValue: data },
    ],
  });
  const fixture = TestBed.createComponent(RelationsPanelComponent);
  const reports: PanelUrlReport<RelationsUrlState>[] = [];
  fixture.componentInstance.stateChange.subscribe((r) => reports.push(r));
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  for (let i = 0; i < 5; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const element = fixture.nativeElement as HTMLElement;
  if (wait) {
    await until(fixture, () => !element.textContent!.includes(LOADING));
  }
  const settle = async () => {
    // The evidence is weighed in slices on timers; let them run.
    for (let i = 0; i < 20; i++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
    }
    await fixture.whenStable();
  };
  return { fixture, reports, element, settle, last: () => reports.at(-1)! };
}

const rowNames = (element: HTMLElement) =>
  [
    ...element.querySelectorAll(
      'lx-relations-with .card > .table-scroll tbody tr:not(.detail) th.name',
    ),
  ].map((th) => th.textContent!.trim());

describe('RelationsPanelComponent', () => {
  afterEach(() => vi.restoreAllMocks());

  it('opens What goes with… on the finest level and lists every allowed pair', async () => {
    const { element, last, settle } = await open({ rind: 'xx-jobs/jobs' });
    await settle();
    expect(last().state.mode).toBe('with');
    expect(last().state.indicator).toBe('xx-jobs/jobs');
    expect(last().notices).toEqual([]);
    const names = rowNames(element);
    expect(names.length).toBeGreaterThan(5);
    expect(names.some((n) => n.startsWith('Income per person'))).toBe(true);
    expect(element.querySelector('.counts')!.textContent).toContain('11 pairs computed');
    expect(element.querySelector('.counts')!.textContent).toContain('evidence weighed for 11');
    expect(element.querySelectorAll('lx-relations-with lx-evidence-ladder').length).toBeGreaterThan(
      0,
    );
  });

  it('never computes justice against civic or identity', async () => {
    const { element, settle } = await open({ rind: 'xx-offences/offences' });
    await settle();
    const names = rowNames(element).join('|');
    expect(names).not.toContain('Turnout');
    expect(names).not.toContain('Minority share');
    expect(element.querySelector('.counts')!.textContent).toContain('2 never compared');
  });

  it('folds pairs true by definition apart', async () => {
    const { element, settle } = await open({ rind: 'xx-ageing/ageing' });
    await settle();
    const folded = element.querySelector('details.definition')!;
    expect(folded.textContent).toContain('Share aged 65+');
    expect(rowNames(element).some((n) => n.startsWith('Share aged 65+'))).toBe(false);
  });

  it('says which part of the link it could not use', async () => {
    const { last } = await open({ rind: 'xx-nope/nope', rlevel: 'nuts9', rgrade: 'great' });
    expect(last().state.indicator).not.toBe('xx-nope/nope');
    expect(last().state.level).toBeNull();
    expect(last().notices.some((n) => n.includes('xx-nope/nope'))).toBe(true);
    expect(last().notices.some((n) => n.includes('nuts9'))).toBe(true);
    expect(last().notices.some((n) => n.includes('great'))).toBe(true);
  });

  it('filters by category and evidence grade', async () => {
    const { element, settle, fixture } = await open({
      rind: 'xx-jobs/jobs',
      rcat: 'economy',
    });
    await settle();
    expect(rowNames(element).every((n) => n.startsWith('Income per person'))).toBe(true);
    fixture.componentRef.setInput('rcat', undefined);
    fixture.componentRef.setInput('rgrade', 'fragile');
    await settle();
    const fragile = rowNames(element).length;
    fixture.componentRef.setInput('rgrade', undefined);
    await settle();
    expect(fragile).toBeLessThan(rowNames(element).length);
  });

  it('offers only the grades a listed row can have, in the words of the row badges', async () => {
    const { element, last, settle } = await open({
      rind: 'xx-jobs/jobs',
      rgrade: 'definition,robust',
    });
    await settle();
    const chips = [
      ...element.querySelectorAll('[aria-labelledby="relations-grades-label"] button'),
    ].map((b) => b.textContent!.trim());
    expect(chips).toEqual(['Holds up', 'Partly holds', 'Goes with another factor', 'Fragile']);
    // A link that asks for the grade of the pairs set apart below says so instead of showing an empty list.
    expect(last().state.grades).toEqual(['robust']);
    expect(last().notices.some((n) => n.includes('definition'))).toBe(true);
  });

  it('shows a near-copy as its own row when its main row is filtered out', async () => {
    const base = testRelations();
    const income = base.indicators.find((i) => i.indicatorId === 'income')!;
    const copy = {
      ...income,
      datasetId: 'xx-income2',
      indicatorId: 'income2',
      category: 'other',
      values: income.values.map((v, i) => (i === 0 || v === null ? v : v + (i % 3) * 5)),
    };
    const file = testRelations({ indicators: [...base.indicators, copy] });
    const { element, settle, fixture } = await open(
      { rind: 'xx-jobs/jobs' },
      new RelationsData(relationsCatalog(file), file),
    );
    await settle();
    const folded = [...element.querySelectorAll<HTMLButtonElement>('button.link-button')];
    expect(folded.map((b) => b.textContent!.trim())).toContain('+1 near-copy');
    const main = rowNames(element).find((n) => /^(Income|income)/.test(n))!;
    const [listed, hidden] = main.startsWith('Income')
      ? [income.category, copy.category]
      : [copy.category, income.category];
    expect(listed).not.toBe(hidden);
    fixture.componentRef.setInput('rcat', hidden);
    await settle();
    const other = main.startsWith('Income') ? 'income2' : 'Income';
    expect(rowNames(element).some((n) => n.startsWith(other))).toBe(true);
  });

  it('opens a row: the checks and the links to 2D and 3D', async () => {
    const { element, settle, fixture } = await open({ rind: 'xx-jobs/jobs' });
    await settle();
    const button = element.querySelector<HTMLButtonElement>('lx-relations-with td.actions button')!;
    button.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const detail = element.querySelector('tr.detail')!;
    const links = [...detail.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '');
    expect(links[0]).toContain('tab=correlation&x=xx-jobs%2Fjobs');
    expect(links[0]).toContain('level=lau');
    expect(links.some((l) => l.includes('tab=correlation3d') && l.includes('z='))).toBe(true);
  });

  it('gives an opened row one grade: its badge takes that of the checks under it', async () => {
    const { element, settle, fixture } = await open({ rind: 'xx-grants/grants' });
    await settle();
    const row = [
      ...element.querySelectorAll('lx-relations-with .card > .table-scroll tbody tr'),
    ].find((tr) => tr.querySelector('th.name')?.textContent?.includes('Roads per inhabitant'))!;
    const badge = () => row.querySelector('.grade')!.getAttribute('data-grade');
    const before = badge();
    row.querySelector<HTMLButtonElement>('td.actions button')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    // Both divide by the population: only the full checks shuffle it.
    expect(badge()).not.toBe(before);
    expect(row.nextElementSibling!.querySelector('.grade')!.getAttribute('data-grade')).toBe(
      badge(),
    );
  });

  it('says the evidence is still weighed, not that nothing matches the grade chosen', () => {
    // A clock that stands still: the scan is done in the first slice, the evidence starts on a timer after it.
    vi.spyOn(performance, 'now').mockReturnValue(0);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: APP_CONFIG, useValue: TEST_CONFIG },
        { provide: LocatrixDataSource, useValue: new RelationsData() },
      ],
    });
    const fixture = TestBed.createComponent(RelationsWithComponent);
    fixture.componentRef.setInput('set', prepareRelations(testRelations()));
    fixture.componentRef.setInput('indicator', 'xx-jobs/jobs');
    fixture.componentRef.setInput('grades', ['fragile']);
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent;
    expect(text).toContain('Checking the evidence of each pair…');
    expect(text).not.toContain('No indicator matches these choices');
  });

  it('says an indicator with one value everywhere cannot be compared, in both modes', async () => {
    const base = testRelations();
    const jobs = base.indicators.find((i) => i.indicatorId === 'jobs')!;
    const flat = {
      ...jobs,
      datasetId: 'xx-flat',
      indicatorId: 'flat',
      values: jobs.values.map(() => 0),
    };
    const file = testRelations({ indicators: [...base.indicators, flat] });
    const { element, fixture, settle } = await open(
      { rind: 'xx-flat/flat', ry: 'xx-flat/flat', rx: 'xx-jobs/jobs' },
      new RelationsData(relationsCatalog(file), file),
    );
    expect(element.textContent).toContain('This indicator has the same value at every place');
    expect(element.textContent).not.toContain('Change or clear the filters');
    expect(element.querySelector('.counts')!.textContent).toContain('0 with too few places');
    expect(element.querySelector('.counts')!.textContent).toContain(
      '12 with the same value at every place',
    );
    fixture.componentRef.setInput('rmode', 'explain');
    await settle();
    expect(element.querySelector('lx-relations-explain .problem')!.textContent).toContain(
      'The main indicator has the same value at every place: flat. Choose another to continue.',
    );
  });

  it("gives each control the ladder's verdict, also for a weak pattern", async () => {
    const { element, settle, fixture } = await open({ rind: 'xx-jobs/jobs' });
    await settle();
    const weak = [
      ...element.querySelectorAll<HTMLElement>(
        'lx-relations-with .card > .table-scroll tbody tr:not(.detail)',
      ),
    ].filter((tr) => Math.abs(Number(tr.querySelectorAll('td.num')[1]?.textContent)) < 0.3);
    expect(weak.length).toBeGreaterThan(0);
    for (const row of weak) {
      const chips = [...row.querySelectorAll('.verdicts .verdict')].map((c) =>
        c.textContent!.trim(),
      );
      expect(chips.length).toBeGreaterThan(0);
      row.querySelector<HTMLButtonElement>('td.actions button')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      const checks = row.nextElementSibling!.textContent!.replace(/\s+/g, ' ');
      for (const chip of chips) {
        const word = /: ([a-z ]+?) \(/.exec(chip)![1];
        expect(checks, `${row.textContent} | ${chip}`).toContain(`the pattern ${word}.`);
      }
    }
  });

  it('Explain…: a partial ρ per indicator and the R² steps', async () => {
    const { element, last } = await open({
      rmode: 'explain',
      ry: 'xx-jobs/jobs',
      rx: 'xx-income/income,xx-density/density',
    });
    expect(last().state.mode).toBe('explain');
    expect(last().state.xs).toEqual(['xx-income/income', 'xx-density/density']);
    const rows = element.querySelectorAll('lx-relations-explain tbody tr');
    expect(rows.length).toBe(2);
    expect(element.querySelector('lx-relations-explain .summary')!.textContent).toContain(
      '40 places',
    );
    expect(rows[0].textContent).toContain('keeps a link with Y when the others are held equal');
  });

  it('Explain…: a picker keeps its choices while used and its field when the indicator changes', async () => {
    const { element, fixture, settle } = await open({
      rmode: 'explain',
      ry: 'xx-jobs/jobs',
      rx: 'xx-income/income',
    });
    const picker = fixture.debugElement.query(By.css('.xs lx-indicator-select'))
      .componentInstance as IndicatorSelectComponent;
    const input = element.querySelector<HTMLInputElement>('.xs input')!;
    const groups = picker.groups();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await settle();
    expect(picker.groups()).toBe(groups);
    fixture.componentRef.setInput('rx', 'xx-density/density');
    await settle();
    expect(element.querySelector('.xs input')).toBe(input);
    expect(input.value).toBe('Population density');
  });

  it('Explain…: refuses a forbidden pair and more than six indicators, with notices', async () => {
    const { last } = await open({
      rmode: 'explain',
      ry: 'xx-offences/offences',
      rx: 'xx-turnout/turnout,xx-jobs/jobs,xx-income/income,xx-density/density,xx-grants/grants,xx-roads/roads,xx-rare/rare,xx-doctors/doctors',
    });
    expect(last().state.xs).not.toContain('xx-turnout/turnout');
    expect(last().state.xs.length).toBe(6);
    expect(last().notices.some((n) => n.includes('never compared'))).toBe(true);
    expect(last().notices.some((n) => n.includes('at most 6'))).toBe(true);
  });

  it('Explain…: an indicator that repeats another is a notice', async () => {
    const base = testRelations();
    const jobs = base.indicators.find((i) => i.indicatorId === 'jobs')!;
    const copy = { ...jobs, datasetId: 'xx-jobs2', indicatorId: 'jobs2' };
    const file = testRelations({ indicators: [...base.indicators, copy] });
    const { element } = await open(
      { rmode: 'explain', ry: 'xx-income/income', rx: 'xx-jobs/jobs,xx-jobs2/jobs2' },
      new RelationsData(relationsCatalog(file), file),
    );
    expect(element.querySelector('lx-relations-explain .problem')!.textContent).toContain(
      'Adds nothing to the indicators before it',
    );
  });

  it('Explain…: the comparison inside parents is off, with its reason, where no place has one', async () => {
    const file = testRelations({ parents: undefined });
    const { element, last } = await open(
      { rmode: 'explain', ry: 'xx-jobs/jobs', rx: 'xx-income/income', rwithin: '1' },
      new RelationsData(relationsCatalog(file), file),
    );
    const boxes = element.querySelectorAll<HTMLInputElement>('.options input[type="checkbox"]');
    expect(boxes[1].checked).toBe(false);
    expect(boxes[1].disabled).toBe(true);
    expect(element.querySelector('.options')!.textContent).toContain(
      'without the larger area each is in',
    );
    expect(last().state.within).toBe(false);
  });

  it('says a file that did not load could not be loaded, and tries again', async () => {
    class Offline extends RelationsData {
      offline = true;
      override relations(country: string, level: GeoLevel) {
        return this.offline
          ? throwError(() => new HttpErrorResponse({ status: 0 }))
          : super.relations(country, level);
      }
    }
    const data = new Offline();
    const { element, settle } = await open({ rind: 'xx-jobs/jobs' }, data);
    expect(element.textContent).toContain('could not be loaded');
    expect(element.textContent).not.toContain('No relations were computed');
    data.offline = false;
    [...element.querySelectorAll('button')]
      .find((b) => b.textContent!.trim() === 'Try again')!
      .click();
    await settle();
    expect(rowNames(element).length).toBeGreaterThan(5);
  });

  it('shows an empty state when the level has no file', async () => {
    const { element, last } = await open({}, new RelationsData(relationsCatalog(), null));
    expect(element.textContent).toContain('No relations were computed');
    expect(last().state.level).toBeNull();
  });

  it('offers the examples it can open, keeps its default and shows the note of the one opened', async () => {
    const ref = (id: string) => ({ datasetId: `xx-${id}`, indicatorId: id });
    const example = (id: string, others: string[]): RelationsExample => ({
      id,
      title: `Title of ${id}`,
      question: `Question of ${id}?`,
      mode: 'explain',
      indicator: ref('jobs'),
      others: others.map(ref),
      level: 'lau',
      lookFor: `Look at ${id}.`,
    });
    const source = () => {
      const data = new RelationsData();
      data.examplesValue = {
        ...TEST_EXAMPLES,
        relations: [example('unknown', ['none']), example('jobs', ['income', 'doctors'])],
      };
      return data;
    };
    const cards = (element: HTMLElement) =>
      [...element.querySelectorAll<HTMLElement>('lx-example-gallery a.example')].map(
        (a) => a.dataset['example'],
      );
    const bare = await open({}, source());
    expect(cards(bare.element)).toEqual(['jobs']);
    expect(bare.last().state.mode).toBe('with');
    expect(bare.element.querySelector('lx-example-note')).toBeNull();
    TestBed.resetTestingModule();

    const opened = await open(
      { rmode: 'explain', ry: 'xx-jobs/jobs', rx: 'xx-doctors/doctors,xx-income/income' },
      source(),
    );
    expect(opened.last().notices).toEqual([]);
    expect(opened.element.querySelector('lx-example-note')?.textContent).toContain('Look at jobs.');
    expect(opened.element.querySelector('[aria-current="true"]')).not.toBeNull();
    expect(opened.element.querySelector('lx-example-note .changed')).toBeNull();
  });
});

/** A slow device: every look at the clock is a slice later, so each slice runs one step. */
function slowClock() {
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => (now += SLICE_MS));
}

/** Counts the reads of an array's items. */
function counted<T>(items: readonly T[]) {
  const count = { reads: 0 };
  const proxy = new Proxy(items as T[], {
    get(target, name, receiver) {
      if (typeof name === 'string' && /^\d+$/.test(name)) {
        count.reads++;
      }
      return Reflect.get(target, name, receiver) as unknown;
    },
  });
  return { proxy, count };
}

const pause = async (timers: number) => {
  for (let i = 0; i < timers; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

describe('RelationsPanelComponent on a slow device', () => {
  beforeEach(() => slowClock());
  afterEach(() => vi.restoreAllMocks());

  it('keeps the address of a link, and says it loads, until the level is prepared', async () => {
    const { fixture, element, reports } = await open(
      { rind: 'xx-jobs/jobs', rcat: 'economy', rgrade: 'fragile', rsort: 'grade', ry: 'xx-nope/n' },
      new RelationsData(),
      { wait: false },
    );
    expect(reports).toEqual([]);
    let loading = 0;
    await until(fixture, () => {
      if (reports.length === 0) {
        loading++;
        expect(element.textContent).toContain(LOADING);
        expect(element.textContent).not.toContain('No relations were computed');
      }
      return reports.length > 0;
    });
    expect(loading).toBeGreaterThan(2);
    await until(fixture, () => !element.textContent!.includes(LOADING));
    for (const { state, notices } of reports) {
      expect(state.indicator).toBe('xx-jobs/jobs');
      expect(state.categories).toEqual(['economy']);
      expect(state.grades).toEqual(['fragile']);
      expect(state.sort).toBe('grade');
      expect(notices.some((n) => n.includes('xx-nope/n'))).toBe(true);
    }
  });

  it('a level chosen while another is prepared is the only one shown', async () => {
    class TwoLevels extends RelationsData {
      override relations(country: string, level: GeoLevel) {
        const file = testRelations();
        return level === 'nuts3'
          ? of({ ...file, level, indicators: file.indicators.slice(0, 5) })
          : super.relations(country, level);
      }
      override geography(country: string) {
        return super.geography(country).pipe(
          map((g) => ({
            ...g,
            entities: [
              ...g.entities,
              ...g.entities
                .filter((e) => e.level === 'lau')
                .map((e) => ({ ...e, id: `N${e.id}`, level: 'nuts3' as GeoLevel, parentId: 'XX' })),
            ],
          })),
        );
      }
    }
    const { fixture, element, reports } = await open(
      { rlevel: 'nuts3', rind: 'xx-jobs/jobs' },
      new TwoLevels(),
      { wait: false },
    );
    expect(reports).toEqual([]);
    fixture.componentRef.setInput('rlevel', 'lau');
    fixture.detectChanges();
    const counts = () => element.querySelector('.counts')?.textContent ?? '';
    await until(fixture, () => counts() !== '');
    expect(counts()).toContain('11 pairs computed');
    expect(reports.every((r) => r.state.level === 'lau')).toBe(true);
    fixture.componentRef.setInput('rlevel', 'nuts3');
    fixture.detectChanges();
    expect(rowNames(element)).toEqual([]);
    expect(element.textContent).toContain(LOADING);
    await until(fixture, () => counts() !== '');
    expect(counts()).toContain('4 pairs computed');
  });

  it('prepares nothing more once the page is left', async () => {
    const file = testRelations();
    const { proxy, count } = counted(file.indicators);
    const data = new RelationsData(relationsCatalog(file), { ...file, indicators: proxy });
    const { fixture, reports } = await open({ rind: 'xx-jobs/jobs' }, data, { wait: false });
    expect(count.reads).toBeGreaterThan(0);
    fixture.destroy();
    const before = count.reads;
    await pause(40);
    expect(count.reads).toBe(before);
    expect(reports).toEqual([]);
  });
});

describe('RelationsWithComponent on a slow device', () => {
  beforeEach(() => slowClock());
  afterEach(() => vi.restoreAllMocks());

  async function openWith(
    indicator: string,
    set: PreparedRelations = prepareRelations(testRelations()),
    inputs: Record<string, unknown> = {},
  ) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: APP_CONFIG, useValue: TEST_CONFIG },
        { provide: LocatrixDataSource, useValue: new RelationsData() },
      ],
    });
    const fixture = TestBed.createComponent(RelationsWithComponent);
    for (const [name, value] of Object.entries({ set, indicator, ...inputs })) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const component = fixture.componentInstance;
    return {
      fixture,
      element,
      component,
      set,
      keys: () => component['rows']().map((r) => r.key),
      listed: () => until(fixture, () => !!element.querySelector('table')),
      weighed: () =>
        until(fixture, () => component['weighed']() === component['scan']()?.rows.length),
    };
  }

  /** The keys listed for an indicator, computed at once: heads by |ρ|. */
  const heads = (set: PreparedRelations, key: string) =>
    scanWith(set, key)!.rows.filter((r) => !r.definition && !r.copyOf);

  it('says it loads, then lists the rows', async () => {
    const { element, listed, keys, set } = await openWith('xx-jobs/jobs');
    expect(element.textContent).toContain(LOADING);
    expect(element.textContent).not.toContain('Choose an indicator');
    expect(element.textContent).not.toContain('No indicator matches');
    await listed();
    expect(element.textContent).not.toContain(LOADING);
    expect(keys()).toEqual(heads(set, 'xx-jobs/jobs').map((r) => r.key));
  });

  it('shows only the indicator chosen last, never the old list under its name', async () => {
    const { fixture, element, set, keys, listed } = await openWith('xx-jobs/jobs');
    await pause(4);
    fixture.componentRef.setInput('indicator', 'xx-roads/roads');
    fixture.detectChanges();
    await until(fixture, () => {
      const table = element.querySelector('.card-title');
      if (table) {
        expect(table.textContent).toContain('What goes with Roads per inhabitant');
      }
      return !!table;
    });
    expect(keys()).toEqual(heads(set, 'xx-roads/roads').map((r) => r.key));

    const chips = element.querySelectorAll('.chips-row').length;
    fixture.componentRef.setInput('indicator', 'xx-doctors/doctors');
    fixture.detectChanges();
    expect(element.querySelector('table')).toBeNull();
    expect(element.querySelector('.counts')!.textContent).toBe('');
    expect(element.textContent).toContain(LOADING);
    expect(element.querySelectorAll('.chips-row').length).toBe(chips);
    await listed();
    expect(keys()).toEqual(heads(set, 'xx-doctors/doctors').map((r) => r.key));

    // Back before the next scan is done: the list that was there, at once.
    fixture.componentRef.setInput('indicator', 'xx-jobs/jobs');
    fixture.detectChanges();
    await pause(3);
    fixture.componentRef.setInput('indicator', 'xx-doctors/doctors');
    fixture.detectChanges();
    await pause(60);
    fixture.detectChanges();
    expect(element.querySelector('.card-title')!.textContent).toContain('Doctors per 1,000');
    expect(keys()).toEqual(heads(set, 'xx-doctors/doctors').map((r) => r.key));
  });

  it('computes nothing more once it is left, in the scan or in the evidence', async () => {
    const prepared = prepareRelations(testRelations());
    const scanned = counted(prepared.indicators);
    const first = await openWith('xx-jobs/jobs', { ...prepared, indicators: scanned.proxy });
    await pause(3);
    expect(first.element.querySelector('table')).toBeNull();
    first.fixture.destroy();
    const scans = scanned.count.reads;
    expect(scans).toBeGreaterThan(0);
    await pause(40);
    expect(scanned.count.reads).toBe(scans);
    TestBed.resetTestingModule();

    const places = counted(prepared.artifact.population);
    const artifact = { ...prepared.artifact, population: places.proxy };
    const second = await openWith('xx-jobs/jobs', { ...prepared, artifact });
    await second.listed();
    await until(second.fixture, () => places.count.reads > 0);
    second.fixture.destroy();
    const weighed = places.count.reads;
    await pause(40);
    expect(places.count.reads).toBe(weighed);
    expect(weighed).toBeLessThan(prepared.artifact.places.length * 11);
  });

  it('fills the badges in without making the rows again', async () => {
    const { element, component, listed, weighed } = await openWith('xx-jobs/jobs');
    await listed();
    const rows = component['rows']();
    expect(rows.length).toBeGreaterThan(5);
    expect(element.querySelectorAll('td .grade').length).toBeLessThan(rows.length);
    await weighed();
    expect(element.querySelectorAll('td .grade').length).toBe(rows.length);
    expect(component['rows']()).toBe(rows);
    expect(element.querySelector('.counts')!.textContent).toContain('evidence weighed for 11');
  });

  it('lists by grade what the evidence of each row says, once it is weighed', async () => {
    const { fixture, component, set, keys, weighed } = await openWith('xx-jobs/jobs', undefined, {
      sort: 'grade',
    });
    await weighed();
    const scan = scanWith(set, 'xx-jobs/jobs')!;
    const grades = new Map(
      scan.rows.map((r) => [
        r.key,
        weighEvidence(rowEvidenceInput(set, scan, r), { skip: ['denominator'] }).grade,
      ]),
    );
    const listed = heads(set, 'xx-jobs/jobs').map((r) => r.key);
    const sorted = GRADE_ORDER.flatMap((g) => listed.filter((k) => grades.get(k) === g));
    expect(new Set(grades.values()).size).toBeGreaterThan(1);
    expect(keys()).toEqual(sorted);

    const before = new Map(component['rows']().map((r) => [r.key, r]));
    fixture.componentRef.setInput('sort', 'rho');
    fixture.componentRef.setInput('grades', ['fragile']);
    fixture.detectChanges();
    expect(keys()).toEqual(listed.filter((k) => grades.get(k) === 'fragile'));
    expect(component['rows']().every((r) => before.get(r.key) === r)).toBe(true);
  });
});
