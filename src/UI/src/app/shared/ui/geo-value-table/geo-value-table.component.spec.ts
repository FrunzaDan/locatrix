import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { FakeDataSource, provideFakeData, TEST_CONTENT } from '../../../testing/fake-data-source';
import { coverageGapCatalog, flaggedCatalog } from '../../../testing/flagged-data';
import { valueFlag } from '../../analytics/flags';
import { GeoValueRow, GeoValueTableComponent } from './geo-value-table.component';

describe('GeoValueTableComponent', () => {
  const dataset = flaggedCatalog().datasets[0];
  const rows: GeoValueRow[] = [
    { id: 'XX1', name: 'North', value: 100, rank: 2, flag: valueFlag(dataset, 'p') },
    { id: 'XX2', name: 'South', value: 200, rank: 1, flag: valueFlag(dataset, 'x') },
    { id: 'XX3', name: 'West', value: 50, rank: 3, flag: null },
  ];

  beforeEach(() =>
    TestBed.configureTestingModule({ providers: [...provideFakeData(), provideRouter([])] }),
  );

  async function render(input: readonly GeoValueRow[], extra: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(GeoValueTableComponent);
    fixture.componentRef.setInput('rows', input);
    fixture.componentRef.setInput('unit', 'persons');
    fixture.componentRef.setInput('exportName', 'population');
    for (const [name, value] of Object.entries(extra)) {
      fixture.componentRef.setInput(name, value);
    }
    const selected: string[] = [];
    fixture.componentInstance.rowSelected.subscribe((id) => selected.push(id));
    await fixture.whenStable();
    lastSelected = selected;
    return fixture.nativeElement as HTMLElement;
  }
  let lastSelected: string[] = [];

  const valueCell = (el: HTMLElement, name: string) =>
    [...el.querySelectorAll('tr')]
      .find((tr) => tr.textContent?.includes(name))
      ?.querySelector('td.num');

  it('shows the source flag next to a value in words, with the code in its hover text', async () => {
    const el = await render(rows);
    const north = valueCell(el, 'North')!;
    expect(north.textContent).toContain('100 people');
    const flag = north.querySelector('lx-value-flag')!;
    expect(flag.textContent).toContain('provisional');
    expect(flag.textContent).toContain('Source flag:'); // read by screen readers before the word
    expect(flag.getAttribute('title')).toBe('Source flag “p”: provisional');
    expect(valueCell(el, 'West')!.querySelector('lx-value-flag')).toBeNull();
  });

  it('explains the flags shown, including a code the source did not describe', async () => {
    const el = await render(rows);
    expect(el.querySelector('.flag-legend')?.textContent).toContain(
      'Flags set by the source: p = provisional; x = not described by the source.',
    );
    expect(valueCell(el, 'South')!.textContent).toContain('flag “x”');
  });

  it('shows no legend when no value has a flag', async () => {
    const el = await render(rows.map((r) => ({ ...r, flag: null })));
    expect(el.querySelector('.flag-legend')).toBeNull();
    expect(el.querySelector('lx-value-flag')).toBeNull();
  });

  it('exports the flag code and its meaning as CSV columns', async () => {
    const blobs: Blob[] = [];
    const create = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:test';
    });
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    try {
      const el = await render(rows);
      el.querySelector<HTMLButtonElement>('.toolbar button')!.click();
      const lines = (await blobs[0].text()).replace('﻿', '').split('\r\n');
      expect(lines[0]).toBe('rank (1 = highest),id,name,value,unit,flag,flag_meaning,context');
      expect(lines).toContain('2,XX1,North,100,persons,p,provisional,');
      expect(lines).toContain('1,XX2,South,200,persons,x,,');
      expect(lines).toContain('3,XX3,West,50,persons,,,');
      expect(lines.some((l) => l.startsWith('#'))).toBe(false);
    } finally {
      create.mockRestore();
      revoke.mockRestore();
      click.mockRestore();
    }
  });

  it('says which row is pointed at, and marks the row the map points at (hover wave, idea 3)', async () => {
    const fixture = TestBed.createComponent(GeoValueTableComponent);
    fixture.componentRef.setInput('rows', rows);
    fixture.componentRef.setInput('unit', 'persons');
    fixture.componentRef.setInput('exportName', 'population');
    fixture.componentRef.setInput('hoveredId', 'XX3');
    const said: (string | null)[] = [];
    fixture.componentInstance.rowHovered.subscribe((id) => said.push(id));
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const row = (name: string) =>
      [...el.querySelectorAll('tbody tr')].find((tr) => tr.textContent?.includes(name))!;
    expect(row('West').classList).toContain('pointed');
    expect(row('North').classList).not.toContain('pointed');
    row('North').dispatchEvent(new MouseEvent('mouseenter'));
    row('North').dispatchEvent(new MouseEvent('mouseleave'));
    expect(said).toEqual(['XX1', null]);
  });

  describe('with a sensitive or categorical indicator (ADR-0048)', () => {
    const party = {
      sensitivity: 'civic' as const,
      categories: [
        { code: 1, label: 'PSD' },
        { code: 2, label: 'Independent' },
      ],
    };
    const coded: GeoValueRow[] = [
      { id: 'XX1', name: 'North', value: 1, rank: null, flag: null },
      { id: 'XX2', name: 'South', value: 2, rank: null, flag: null },
    ];

    it('has no rank column for a sensitive number and says its note once', async () => {
      const el = await render(rows, { traits: { sensitivity: 'identity' } });
      expect(el.querySelector('th.rank')).toBeNull();
      expect(el.querySelectorAll('.trait-note')).toHaveLength(1);
      expect(valueCell(el, 'North')!.textContent).toContain('100 people');
      const plain = await render(rows);
      expect(plain.querySelector('th.rank')).not.toBeNull();
      expect(plain.querySelector('.trait-note')).toBeNull();
    });

    it('prints the label of a category and exports code, label and note, without a rank', async () => {
      const blobs: Blob[] = [];
      const create = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
        blobs.push(blob as Blob);
        return 'blob:test';
      });
      const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
      const click = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);
      try {
        const el = await render(coded, { traits: party });
        expect(valueCell(el, 'North')!.textContent?.trim()).toBe('PSD');
        expect(valueCell(el, 'South')!.textContent?.trim()).toBe('Independent');
        el.querySelector<HTMLButtonElement>('.toolbar button')!.click();
        const lines = (await blobs[0].text()).replace('\uFEFF', '').split('\r\n');
        expect(lines[0]).toBe('id,name,value,value_label,unit,flag,flag_meaning,context');
        expect(lines).toContain('XX1,North,1,PSD,persons,,,');
        expect(lines.some((l) => l.includes('An election result'))).toBe(true);
      } finally {
        create.mockRestore();
        revoke.mockRestore();
        click.mockRestore();
      }
    });
  });

  it('ends the CSV with the sources and licences it is given, as “#” rows', async () => {
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      const fixture = TestBed.createComponent(GeoValueTableComponent);
      fixture.componentRef.setInput('rows', rows);
      fixture.componentRef.setInput('exportNotes', ['Source “Test statistics”', 'Disclaimer']);
      await fixture.whenStable();
      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLButtonElement>('.toolbar button')!
        .click();
      const lines = (await blobs[0].text()).replace('\uFEFF', '').split('\r\n');
      expect(lines[0]).toContain('rank');
      expect(lines.slice(-2)).toEqual(['#,Source “Test statistics”,,,,,,', '#,Disclaimer,,,,,,']);
    } finally {
      vi.restoreAllMocks();
    }
  });

  describe('with coverage gaps (ADR-0027)', () => {
    const gapDataset = coverageGapCatalog().datasets[0];
    const gapRows: GeoValueRow[] = [
      { id: 'XX1', name: 'North', value: 3, rank: 1, flag: null },
      { id: 'XX2', name: 'South', value: 0, rank: null, flag: valueFlag(gapDataset, 'gap') },
      { id: 'XX5', name: 'Centre', value: 1, rank: 2, flag: null },
    ];
    const rowOf = (el: HTMLElement, name: string) =>
      [...el.querySelectorAll('tr')].find((tr) => tr.textContent?.includes(name))!;

    it('shows the flagged zero with its flag and no rank, and says why', async () => {
      const el = await render(gapRows);
      const south = rowOf(el, 'South');
      expect(south.querySelector('td.mat-column-rank')?.textContent?.trim()).toBe('–');
      expect(south.querySelector('lx-value-flag')?.textContent).toContain(
        'none recorded in the volunteer map',
      );
      expect(el.querySelector('.gap-note')?.textContent).toContain(
        'Values flagged “none recorded in the volunteer map” are not measurements',
      );
      // Sorted by rank, the unranked gap comes after every ranked place.
      const names = [...el.querySelectorAll('tbody tr')].map((tr) =>
        tr.querySelector('button')?.textContent?.trim(),
      );
      expect(names).toEqual(['North', 'Centre', 'South']);
    });

    it('does not compare a gap with the reference', async () => {
      const el = await render(gapRows, {
        reference: { value: 2, label: 'Testland', direction: 'higher-is-better' },
      });
      expect(rowOf(el, 'South').querySelector('td.verdict')?.textContent?.trim()).toBe('');
      expect(rowOf(el, 'Centre').querySelector('td.verdict')?.textContent?.trim()).toBe('Worse');
    });

    it('exports the gap with an empty rank and its flag in the CSV', async () => {
      const blobs: Blob[] = [];
      vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
        blobs.push(blob as Blob);
        return 'blob:test';
      });
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
      try {
        const el = await render(gapRows);
        el.querySelector<HTMLButtonElement>('.toolbar button')!.click();
        const lines = (await blobs[0].text()).replace('\uFEFF', '').split('\r\n');
        expect(lines).toContain(',XX2,South,0,persons,gap,none recorded in the volunteer map,');
        expect(lines).toContain('1,XX1,North,3,persons,,,');
      } finally {
        vi.restoreAllMocks();
      }
    });

    it('shows no gap note when no row is a gap', async () => {
      const el = await render(rows);
      expect(el.querySelector('.gap-note')).toBeNull();
    });
  });

  it('says better or worse than the map’s reference in words, with an icon, as the map’s colours do', async () => {
    const el = await render(rows, {
      reference: { value: 100, label: 'Testland', direction: 'higher-is-better' },
    });
    expect(el.querySelector('th.mat-column-verdict')?.textContent).toContain(
      'Compared with Testland',
    );
    const verdict = (name: string) =>
      [...el.querySelectorAll('tr')]
        .find((tr) => tr.textContent?.includes(name))!
        .querySelector('td.verdict')!;
    expect(verdict('South').textContent?.trim()).toBe('Better');
    expect(verdict('South').querySelector('lx-icon')).not.toBeNull();
    expect(verdict('West').textContent?.trim()).toBe('Worse');
    expect(verdict('North').textContent?.trim()).toBe('Same');
  });

  it('writes better or worse than the reference into the CSV, as code and words', async () => {
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      const el = await render(rows, {
        reference: { value: 100, label: 'Testland', direction: 'higher-is-better' },
      });
      el.querySelector<HTMLButtonElement>('.toolbar button')!.click();
      const lines = (await blobs[0].text()).replace('\uFEFF', '').split('\r\n');
      const header = lines[0].split(',');
      const at = (name: string) =>
        lines.find((l) => l.includes(`,${name},`))!.split(',')[header.indexOf('verdict_meaning')];
      expect(header).toContain('verdict');
      expect(at('South')).toBe('Better than Testland');
      expect(at('West')).toBe('Worse than Testland');
      expect(at('North')).toBe('Same as Testland');
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('has no verdict columns in the CSV without a reference', async () => {
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      const el = await render(rows);
      el.querySelector<HTMLButtonElement>('.toolbar button')!.click();
      const header = (await blobs[0].text()).replace('\uFEFF', '').split('\r\n')[0];
      expect(header).not.toContain('verdict');
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('has no comparison column without a reference', async () => {
    const el = await render(rows);
    expect(el.querySelector('th.mat-column-verdict')).toBeNull();
  });

  it('selects a place from the keyboard with a button on its name, saying which one is selected', async () => {
    const el = await render(rows, { selectedId: 'XX2' });
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('td button.select')];
    expect(buttons.map((b) => b.textContent!.replace(/\s+/g, ' ').trim())).toEqual([
      'South (selected)',
      'North',
      'West',
    ]);
    buttons[1].click();
    expect(lastSelected).toEqual(['XX1']); // once: the row's own click handler does not repeat it
  });

  it('counts one row with the singular noun the page gives, and more rows with the plural', async () => {
    const count = (el: HTMLElement) => el.querySelector('.lx-muted')!.textContent!.trim();
    const nouns = { entityLabel: 'counties', entityLabelOne: 'county' };
    expect(count(await render(rows.slice(0, 1), nouns))).toBe('1 county');
    expect(count(await render(rows, nouns))).toBe('3 counties');
    // Without a singular, the plural stays (no guessed English singular).
    expect(count(await render(rows.slice(0, 1), { entityLabel: 'counties' }))).toBe('1 counties');
  });

  it('shows plain names when rows cannot be selected', async () => {
    const el = await render(rows, { selectable: false });
    expect(el.querySelector('td button.select')).toBeNull();
  });

  describe('pages', () => {
    const many: GeoValueRow[] = Array.from({ length: 1203 }, (_, i) => ({
      id: `XX${i}`,
      name: i === 1202 ? 'Zărnești' : `Place ${i}`,
      value: i,
      rank: i + 1,
    }));
    const live = (el: HTMLElement) =>
      el.querySelector(':scope > [role="status"][aria-live="polite"]')!.textContent!.trim();
    const button = (el: HTMLElement, which: string) =>
      el.querySelector<HTMLButtonElement>(`.mat-mdc-paginator-navigation-${which}`)!;

    it('names the paginator, its buttons and its range after the table', async () => {
      const el = await render(many, {
        entityLabel: 'municipalities',
        caption: 'Municipalities in Alba',
      });
      const paginator = el.querySelector('mat-paginator')!;
      expect(paginator.getAttribute('aria-label')).toBe('Municipalities in Alba, pages');
      expect(button(el, 'next').getAttribute('aria-label')).toBe(
        'Municipalities in Alba: next page',
      );
      expect(button(el, 'previous').getAttribute('aria-label')).toBe(
        'Municipalities in Alba: previous page',
      );
      expect(button(el, 'first').getAttribute('aria-label')).toBe(
        'Municipalities in Alba: first page',
      );
      expect(button(el, 'last').getAttribute('aria-label')).toBe(
        'Municipalities in Alba: last page',
      );
      const range = paginator.querySelector('.mat-mdc-paginator-range-label')!;
      expect(range.textContent!.trim()).toBe('Municipalities 1–10 of 1,203');
      // The table's own live region says page changes, so the range is not a second one.
      expect(range.getAttribute('aria-live')).toBe('off');
      expect(range.getAttribute('role')).toBeNull();
    });

    it('names the paginator after the rows when the caller gives no caption', async () => {
      const el = await render(many, { entityLabel: 'places' });
      expect(el.querySelector('mat-paginator')!.getAttribute('aria-label')).toBe('Places, pages');
      expect(button(el, 'last').getAttribute('aria-label')).toBe('Places: last page');
    });

    it('says a page change in a polite live region, but nothing on first render', async () => {
      const fixture = TestBed.createComponent(GeoValueTableComponent);
      fixture.componentRef.setInput('rows', many);
      fixture.componentRef.setInput('entityLabel', 'places');
      fixture.componentRef.setInput('filterable', true);
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      expect(live(el)).toBe('');

      button(el, 'next').click();
      await fixture.whenStable();
      expect(live(el)).toBe('Page 2 of 121: places 11–20');
      expect(el.querySelector('.mat-mdc-paginator-range-label')!.textContent!.trim()).toBe(
        'Places 11–20 of 1,203',
      );
      button(el, 'last').click();
      await fixture.whenStable();
      expect(live(el)).toBe('Page 121 of 121: places 1,201–1,203');

      const input = el.querySelector<HTMLInputElement>('input[type="search"]')!;
      input.value = 'zarn';
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      expect(live(el)).toBe('1 of 1,203 places match “zarn”');
    });

    it('keeps the page when new rows arrive, and moves back only past the new end', async () => {
      const fixture = TestBed.createComponent(GeoValueTableComponent);
      fixture.componentRef.setInput('rows', many);
      fixture.componentRef.setInput('entityLabel', 'places');
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      const range = () => el.querySelector('.mat-mdc-paginator-range-label')!.textContent!.trim();
      button(el, 'next').click();
      await fixture.whenStable();
      button(el, 'next').click();
      await fixture.whenStable();
      expect(range()).toBe('Places 21–30 of 1,203');
      const said = live(el);

      // A clock frame or live poll: the same places with new values, as a new array.
      fixture.componentRef.setInput(
        'rows',
        many.map((r) => ({ ...r, value: r.value === null ? null : r.value + 1 })),
      );
      await fixture.whenStable();
      expect(range()).toBe('Places 21–30 of 1,203');
      expect(live(el)).toBe(said);

      // Fewer rows than the page needs: the last page that exists.
      fixture.componentRef.setInput('rows', many.slice(0, 15));
      await fixture.whenStable();
      expect(range()).toBe('Places 11–15 of 15');
    });
  });

  it('sorts names in the country’s collation, not by code unit', async () => {
    (TestBed.inject(LocatrixDataSource) as FakeDataSource).contentValue = {
      ...TEST_CONTENT,
      collation: 'ro',
    };
    const names = [
      'Zvoriștea',
      'Ștefănești',
      'Suceava',
      'Sălaj',
      'Țicleni',
      'Întorsura Buzăului',
      'Iași',
    ];
    const fixture = TestBed.createComponent(GeoValueTableComponent);
    fixture.componentRef.setInput(
      'rows',
      names.map((name, i) => ({ id: `XX${i}`, name, value: i, rank: i + 1 })),
    );
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const nameHeader = [...el.querySelectorAll<HTMLElement>('th')].find((th) =>
      th.textContent?.trim().startsWith('Name'),
    )!;
    nameHeader.click();
    await fixture.whenStable();
    const shown = [...el.querySelectorAll('tbody tr')].map((tr) =>
      names.find((n) => tr.textContent?.includes(n)),
    );
    expect(shown).toEqual([
      'Iași',
      'Întorsura Buzăului',
      'Sălaj',
      'Suceava',
      'Ștefănești',
      'Țicleni',
      'Zvoriștea',
    ]);
  });

  it('links each name to its place page only when asked, next to the select button', async () => {
    const plain = await render(rows);
    expect(plain.querySelector('a.place-link')).toBeNull();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...provideFakeData(), provideRouter([])] });
    const el = await render(rows, { placeLinks: true });
    const link = el.querySelector('a.place-link')!;
    expect(link.getAttribute('href')).toBe('/places/XX2');
    expect(link.getAttribute('aria-label')).toBe('Place page');
  });
});
