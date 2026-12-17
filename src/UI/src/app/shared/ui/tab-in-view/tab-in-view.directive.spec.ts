import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatTabGroup, MatTabsModule } from '@angular/material/tabs';
import { By } from '@angular/platform-browser';
import { TabInViewDirective } from './tab-in-view.directive';

@Component({
  imports: [MatTabsModule, TabInViewDirective],
  template: `<mat-tab-group lxTabInView [selectedIndex]="2" animationDuration="0ms">
    <mat-tab label="One">1</mat-tab>
    <mat-tab label="Two">2</mat-tab>
    <mat-tab label="Three">3</mat-tab>
  </mat-tab-group>`,
})
class HostComponent {}

describe('TabInViewDirective', () => {
  let resized: (() => void) | undefined;
  let observed: Element[];

  beforeEach(() => {
    observed = [];
    resized = undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe = (el: Element) => observed.push(el);
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('scrolls to the selected label again when the row of labels changes size', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const group = fixture.debugElement.query(By.directive(MatTabGroup))
      .componentInstance as MatTabGroup;
    const scroll = vi.spyOn(group._tabHeader, '_scrollToLabel');
    expect(observed.some((el) => el.classList.contains('mat-mdc-tab-label-container'))).toBe(true);
    resized!();
    expect(scroll).toHaveBeenCalledWith(2);
  });
});
