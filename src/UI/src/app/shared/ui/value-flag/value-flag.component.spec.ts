import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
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

  it('leads to its explanation when the flag knows its dataset, without choosing the row it is in', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', children: [] }])],
    });
    const fixture = TestBed.createComponent(ValueFlagComponent);
    fixture.componentRef.setInput('flag', {
      code: 'p',
      label: 'provisional',
      described: true,
      explained: { datasetId: 'xx-gdp', code: 'p' },
    } satisfies ValueFlag);
    await fixture.whenStable();
    let followed = 0;
    let row = 0;
    fixture.componentInstance.followed.subscribe(() => followed++);
    const el = fixture.nativeElement as HTMLElement;
    el.addEventListener('click', () => row++);
    const link = el.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/datasets/xx-gdp#flag-p');
    expect(link.textContent.trim()).toBe('Source flag: provisional');
    link.click();
    await fixture.whenStable();
    expect([followed, row]).toEqual([1, 0]);
  });

  it('stays plain words when no page explains it', async () => {
    const fixture = TestBed.createComponent(ValueFlagComponent);
    fixture.componentRef.setInput('flag', { code: 'x', label: 'flag “x”', described: false });
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('a')).toBeNull();
  });
});
