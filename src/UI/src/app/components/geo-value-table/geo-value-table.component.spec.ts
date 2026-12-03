import { TestBed } from '@angular/core/testing';
import { flaggedCatalog } from '../../testing/flagged-data';
import { valueFlag } from '../../utils/flags';
import { GeoValueRow, GeoValueTableComponent } from './geo-value-table.component';

describe('GeoValueTableComponent', () => {
  const dataset = flaggedCatalog().datasets[0];
  const rows: GeoValueRow[] = [
    { id: 'XX1', name: 'North', value: 100, rank: 2, flag: valueFlag(dataset, 'p') },
    { id: 'XX2', name: 'South', value: 200, rank: 1, flag: valueFlag(dataset, 'x') },
    { id: 'XX3', name: 'West', value: 50, rank: 3, flag: null },
  ];

  async function render(input: readonly GeoValueRow[]) {
    const fixture = TestBed.createComponent(GeoValueTableComponent);
    fixture.componentRef.setInput('rows', input);
    fixture.componentRef.setInput('unit', 'persons');
    fixture.componentRef.setInput('exportName', 'population');
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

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
    } finally {
      create.mockRestore();
      revoke.mockRestore();
      click.mockRestore();
    }
  });
});
