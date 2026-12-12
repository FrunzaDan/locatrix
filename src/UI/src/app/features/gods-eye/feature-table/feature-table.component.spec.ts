import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FeatureTableComponent, FeatureTableRow } from './feature-table.component';

describe('FeatureTableComponent', () => {
  const rows: FeatureTableRow[] = [
    { id: 's1', name: 'Hilltop', cells: ['Synoptic', '9.8 °C (within the test limit)'] },
    { id: 's2', name: 'Valley', cells: ['Not available', 'Not available'] },
  ];

  async function render(extra: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(FeatureTableComponent);
    fixture.componentRef.setInput('columns', ['Station type', 'Mean temperature']);
    fixture.componentRef.setInput('rows', rows);
    fixture.componentRef.setInput('entityLabel', 'points');
    for (const [name, value] of Object.entries(extra)) {
      fixture.componentRef.setInput(name, value);
    }
    const selected: string[] = [];
    fixture.componentInstance.rowSelected.subscribe((id) => selected.push(id));
    await fixture.whenStable();
    return { el: fixture.nativeElement as HTMLElement, selected, fixture };
  }

  it('lists each feature with the values its tooltip shows, under the property names', async () => {
    const { el } = await render();
    const headers = [...el.querySelectorAll('th')].map((th) => th.textContent!.trim());
    expect(headers).toEqual(['Name', 'Station type', 'Mean temperature']);
    const hilltop = [...el.querySelectorAll('tr')].find((tr) =>
      tr.textContent?.includes('Hilltop'),
    )!;
    expect(hilltop.textContent).toContain('9.8 °C (within the test limit)');
    expect(el.querySelector('.toolbar')?.textContent).toContain('2 points');
  });

  it("shows the page's own count while no filter is typed, and the filter's count after", async () => {
    @Component({
      imports: [FeatureTableComponent],
      template: `<lx-feature-table [columns]="[]" [rows]="rows" entityLabel="points"
        ><span lxFeatureCount>one point</span></lx-feature-table
      >`,
    })
    class Host {
      readonly rows = rows.slice(0, 1);
    }
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const toolbar = () => el.querySelector('.toolbar .lx-muted')!;
    expect(toolbar().textContent?.trim()).toBe('one point');
    expect(toolbar().textContent).not.toContain('1 points');

    const input = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = 'hill';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(el.querySelector<HTMLElement>('[lxFeatureCount]')!.parentElement!.hidden).toBe(true);
    expect(toolbar().textContent).toContain('1 of 1 points');
  });

  it('opens a feature from the keyboard with a button on its name', async () => {
    const { el, selected } = await render({ selectedId: 's2' });
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('button.select')];
    expect(buttons[1].textContent).toContain('(selected)');
    buttons[0].click();
    expect(selected).toEqual(['s1']);
  });

  it('filters by name, ignoring diacritics, and lists areas without buttons when they cannot be opened', async () => {
    const { el, fixture } = await render({ selectable: false });
    expect(el.querySelector('button.select')).toBeNull();
    const input = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = 'vállé';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(el.querySelector('.toolbar')?.textContent?.replace(/\s+/g, ' ')).toContain(
      '1 of 2 points',
    );
    expect(el.querySelector('tbody')?.textContent).not.toContain('Hilltop');
  });

  describe('pages', () => {
    const many: FeatureTableRow[] = Array.from({ length: 25 }, (_, i) => ({
      id: `s${i}`,
      name: `Station ${i}`,
      cells: ['Synoptic', 'Not available'],
    }));
    const live = (el: HTMLElement) =>
      el.querySelector(':scope > [role="status"][aria-live="polite"]')!.textContent!.trim();
    const button = (el: HTMLElement, which: string) =>
      el.querySelector<HTMLButtonElement>(`.mat-mdc-paginator-navigation-${which}`)!;

    it('names the paginator, its buttons and its range after the overlay', async () => {
      const { el } = await render({ rows: many, caption: 'Weather stations' });
      const paginator = el.querySelector('mat-paginator')!;
      expect(paginator.getAttribute('aria-label')).toBe('Weather stations, pages');
      expect(button(el, 'next').getAttribute('aria-label')).toBe('Weather stations: next page');
      expect(button(el, 'first').getAttribute('aria-label')).toBe('Weather stations: first page');
      const range = paginator.querySelector('.mat-mdc-paginator-range-label')!;
      expect(range.textContent!.trim()).toBe('Points 1–10 of 25');
      expect(range.getAttribute('aria-live')).toBe('off');
    });

    it('falls back to the rows for the name', async () => {
      const { el } = await render({ rows: many });
      expect(el.querySelector('mat-paginator')!.getAttribute('aria-label')).toBe('Points, pages');
    });

    it('says a page change in a polite live region, but nothing on first render', async () => {
      const { el, fixture } = await render({ rows: many, caption: 'Weather stations' });
      expect(live(el)).toBe('');
      button(el, 'last').click();
      await fixture.whenStable();
      expect(live(el)).toBe('Page 3 of 3: points 21–25');
      expect(el.querySelector('.mat-mdc-paginator-range-label')!.textContent!.trim()).toBe(
        'Points 21–25 of 25',
      );
    });

    it('keeps the page while the rows are recomputed, and moves back only past the new end', async () => {
      const { el, fixture } = await render({ rows: many });
      const range = () => el.querySelector('.mat-mdc-paginator-range-label')!.textContent!.trim();
      button(el, 'next').click();
      await fixture.whenStable();
      expect(range()).toBe('Points 11–20 of 25');
      const said = live(el);

      // A clock frame: the same stations with new values, as a new array.
      fixture.componentRef.setInput(
        'rows',
        many.map((r) => ({ ...r, cells: ['Synoptic', '1.0 °C'] })),
      );
      await fixture.whenStable();
      expect(range()).toBe('Points 11–20 of 25');
      expect(live(el)).toBe(said);

      // Fewer rows than the page needs: the last page that exists.
      button(el, 'next').click();
      await fixture.whenStable();
      expect(range()).toBe('Points 21–25 of 25');
      fixture.componentRef.setInput('rows', many.slice(0, 15));
      await fixture.whenStable();
      expect(range()).toBe('Points 11–15 of 15');

      // A new filter starts again at page 1.
      fixture.componentRef.setInput('rows', many);
      await fixture.whenStable();
      button(el, 'next').click();
      await fixture.whenStable();
      const input = el.querySelector<HTMLInputElement>('input[type="search"]')!;
      input.value = 'station';
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      expect(range()).toBe('Points 1–10 of 25');
    });
  });
});
