import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MapPointing, PointsAtDirective } from './map-pointing';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PointsAtDirective],
  template: `@for (id of ids(); track id) {
    <li [lxPointsAt]="{ layerId: 'xx', featureId: id }">
      <button type="button">{{ id }}</button>
    </li>
  }`,
})
class ListComponent {
  readonly ids = signal(['a', 'b']);
}

function render(providers: (typeof MapPointing)[] = [MapPointing]) {
  TestBed.configureTestingModule({ providers });
  const fixture = TestBed.createComponent(ListComponent);
  fixture.detectChanges();
  const rows = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('li')];
  const pointer = (type: string, pointerType: string) =>
    Object.assign(new Event(type), { pointerType });
  return { fixture, rows, pointer };
}

describe('PointsAtDirective', () => {
  it('points at its feature under the mouse, not under a finger', () => {
    const { rows, pointer } = render();
    const pointing = TestBed.inject(MapPointing);
    rows()[0].dispatchEvent(pointer('pointerenter', 'touch'));
    expect(pointing.inList()).toBeNull();
    rows()[0].dispatchEvent(pointer('pointerenter', 'mouse'));
    expect(pointing.inList()).toEqual({ layerId: 'xx', featureId: 'a' });
    rows()[0].dispatchEvent(pointer('pointerleave', 'mouse'));
    expect(pointing.inList()).toBeNull();
  });

  it('points at it with keyboard focus, not with the focus a tap leaves', () => {
    const { rows } = render();
    const pointing = TestBed.inject(MapPointing);
    const button = rows()[1].querySelector('button')!;
    const visible = vi.spyOn(button, 'matches').mockReturnValue(false);
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(pointing.inList()).toBeNull();
    visible.mockReturnValue(true);
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(pointing.inList()).toEqual({ layerId: 'xx', featureId: 'b' });
    button.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(pointing.inList()).toBeNull();
  });

  it('marks the row of the feature the map points at', () => {
    const { fixture, rows } = render();
    TestBed.inject(MapPointing).onMap.set({ layerId: 'xx', featureId: 'b' });
    fixture.detectChanges();
    expect(rows().map((r) => r.classList.contains('lx-pointed'))).toEqual([false, true]);
  });

  it('lets go when its row is removed under the mouse', () => {
    const { fixture, rows, pointer } = render();
    rows()[0].dispatchEvent(pointer('pointerenter', 'mouse'));
    fixture.componentInstance.ids.set(['b']);
    fixture.detectChanges();
    expect(TestBed.inject(MapPointing).inList()).toBeNull();
  });

  it('does nothing on a page without a map', () => {
    const { fixture, rows, pointer } = render([]);
    rows()[0].dispatchEvent(pointer('pointerenter', 'mouse'));
    fixture.detectChanges();
    expect(rows()[0].classList.contains('lx-pointed')).toBe(false);
  });
});
