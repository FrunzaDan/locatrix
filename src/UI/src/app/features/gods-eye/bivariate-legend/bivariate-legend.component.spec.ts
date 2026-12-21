import { TestBed } from '@angular/core/testing';
import { BIVARIATE_ABOVE } from '../../../core/theme/palette';
import { BivariateCell, BivariateLegendComponent } from './bivariate-legend.component';

describe('BivariateLegendComponent', () => {
  it('says the cell under the pointer (thirds of x and y), and null when the pointer leaves the grid', async () => {
    const fixture = TestBed.createComponent(BivariateLegendComponent);
    fixture.componentRef.setInput('xLabel', 'Income');
    fixture.componentRef.setInput('yLabel', 'Population');
    fixture.componentRef.setInput('colors', BIVARIATE_ABOVE);
    fixture.componentRef.setInput('colorText', 'Yellow to green');
    fixture.componentRef.setInput('xRanges', [
      [0, 1],
      [1, 2],
      [2, 3],
    ]);
    fixture.componentRef.setInput('yRanges', [
      [0, 1],
      [1, 2],
      [2, 3],
    ]);
    const said: (BivariateCell | null)[] = [];
    fixture.componentInstance.classHover.subscribe((c) => said.push(c));
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Yellow to green');
    const cells = [...el.querySelectorAll<HTMLElement>('.cell')];
    // Top row first: high values of y; the first cell is low x, high y.
    cells[0].dispatchEvent(new MouseEvent('mouseenter'));
    cells[0].dispatchEvent(new MouseEvent('mouseenter'));
    cells[8].dispatchEvent(new MouseEvent('mouseenter'));
    await fixture.whenStable();
    expect(said).toEqual([
      { x: 0, y: 2 },
      { x: 2, y: 0 },
    ]);
    expect(cells[8].classList).toContain('hot');
    el.querySelector('.grid')!.dispatchEvent(new MouseEvent('mouseleave'));
    expect(said.at(-1)).toBeNull();
  });
});
