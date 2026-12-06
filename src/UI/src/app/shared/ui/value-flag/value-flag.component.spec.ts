import { TestBed } from '@angular/core/testing';
import { ValueFlag } from '../../analytics/flags';
import { flagIcon, ValueFlagComponent } from './value-flag.component';

describe('flagIcon', () => {
  it('says what the catalog marks the code as, never what the code is', () => {
    expect(flagIcon({})).toBe('info');
    expect(flagIcon({ seriesBreak: true })).toBe('timeline');
    expect(flagIcon({ coverageGap: true })).toBe('grid_off');
    expect(flagIcon({ seriesBreak: true, coverageGap: true })).toBe('grid_off');
  });
});

describe('ValueFlagComponent', () => {
  it('shows the flag in words with its kind icon, the code in the hover text', async () => {
    const flag: ValueFlag = {
      code: 'b',
      label: 'break in series',
      described: true,
      seriesBreak: true,
    };
    const fixture = TestBed.createComponent(ValueFlagComponent);
    fixture.componentRef.setInput('flag', flag);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('break in series');
    expect(el.getAttribute('title')).toContain('“b”');
    expect(el.querySelector('lx-icon')?.getAttribute('aria-hidden')).toBe('true');
  });
});
