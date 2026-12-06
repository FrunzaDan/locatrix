import { TestBed } from '@angular/core/testing';
import { CorrelationStatComponent } from './correlation-stat.component';

async function render(inputs: Record<string, unknown>): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(CorrelationStatComponent);
  fixture.componentRef.setInput('icon', 'scatter_plot');
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('CorrelationStatComponent', () => {
  it('shows a coefficient with its place between −1 and +1, spanning its row', async () => {
    const el = await render({ value: '0.50', coefficient: 0.5 });
    expect(el.classList).toContain('stat');
    expect(el.classList).toContain('wide');
    expect(el.querySelector('.value')?.textContent?.trim()).toBe('0.50');
    expect(el.querySelector('.label lx-icon')?.getAttribute('aria-hidden')).toBe('true');
    const scale = el.querySelector('.coefficient-scale')!;
    expect(scale.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelector<HTMLElement>('.scale-dot')!.style.getPropertyValue('--at')).toBe('75');
  });

  it('puts r = −1 at the left end', async () => {
    const el = await render({ value: '-1.00', coefficient: -1 });
    expect(el.querySelector<HTMLElement>('.scale-dot')!.style.getPropertyValue('--at')).toBe('0');
  });

  it('has no scale for a count or an undefined coefficient', async () => {
    const count = await render({ value: '42' });
    expect(count.classList).not.toContain('wide');
    expect(count.querySelector('.coefficient-scale')).toBeNull();
    const undefinedR = await render({ value: '—', coefficient: null });
    expect(undefinedR.querySelector('.coefficient-scale')).toBeNull();
  });
});
