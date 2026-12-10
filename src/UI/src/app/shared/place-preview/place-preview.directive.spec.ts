import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PLACE_PREVIEW_ID } from './place-preview-card.component';
import { PREVIEW_DELAY_MS } from './place-preview';
import { PlacePreviewDirective } from './place-preview.directive';
import { PlacePreviewService } from './place-preview.service';

@Component({
  imports: [PlacePreviewDirective],
  template: `<a href="#x" [lxPlacePreview]="id()">One</a>`,
})
class Host {
  readonly id = signal('XX1');
}

class FakeService {
  readonly anchor = signal<HTMLElement | null>(null);
  hover = true;
  readonly open = vi.fn((a: HTMLElement) => this.anchor.set(a));
  readonly close = vi.fn(() => this.anchor.set(null));
  canHover() {
    return this.hover;
  }
}

describe('PlacePreviewDirective', () => {
  let fixture: ComponentFixture<Host>;
  let service: FakeService;
  let link: HTMLAnchorElement;

  beforeEach(() => {
    vi.useFakeTimers();
    service = new FakeService();
    TestBed.configureTestingModule({
      providers: [{ provide: PlacePreviewService, useValue: service }],
    });
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    link = fixture.nativeElement.querySelector('a');
  });
  afterEach(() => vi.useRealTimers());

  it('opens after the delay on hover and names the card in aria-describedby', () => {
    link.dispatchEvent(new MouseEvent('mouseenter'));
    vi.advanceTimersByTime(PREVIEW_DELAY_MS - 1);
    expect(service.open).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(service.open).toHaveBeenCalledWith(link, 'XX1');
    fixture.detectChanges();
    expect(link.getAttribute('aria-describedby')).toBe(PLACE_PREVIEW_ID);
  });

  it('opens nothing on a fast pass', () => {
    link.dispatchEvent(new MouseEvent('mouseenter'));
    vi.advanceTimersByTime(100);
    link.dispatchEvent(new MouseEvent('mouseleave'));
    vi.advanceTimersByTime(1000);
    expect(service.open).not.toHaveBeenCalled();
  });

  it('opens nothing without a hovering pointer', () => {
    service.hover = false;
    link.dispatchEvent(new MouseEvent('mouseenter'));
    vi.advanceTimersByTime(1000);
    expect(service.open).not.toHaveBeenCalled();
  });

  it('closes on leave, blur, click and Escape', () => {
    for (const make of [
      () => new MouseEvent('mouseleave'),
      () => new FocusEvent('blur'),
      () => new MouseEvent('click', { cancelable: true }),
      () => new KeyboardEvent('keydown', { key: 'Escape' }),
    ]) {
      link.dispatchEvent(new MouseEvent('mouseenter'));
      vi.advanceTimersByTime(PREVIEW_DELAY_MS);
      expect(service.anchor()).toBe(link);
      link.dispatchEvent(make());
      expect(service.anchor()).toBeNull();
    }
  });

  it('opens on keyboard focus only (focus-visible), not after a click', () => {
    const matches = vi.spyOn(link, 'matches').mockReturnValue(false);
    link.dispatchEvent(new FocusEvent('focus'));
    vi.advanceTimersByTime(1000);
    expect(service.open).not.toHaveBeenCalled();
    matches.mockReturnValue(true);
    link.dispatchEvent(new FocusEvent('focus'));
    vi.advanceTimersByTime(PREVIEW_DELAY_MS);
    expect(service.open).toHaveBeenCalledTimes(1);
  });

  it('closes when the link is removed', () => {
    link.dispatchEvent(new MouseEvent('mouseenter'));
    vi.advanceTimersByTime(PREVIEW_DELAY_MS);
    fixture.destroy();
    expect(service.anchor()).toBeNull();
  });
});
