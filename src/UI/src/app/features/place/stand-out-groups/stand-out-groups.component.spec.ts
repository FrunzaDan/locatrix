import { ComponentRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RankPlotRow } from '../overview/rank-plot.component';
import { RowView } from '../place-dataset.component';
import { SectionView, StandOutView } from '../place-page.views';
import { StandOutGroup, standOutGroups } from '../place-tab-views';
import { StandOutGroupsComponent } from './stand-out-groups.component';

function view(dataset: string, indicator: string, meter: number, unit = 'people'): StandOutView {
  return {
    view: {
      row: { dataset: { id: dataset }, indicator: { id: indicator, name: indicator, unit } },
      meter,
      value: '1',
      period: '2024',
      explore: null,
      flag: null,
      comparison: null,
      percentile: null,
      rank: null,
      indicatorLink: { commands: ['/datasets', dataset], fragment: indicator },
    } as unknown as RowView,
    text: '',
    icon: null,
    tone: '',
  };
}

function section(id: string, datasets: string[], children: string[][] = []): SectionView {
  const of = (ids: string[]) => ids.map((d) => ({ dataset: { id: d, title: d } }));
  return {
    id,
    name: id.toUpperCase(),
    datasets: of(datasets),
    children: children.map((c, i) => ({ id: `${id}-${i}`, name: '', datasets: of(c) })),
  } as unknown as SectionView;
}

const names = (groups: readonly StandOutGroup[]) =>
  groups.map((g) => [g.id, g.rows.map((r) => r.title)]);

describe('standOutGroups', () => {
  it('groups by the page’s categories in their order, a sub-category’s values under its parent', () => {
    const { top, bottom } = standOutGroups(
      [view('b', 'b1', 1), view('a', 'a1', 0.95), view('c', 'c1', 0.98), view('a', 'a2', 0.02)],
      [section('one', ['a'], [['c']]), section('two', ['b']), section('empty', ['z'])],
    );
    expect(names(top)).toEqual([
      ['one', ['c1', 'a1']],
      ['two', ['b1']],
    ]);
    expect(names(bottom)).toEqual([['one', ['a2']]]);
  });

  it('puts, among equally extreme values, rates before totals and one of each dataset first', () => {
    const { top } = standOutGroups(
      [
        view('a', 'a1', 1),
        view('a', 'a2', 1),
        view('b', 'b1', 1),
        view('b', 'rate', 1, 'per 1,000 inhabitants'),
        view('c', 'less', 0.97, '%'),
      ],
      [section('one', ['a', 'b', 'c'])],
    );
    expect(names(top)).toEqual([['one', ['rate', 'a1', 'b1', 'a2', 'less']]]);
  });
});

describe('StandOutGroupsComponent', () => {
  const rows = (n: number): RankPlotRow[] =>
    Array.from({ length: n }, (_, i) => ({
      key: `d/${i}`,
      title: `Value ${i}`,
      icon: null,
      tab: null,
      subtitle: null,
      view: view('d', `${i}`, 1).view,
    }));
  const groups: StandOutGroup[] = [
    { id: 'economy', name: 'Economy', rows: rows(8) },
    { id: 'health', name: 'Health', rows: rows(5) },
  ];

  function render(placeId = 'XX1') {
    const fixture = TestBed.createComponent(StandOutGroupsComponent);
    const ref: ComponentRef<StandOutGroupsComponent> = fixture.componentRef;
    ref.setInput('placeId', placeId);
    ref.setInput('side', 'top');
    ref.setInput('groups', groups);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, group: (id: string) => el.querySelector(`[data-category="${id}"]`)! };
  }
  const count = (g: Element) => g.querySelector('.count')!.textContent.trim();

  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  it('names each category once with its tab, and counts what it holds back', () => {
    const { group } = render();
    const economy = group('economy');
    expect(economy.querySelector('h4 a')!.getAttribute('href')).toContain('tab=economy');
    expect(economy.querySelectorAll('.row')).toHaveLength(3);
    expect(count(economy)).toBe('3 of 8');
    // Five are listed whole.
    expect(group('health').querySelectorAll('.row')).toHaveLength(5);
    expect(count(group('health'))).toBe('5');
    expect(group('health').querySelector('button')).toBeNull();
  });

  it('lists them all on request, goes on at the first one added, and stays open on return', async () => {
    const first = render();
    const button = first.group('economy').querySelector<HTMLButtonElement>('button.all')!;
    expect(button.getAttribute('aria-label')).toBe('Show all 8: Economy');
    button.focus();
    button.click();
    await first.fixture.whenStable();
    const economy = first.group('economy');
    expect(economy.querySelectorAll('.row')).toHaveLength(8);
    expect(count(economy)).toBe('8');
    expect(document.activeElement?.textContent?.trim()).toBe('Value 3');
    first.fixture.destroy();
    expect(render().group('economy').querySelectorAll('.row')).toHaveLength(8);
    // Another place starts folded.
    expect(render('XX2').group('economy').querySelectorAll('.row')).toHaveLength(3);
  });
});
