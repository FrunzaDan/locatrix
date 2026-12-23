import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CATEGORICAL } from '../../../core/theme/palette';
import { MapMarkerComponent } from './map-marker.component';

describe('MapMarkerComponent', () => {
  function render(inputs: Readonly<Record<string, unknown>>): ComponentFixture<MapMarkerComponent> {
    const fixture = TestBed.createComponent(MapMarkerComponent);
    fixture.componentRef.setInput('color', CATEGORICAL[0]);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    return fixture;
  }
  const host = (f: ComponentFixture<MapMarkerComponent>) => f.nativeElement as HTMLElement;

  it('is a filled disc with the icon, hidden from screen readers', () => {
    const el = host(render({ icon: 'train' }));
    expect(el.querySelector('lx-icon')).not.toBeNull();
    expect(el.style.width).toBe('22px');
    expect(el.style.background).not.toBe('');
    expect(el.getAttribute('aria-hidden')).toBe('true');
  });

  it('is a dot in the same room without an icon', () => {
    const el = host(render({}));
    expect(el.querySelector('lx-icon')).toBeNull();
    // 11 px wide with 5.5 px on each side: 22 px, as a disc.
    expect(el.style.width).toBe('11px');
  });

  it("is a ring in the layer's colour when outlined", () => {
    const el = host(render({ icon: 'earthquake', outlined: true }));
    expect(el.classList).toContain('outlined');
    expect(el.style.background).toBe('');
    expect(el.style.color).not.toBe('');
  });
});
