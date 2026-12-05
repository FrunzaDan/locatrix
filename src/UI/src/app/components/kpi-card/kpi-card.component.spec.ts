import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AppLink, placeLink } from '../../utils/app-links';
import { KpiCardComponent } from './kpi-card.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [KpiCardComponent],
  template: `<lx-kpi-card label="Population" [value]="value()" [link]="link()">
    <a href="/about#source-x" class="chip">Source</a>
  </lx-kpi-card>`,
})
class HostComponent {
  readonly value = signal('1,200');
  readonly link = signal<AppLink | null>(null);
}

describe('KpiCardComponent', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  async function render() {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('shows the label as text and the projected source at its foot', async () => {
    const { el } = await render();
    expect(el.querySelector('.label')?.textContent?.trim()).toBe('Population');
    expect(el.querySelector('.label a')).toBeNull();
    expect(el.querySelector('.extra a.chip')).not.toBeNull();
    expect(el.querySelector('lx-kpi-card')?.classList).not.toContain('linked');
  });

  it('links the label onward when given a link, and marks the tile', async () => {
    const { fixture, el } = await render();
    fixture.componentInstance.link.set(placeLink('XX1'));
    await fixture.whenStable();
    expect(el.querySelector('.label a')?.getAttribute('href')).toBe('/places/XX1');
    expect(el.querySelector('lx-kpi-card')?.classList).toContain('linked');
  });

  it('draws a new value element when the value changes (it fades in; never counted up)', async () => {
    const { fixture, el } = await render();
    const before = el.querySelector('.value');
    expect(before?.textContent?.trim()).toBe('1,200');
    fixture.componentInstance.value.set('1,450');
    await fixture.whenStable();
    const after = el.querySelector('.value');
    expect(after?.textContent?.trim()).toBe('1,450');
    expect(after).not.toBe(before);
    expect(after?.classList).toContain('lx-enter-up');
  });
});
