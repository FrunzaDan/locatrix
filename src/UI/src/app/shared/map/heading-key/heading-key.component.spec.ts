import { TestBed } from '@angular/core/testing';
import { HeadingKeyComponent } from './heading-key.component';

describe('HeadingKeyComponent', () => {
  it('says what the arrow of a moving vehicle points at, and along the track when it is drawn', () => {
    const fixture = TestBed.createComponent(HeadingKeyComponent);
    const text = () => (fixture.nativeElement as HTMLElement).textContent?.trim();
    fixture.detectChanges();
    expect(text()).toBe('Arrow: the way to the next stop');
    expect((fixture.nativeElement as HTMLElement).querySelector('lx-icon')).not.toBeNull();
    fixture.componentRef.setInput('alongTrack', true);
    fixture.detectChanges();
    expect(text()).toBe('Arrow: the way to the next stop, along its route');
  });
});
