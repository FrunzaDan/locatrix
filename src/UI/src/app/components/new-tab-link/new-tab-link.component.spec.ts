import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NewTabLinkComponent } from './new-tab-link.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NewTabLinkComponent],
  template: `<a lxNewTab class="licence" [href]="url()">{{ text() }}</a>`,
})
class HostComponent {
  readonly url = signal('https://example.org/licence');
  readonly text = signal('CC BY 4.0');
}

describe('NewTabLinkComponent', () => {
  async function render() {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    return { fixture, link: (fixture.nativeElement as HTMLElement).querySelector('a')! };
  }

  it('opens a new tab safely and keeps the page’s own attributes', async () => {
    const { link } = await render();
    expect(link.getAttribute('href')).toBe('https://example.org/licence');
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener');
    expect(link.classList).toContain('licence');
  });

  it('shows a decorative icon and tells screen readers it opens a new tab', async () => {
    const { link } = await render();
    const icon = link.querySelector('lx-icon')!;
    expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(icon.querySelector('path')?.getAttribute('d')).toBeTruthy();
    expect(link.querySelector('.lx-visually-hidden')?.textContent?.trim()).toBe(
      '(opens in a new tab)',
    );
    expect(link.textContent?.replace(/\s+/g, ' ').trim()).toBe('CC BY 4.0 (opens in a new tab)');
  });

  it('keeps the note after the text when the text changes', async () => {
    const { fixture, link } = await render();
    fixture.componentInstance.text.set('ODbL 1.0');
    await fixture.whenStable();
    expect(link.textContent?.replace(/\s+/g, ' ').trim()).toBe('ODbL 1.0 (opens in a new tab)');
  });
});
