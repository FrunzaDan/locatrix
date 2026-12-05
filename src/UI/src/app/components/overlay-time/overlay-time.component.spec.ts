import { ComponentFixture, TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { OverlayTimeComponent } from './overlay-time.component';

describe('OverlayTimeComponent', () => {
  let fixture: ComponentFixture<OverlayTimeComponent>;

  beforeEach(() => {
    fixture = TestBed.createComponent(OverlayTimeComponent);
    fixture.componentRef.setInput('title', 'Fires');
    fixture.componentRef.setInput('years', ['2025', '2024', '2023']);
    fixture.componentRef.setInput('year', '2025');
    fixture.detectChanges();
  });

  it('labels the select and shows the year', async () => {
    await fixture.whenStable();
    fixture.detectChanges();
    const select = fixture.nativeElement.querySelector('mat-select') as HTMLElement;
    const label = fixture.nativeElement.querySelector('mat-label') as HTMLElement;
    expect(label.textContent).toContain('Year shown');
    expect(select.textContent).toContain('2025');
  });

  it('steps to the year before with the player and says so', () => {
    const years: string[] = [];
    fixture.componentInstance.yearChange.subscribe((y) => years.push(y));
    (fixture.nativeElement.querySelector('button.back') as HTMLButtonElement).click();
    expect(years).toEqual(['2024']);
  });

  it('plays the years without loading anything and fixes no colours', async () => {
    const prepare = (
      fixture.componentInstance as unknown as {
        prepare: (r: readonly string[]) => import('rxjs').Observable<unknown>;
      }
    ).prepare;
    const event = (await firstValueFrom(prepare(['2023', '2024']))) as {
      kind: string;
      frames: string[];
      scale: { from: string; to: string } | null;
    };
    expect(event.kind).toBe('ready');
    expect(event.frames).toEqual(['2023', '2024']);
    expect(event.scale?.from).toBe('2023');
    expect(await firstValueFrom(prepare(['2025']))).toEqual(
      expect.objectContaining({ scale: null }),
    );
    expect(fixture.nativeElement.textContent).not.toContain('Colours fixed');
  });
});
