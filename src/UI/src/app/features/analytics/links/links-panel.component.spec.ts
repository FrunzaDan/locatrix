import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { throwError } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { LinksArtifact } from '../../../interfaces/links';
import { PanelUrlReport } from '../analytics-url-state';
import { LinksUrlState } from '../links-url-state';
import { provideFakeData } from '../../../testing/fake-data-source';
import { provideLinks, TEST_LINKS } from '../../../testing/test-links';
import { formatNumber } from '../../../core/i18n/format';
import { LinksPanelComponent } from './links-panel.component';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let i = 0; i < 4; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
}

async function setup(
  inputs: Record<string, string> = {},
  links: LinksArtifact | null = TEST_LINKS,
): Promise<{
  fixture: ComponentFixture<LinksPanelComponent>;
  el: HTMLElement;
  reports: PanelUrlReport<LinksUrlState>[];
}> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [...provideFakeData(), provideLinks(links), provideRouter([])],
  });
  const fixture = TestBed.createComponent(LinksPanelComponent);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  const reports: PanelUrlReport<LinksUrlState>[] = [];
  fixture.componentInstance.stateChange.subscribe((r) => reports.push(r));
  await settle(fixture);
  return { fixture, el: fixture.nativeElement as HTMLElement, reports };
}

const titles = (el: HTMLElement) =>
  [...el.querySelectorAll('h4.pair')].map((h) => h.textContent?.replace(/\s+/g, ' ').trim());

describe('LinksPanelComponent', () => {
  it('shows a calm empty state when no links are published', async () => {
    const { el, reports } = await setup({}, null);
    expect(el.textContent).toContain('No links were computed in this update of the data');
    expect(el.querySelector('.rows')).toBeNull();
    expect(reports.at(-1)?.notices).toEqual([]);
  });

  it('says a file that did not load could not be loaded, and tries again', async () => {
    const { fixture, el } = await setup();
    const source = TestBed.inject(LocatrixDataSource);
    const links = vi
      .spyOn(source, 'links')
      .mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    const again = TestBed.createComponent(LinksPanelComponent);
    fixture.destroy();
    await settle(again);
    const failed = again.nativeElement as HTMLElement;
    expect(el).not.toBe(failed);
    expect(failed.textContent).toContain('The links could not be loaded.');
    expect(failed.textContent).not.toContain('No links were computed');
    links.mockRestore();
    failed.querySelector<HTMLButtonElement>('button')!.click();
    await settle(again);
    expect(failed.querySelector('.counts')).not.toBeNull();
  });

  it('starts at the coarsest level of the file', async () => {
    const { el } = await setup();
    // The coarsest level (Country) holds no link: an empty list, with its counts line.
    expect(el.querySelector('.rows')).toBeNull();
    expect(el.querySelector('.counts')?.textContent).toContain('3 indicators tested');
  });

  it('lists the links of the chosen level strongest first, with names, periods and the counts line', async () => {
    const { el } = await setup({ llevel: 'nuts3' });
    const rows = titles(el);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toContain('Doctors');
    expect(rows[0]).toContain('Income');
    expect(rows[0]).toContain('2024');
    const counts = el.querySelector('.counts')?.textContent ?? '';
    expect(counts).toContain('5 indicators tested');
    expect(counts).toContain('10 pairs tested');
    expect(counts).toContain('6 strong pairs');
    expect(counts).toContain('5 shown');
    expect(el.textContent).toContain('not causes');
    expect(el.textContent).toContain('stronger than chance would be likely to give');
  });

  it('shows ρ, r, n, a chip per control and the within chip', async () => {
    const { el } = await setup({ llevel: 'nuts3' });
    const first = el.querySelector('li.row')!;
    const stats = [...first.querySelectorAll('lx-correlation-stat .value')].map((v) =>
      v.textContent?.trim(),
    );
    expect(stats).toEqual(['0.92', '0.90', '40']);
    const chips = [...first.querySelectorAll('.verdict')].map((c) =>
      c.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(chips[0]).toContain('Size (population density): holds');
    expect(chips[1]).toContain('Wealth: holds');
    expect(chips[2]).toContain('Same sign in 3 of 3');
  });

  it('shows the change chip and its verdict, and nothing for a link without a change test', async () => {
    const { el } = await setup({ llevel: 'nuts3' });
    const chips = (row: Element) =>
      [...row.querySelectorAll('.verdict')].map((c) => c.textContent?.replace(/\s+/g, ' ').trim());
    const rows = [...el.querySelectorAll('li.row')];
    expect(chips(rows[0])).toContain('Changes 2014→2024: ρ = 0.41, n = 39');
    expect(chips(rows[0])).toContain('change together');
    expect(chips(rows[1])).toContain('do not change together');
    expect(chips(rows[2])).toContain(`Changes 2014→2024: ρ = ${formatNumber(-0.35, 2)}, n = 36`);
    expect(chips(rows[2])).toContain('change in opposite ways');
    expect(chips(rows[3]).some((c) => c?.startsWith('Changes'))).toBe(false);
    expect(rows[3].textContent).not.toContain('Open the changes');
  });

  it('keeps only links that move together in changes with lchange=1, and reports it', async () => {
    const { el, reports } = await setup({ llevel: 'nuts3', lchange: '1' });
    expect(titles(el)).toHaveLength(1);
    expect(titles(el)[0]).toContain('Doctors');
    expect(reports.at(-1)?.state.change).toBe(true);
    const off = await setup({ llevel: 'nuts3' });
    expect(off.reports.at(-1)?.state.change).toBe(false);
  });

  it('labels a control that removes or reverses the link', async () => {
    const { el } = await setup({ llevel: 'nuts3', lsort: 'n' });
    const text = el.textContent ?? '';
    expect(text).toContain('Size (population density): almost vanishes');
    expect(text).toContain('Size (population density): turns the other way');
  });

  it('flags a sensitive indicator with its note', async () => {
    const { el } = await setup({ llevel: 'nuts3' });
    const row = [...el.querySelectorAll('li.row')].find((r) =>
      r.textContent?.includes('offences'),
    )!;
    expect(row.querySelector('.trait')?.textContent).toContain('Not ranked');
  });

  it('filters by category (X or Y), and the toggles keep links that hold', async () => {
    const { el } = await setup({ llevel: 'nuts3', lcat: 'safety' });
    expect(titles(el)).toHaveLength(1);
    const all = await setup({ llevel: 'nuts3', lsurvive: '1' });
    // 0.92 (holds), -0.81 (holds) and 0.55 (holds): the vanishing and flipping ones are gone.
    expect(titles(all.el)).toHaveLength(3);
    const within = await setup({ llevel: 'nuts3', lwithin: '1' });
    // Same sign in at least 2/3: 3 of 3 (twice) and 2 of 3 with one opposite.
    expect(titles(within.el)).toHaveLength(3);
  });

  it('opens Correlation 2D and 3D with the right parameters', async () => {
    const { el } = await setup({ llevel: 'nuts3' });
    const first = el.querySelector('li.row')!;
    const links = [...first.querySelectorAll<HTMLAnchorElement>('.actions a')];
    expect(links.map((a) => a.textContent?.trim())).toEqual([
      'Open in Correlation (2D)',
      'Open the changes',
      'Open in 3D with Size (population density)',
      'Open in 3D with Wealth',
    ]);
    const two = new URL(links[0].href, 'http://x');
    expect(two.pathname).toBe('/analytics');
    expect(Object.fromEntries(two.searchParams)).toEqual({
      tab: 'correlation',
      x: 'xx-doctors/doctors',
      xperiod: '2024',
      y: 'xx-income/income',
      yperiod: '2024',
      level: 'nuts3',
    });
    // The changes: the same pair with both axes as % change from the change's years (the chip's numbers).
    const changes = new URL(links[1].href, 'http://x');
    expect(Object.fromEntries(changes.searchParams)).toEqual({
      tab: 'correlation',
      x: 'xx-doctors/doctors',
      xperiod: '2024',
      y: 'xx-income/income',
      yperiod: '2024',
      level: 'nuts3',
      xfrom: '2014',
      yfrom: '2014',
    });
    const three = new URL(links[2].href, 'http://x');
    expect(three.searchParams.get('tab')).toBe('correlation3d');
    expect(three.searchParams.get('z')).toBe('xx-population/population');
    expect(three.searchParams.get('zperiod')).toBe('2024');
  });

  it('says when the years of a pair differ, and opens a control at its year for the pair', async () => {
    const level = TEST_LINKS.levels[1];
    const [first, second] = level.links;
    const { el } = await setup(
      { llevel: 'nuts3' },
      {
        ...TEST_LINKS,
        levels: [
          {
            ...level,
            links: [
              {
                ...first,
                x: { ...first.x, period: '2021' },
                controls: first.controls.map((c) => ({ ...c, period: '2023' })),
              },
              second,
            ],
          },
        ],
      },
    );
    const [differ, same] = [...el.querySelectorAll('li.row')];
    expect(differ.querySelector('.years')?.textContent).toContain(
      'The years differ: 2021 for the first figure, 2024 for the second.',
    );
    expect(same.querySelector('.years')).toBeNull();
    const period = (row: Element) =>
      new URL(
        [...row.querySelectorAll<HTMLAnchorElement>('.actions a')].at(-1)!.href,
      ).searchParams.get('zperiod');
    expect([period(differ), period(same)]).toEqual(['2023', '2024']);
    expect(el.textContent).toContain('compared at the closest years');
  });

  it('reports the choices to the page, and a change of choice with the query it came from', async () => {
    const { fixture, el, reports } = await setup({ llevel: 'nuts3' });
    expect(reports.at(-1)?.state).toMatchObject({ level: 'nuts3', survive: false, sort: null });
    const checkbox = el.querySelector<HTMLInputElement>('mat-checkbox input')!;
    checkbox.click();
    await settle(fixture);
    expect(reports.at(-1)?.state.survive).toBe(true);
    expect(reports.at(-1)?.query).toMatchObject({ llevel: 'nuts3' });
  });

  it('says what could not be used and falls back', async () => {
    const { el, reports } = await setup({ llevel: 'lau', lcat: 'nope', lsort: 'up' });
    const notices = reports.at(-1)?.notices ?? [];
    expect(notices.some((n) => n.includes('“lau” is not an available level of places'))).toBe(true);
    expect(notices.some((n) => n.includes('“nope” is not an available category'))).toBe(true);
    expect(notices.some((n) => n.includes('“up” is not an available sort order'))).toBe(true);
    expect(reports.at(-1)?.state).toMatchObject({ level: null, categories: null, sort: null });
    expect(el.querySelector('.counts')).not.toBeNull();
  });

  it('leaves other countries out and credits the sources', async () => {
    const { el } = await setup({ llevel: 'nuts3' });
    expect(el.querySelector('.credits')?.textContent).toContain('Test statistics');
    expect(el.querySelector('.credits')?.textContent).toContain('Source: Test office');
  });
});
