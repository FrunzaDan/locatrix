import { TestBed } from '@angular/core/testing';
import { SwatchLegendComponent } from './swatch-legend.component';

describe('SwatchLegendComponent (hover wave, idea 2)', () => {
  function render() {
    const fixture = TestBed.createComponent(SwatchLegendComponent);
    fixture.componentRef.setInput('label', 'Map colours');
    fixture.componentRef.setInput('entries', [
      { color: '#00f', label: 'Picked out', count: 1 },
      { color: '#ccc', label: 'Not picked out', count: 12 },
      { color: '#eee', label: 'No value', count: null },
      { color: '#ddd', label: 'Empty', count: 0 },
    ]);
    const hovered: (number | null)[] = [];
    fixture.componentInstance.hovered.subscribe((at) => hovered.push(at));
    fixture.detectChanges();
    const items = [...(fixture.nativeElement as HTMLElement).querySelectorAll('li')];
    const count = () =>
      (fixture.nativeElement as HTMLElement)
        .querySelector('[data-legend-count]')
        ?.textContent?.trim();
    return { fixture, items, hovered, count };
  }

  it('says how many places an entry holds while it is pointed at, and emits its index', () => {
    const { fixture, items, hovered, count } = render();
    expect(count()).toBeUndefined();
    items[1].dispatchEvent(new MouseEvent('mouseenter'));
    fixture.detectChanges();
    expect(count()).toBe('12 places here');
    expect(items[1].classList).toContain('hot');
    items[0].dispatchEvent(new FocusEvent('focus'));
    fixture.detectChanges();
    expect(count()).toBe('1 place here');
    items[3].dispatchEvent(new MouseEvent('mouseenter'));
    fixture.detectChanges();
    expect(count()).toBe('No place here');
    // Not known (no value on tiled boundaries): no count at all.
    items[2].dispatchEvent(new MouseEvent('mouseenter'));
    fixture.detectChanges();
    expect(count()).toBeUndefined();
    items[2].dispatchEvent(new MouseEvent('mouseleave'));
    expect(hovered).toEqual([1, 0, 3, 2, null]);
  });

  it('makes every entry reachable from the keyboard', () => {
    const { items } = render();
    expect(items.every((li) => li.tabIndex === 0)).toBe(true);
  });
});
