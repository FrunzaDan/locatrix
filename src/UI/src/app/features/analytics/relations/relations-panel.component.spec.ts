import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { TEST_CONFIG } from '../../../testing/fake-data-source';
import { RelationsData, relationsCatalog, testRelations } from '../../../testing/test-relations';
import { PanelUrlReport } from '../analytics-url-state';
import { RelationsUrlState } from '../relations-url-state';
import { RelationsPanelComponent } from './relations-panel.component';

async function open(inputs: Record<string, string>, data = new RelationsData()) {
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
    fixture.componentRef.setInput('rgrade', 'too-few');
    await settle();
    expect(rowNames(element)).toEqual([]);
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

  it('Explain…: refuses a forbidden pair and more than six indicators, with notices', async () => {
    const { last } = await open({
      rmode: 'explain',
      ry: 'xx-offences/offences',
      rx: 'xx-turnout/turnout,xx-jobs/jobs,xx-income/income,xx-density/density,xx-grants/grants,xx-roads/roads,xx-rare/rare,xx-doctors/doctors',
    });
    expect(last().state.xs).not.toContain('xx-turnout/turnout');
    expect(last().state.xs.length).toBe(6);
    expect(last().notices.some((n) => n.includes('never compared'))).toBe(true);
    expect(last().notices.some((n) => n.includes('At most 6'))).toBe(true);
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
      'repeats the indicators before it',
    );
  });

  it('shows an empty state when the level has no file', async () => {
    const { element, last } = await open({}, new RelationsData(relationsCatalog(), null));
    expect(element.textContent).toContain('No relations were computed');
    expect(last().state.level).toBeNull();
  });
});
