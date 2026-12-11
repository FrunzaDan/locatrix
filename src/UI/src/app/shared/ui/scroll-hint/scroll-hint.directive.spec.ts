import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ScrollHintDirective } from './scroll-hint.directive';

@Component({
  imports: [ScrollHintDirective],
  template: `<div lxScrollHint><table></table></div>`,
})
class HostComponent {}

/** Gives the box a layout (the test DOM has none): its width, its content's width and where it is scrolled. */
function layout(
  box: HTMLElement,
  clientWidth: number,
  scrollWidth: number,
  scrollLeft: number,
): void {
  Object.defineProperty(box, 'clientWidth', { configurable: true, value: clientWidth });
  Object.defineProperty(box, 'scrollWidth', { configurable: true, value: scrollWidth });
  Object.defineProperty(box, 'scrollLeft', {
    configurable: true,
    writable: true,
    value: scrollLeft,
  });
}

async function render() {
  const fixture = TestBed.createComponent(HostComponent);
  await fixture.whenStable();
  const box = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[lxScrollHint]')!;
  const scrollTo = async (clientWidth: number, scrollWidth: number, scrollLeft: number) => {
    layout(box, clientWidth, scrollWidth, scrollLeft);
    box.dispatchEvent(new Event('scroll'));
    await fixture.whenStable();
  };
  return { box, scrollTo };
}

describe('ScrollHintDirective', () => {
  it('marks nothing while the content fits', async () => {
    const { box, scrollTo } = await render();
    await scrollTo(400, 400, 0);
    expect(box.classList).toContain('lx-scroll-hint');
    expect(box.classList).not.toContain('lx-scroll-more-start');
    expect(box.classList).not.toContain('lx-scroll-more-end');
  });

  it('marks the end at the start, both edges in the middle and the start at the end', async () => {
    const { box, scrollTo } = await render();
    await scrollTo(300, 600, 0);
    expect(box.classList).not.toContain('lx-scroll-more-start');
    expect(box.classList).toContain('lx-scroll-more-end');
    await scrollTo(300, 600, 150);
    expect(box.classList).toContain('lx-scroll-more-start');
    expect(box.classList).toContain('lx-scroll-more-end');
    await scrollTo(300, 600, 299.5);
    expect(box.classList).toContain('lx-scroll-more-start');
    expect(box.classList).not.toContain('lx-scroll-more-end');
  });
});
