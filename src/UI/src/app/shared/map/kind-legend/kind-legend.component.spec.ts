import { TestBed } from '@angular/core/testing';
import { CATEGORICAL } from '../../../core/theme/palette';
import { KindLegendComponent, LegendKind } from './kind-legend.component';

const KINDS: LegendKind[] = [
  { value: 'tram', label: 'Tram stop', color: CATEGORICAL[0], icon: 'tram' },
  { value: 'bus', label: 'Bus stop', color: CATEGORICAL[1], icon: null },
  { value: '', label: 'Not stated', color: CATEGORICAL[2], icon: null },
];

function render(hidden: string[] = [], inputs: Record<string, unknown> = {}) {
  const fixture = TestBed.createComponent(KindLegendComponent);
  const values = { kinds: KINDS, label: 'Stops legend', geometry: 'point', markers: true, hidden };
  for (const [name, value] of Object.entries({ ...values, ...inputs })) {
    fixture.componentRef.setInput(name, value);
  }
  const said: unknown[] = [];
  fixture.componentInstance.shownChange.subscribe((e) => said.push(e));
  fixture.componentInstance.onlyChosen.subscribe((e) => said.push(['only', e]));
  fixture.componentInstance.allChosen.subscribe(() => said.push('all'));
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const buttons = (selector: string) => [...el.querySelectorAll<HTMLButtonElement>(selector)];
  return { el, said, buttons };
}

describe('KindLegendComponent', () => {
  it('makes every kind a button that says whether it is drawn', () => {
    const { buttons, said, el } = render(['bus']);
    const kinds = buttons('button.kind');
    expect(kinds.map((b) => b.textContent?.trim())).toEqual(KINDS.map((k) => k.label));
    expect(kinds.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'true']);
    kinds[0].click();
    kinds[1].click();
    expect(said).toEqual([
      { value: 'tram', shown: false },
      { value: 'bus', shown: true },
    ]);
    expect(el.querySelector('[role="status"]')?.textContent).toBe('kinds shown: 2 of 3');
  });

  it('leaves one kind with "only", and all again when it is pressed once more', () => {
    const first = render();
    const [tram] = first.buttons('button.only');
    expect(tram.getAttribute('aria-label')).toBe('Show only: Tram stop');
    tram.click();
    expect(first.said).toEqual([['only', 'tram']]);
    TestBed.resetTestingModule();
    const alone = render(['bus', '']);
    const only = alone.buttons('button.only');
    expect(only.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    only[0].click();
    expect(alone.said).toEqual(['all']);
  });

  it('offers "Show all" only while something is off, and keeps the focus in the legend', () => {
    expect(render().buttons('button.all')).toEqual([]);
    TestBed.resetTestingModule();
    const { el, buttons, said } = render(['bus']);
    document.body.append(el);
    buttons('button.all')[0].click();
    expect(said).toEqual(['all']);
    expect(document.activeElement).toBe(buttons('button.kind')[0]);
    el.remove();
  });

  it('says how many of each kind, and that a kind without any in the year cannot be switched', () => {
    const { buttons, said } = render([], {
      kinds: [{ ...KINDS[0], count: 1204 }, { ...KINDS[1], count: 0 }, KINDS[2]],
    });
    const kinds = buttons('button.kind');
    const count = (b: HTMLElement) => b.querySelector('.count')?.textContent;
    expect(kinds.map(count)).toEqual(['1,204', 'none in this year', undefined]);
    expect(kinds.map((b) => b.getAttribute('aria-disabled'))).toEqual([null, 'true', null]);
    kinds[1].click();
    expect(said).toEqual([]);
    expect(buttons('button.only').length).toBe(2);
  });

  it('draws points as the map does, and lines as a stroke with the icon along them', () => {
    const points = render();
    expect(points.el.querySelectorAll('lx-map-marker').length).toBe(3);
    TestBed.resetTestingModule();
    const lines = render([], { geometry: 'line', markers: false });
    expect(lines.el.querySelectorAll('.swatch.line').length).toBe(3);
    expect(lines.el.querySelectorAll('button.kind lx-icon').length).toBe(1);
  });
});
