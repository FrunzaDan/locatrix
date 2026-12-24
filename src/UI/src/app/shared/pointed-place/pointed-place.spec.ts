import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PointedPlace } from './pointed-place.service';
import { PointsAtDirective } from './points-at.directive';

@Component({
  imports: [PointsAtDirective],
  providers: [PointedPlace],
  template: `
    @if (shown()) {
      <p [lxPointsAt]="'a'"><a href="#x">A</a></p>
    }
    <p [lxPointsAt]="'b'">B</p>
    <p [lxPointsAt]="'a'">A again</p>
  `,
})
class ListsComponent {
  readonly shown = signal(true);
}

describe('PointedPlace (ADR-0123)', () => {
  it('holds the last place pointed at; a view that leaves ends only its own pointing', () => {
    const pointed = new PointedPlace();
    const [map, row] = [{}, {}];
    pointed.point(map, 'a');
    pointed.point(row, 'b');
    pointed.point(map, null);
    expect(pointed.id()).toBe('b');
    expect(pointed.elsewhere(map)).toBe('b');
    expect(pointed.elsewhere(row)).toBeNull();
    pointed.point(row, null);
    expect(pointed.id()).toBeNull();
  });

  it('lights every row of the place, by pointer and by focus, and none after the row is gone', async () => {
    const fixture = TestBed.createComponent(ListsComponent);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const lit = () =>
      [...el.querySelectorAll('.lx-pointed')].map((p) => p.textContent?.trim() ?? '');
    const [first, second] = [...el.querySelectorAll('p')];
    first.dispatchEvent(new MouseEvent('mouseenter'));
    await fixture.whenStable();
    expect(lit()).toEqual(['A', 'A again']);
    first.dispatchEvent(new MouseEvent('mouseleave'));
    second.dispatchEvent(new FocusEvent('focusin'));
    await fixture.whenStable();
    expect(lit()).toEqual(['B']);
    first.dispatchEvent(new MouseEvent('mouseenter'));
    fixture.componentInstance.shown.set(false);
    await fixture.whenStable();
    expect(lit()).toEqual([]);
  });

  it('does nothing on a page without one', async () => {
    @Component({ imports: [PointsAtDirective], template: `<p [lxPointsAt]="'a'">A</p>` })
    class AloneComponent {}
    const fixture = TestBed.createComponent(AloneComponent);
    await fixture.whenStable();
    const row = (fixture.nativeElement as HTMLElement).querySelector('p')!;
    row.dispatchEvent(new MouseEvent('mouseenter'));
    await fixture.whenStable();
    expect(row.className).toBe('');
  });
});
