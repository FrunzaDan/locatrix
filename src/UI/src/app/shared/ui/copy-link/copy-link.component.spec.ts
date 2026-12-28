import { Clipboard } from '@angular/cdk/clipboard';
import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ICONS } from '../../../core/config/icons.constants';
import { COPIED_MS, CopyLinkComponent, LINK_COPIED, LINK_NOT_COPIED } from './copy-link.component';

describe('CopyLinkComponent', () => {
  /** A clipboard that records what it was given, and can refuse. */
  class FakeClipboard {
    copied: string[] = [];
    refuse = false;
    copy(text: string): boolean {
      if (this.refuse) {
        return false;
      }
      this.copied.push(text);
      return true;
    }
  }

  async function render(refuse = false, compact = false) {
    const clipboard = new FakeClipboard();
    clipboard.refuse = refuse;
    const snacks: string[] = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: Clipboard, useValue: clipboard },
        { provide: MatSnackBar, useValue: { open: (message: string) => snacks.push(message) } },
      ],
    });
    const fixture = TestBed.createComponent(CopyLinkComponent);
    fixture.componentRef.setInput('compact', compact);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      clipboard,
      snacks,
      root,
      button: () => root.querySelector<HTMLButtonElement>('button')!,
      said: () => root.querySelector('[role="status"]')!.textContent!.trim(),
      click: async () => {
        root.querySelector<HTMLButtonElement>('button')!.click();
        await fixture.whenStable();
      },
    };
  }

  it('has an accessible name that holds its visible label', async () => {
    const { button } = await render();
    expect(button().getAttribute('aria-label')).toBe('Copy link to this view');
    expect(button().textContent).toContain('Copy link');
  });

  it('keeps the same name when compact (icon only, its words in a tooltip), and still copies', async () => {
    const view = await render(false, true);
    expect(view.button().getAttribute('aria-label')).toBe('Copy link to this view');
    expect(view.button().textContent?.trim()).toBe('');
    await view.click();
    expect(view.clipboard.copied.length).toBe(1);
    expect(view.said()).toBe(LINK_COPIED);
  });

  it('copies the current address with its query and confirms in a snackbar and the live region', async () => {
    const view = await render();
    const href = TestBed.inject(DOCUMENT).location.href;
    await view.click();
    expect(view.clipboard.copied).toEqual([href]);
    expect(view.snacks).toEqual(['Link copied']);
    expect(view.said()).toBe(LINK_COPIED);
    expect(view.root.querySelector('input')).toBeNull();
  });

  it('copies the address it is given instead', async () => {
    const view = await render();
    view.fixture.componentRef.setInput('link', 'https://example.org/en/places/XX1');
    await view.click();
    expect(view.clipboard.copied).toEqual(['https://example.org/en/places/XX1']);
  });

  it('turns its icon into a check mark at once, and back after a moment', async () => {
    const view = await render(false, true);
    const path = () => view.root.querySelector('button path')?.getAttribute('d');
    expect(path()).toBe(ICONS.link);
    vi.useFakeTimers();
    try {
      view.button().click();
      view.fixture.detectChanges();
      expect(path()).toBe(ICONS.check);
      expect(view.button().classList).toContain('done');
      vi.advanceTimersByTime(COPIED_MS);
      view.fixture.detectChanges();
      expect(path()).toBe(ICONS.link);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says it again on a second copy', async () => {
    const view = await render();
    await view.click();
    const first = view.root.querySelector('[role="status"]')!.textContent;
    await view.click();
    expect(view.root.querySelector('[role="status"]')!.textContent).not.toBe(first);
    expect(view.said()).toBe(LINK_COPIED);
    expect(view.snacks.length).toBe(2);
  });

  it('when the copy is refused, says so and shows the link selected in a field', async () => {
    const view = await render(true);
    const href = TestBed.inject(DOCUMENT).location.href;
    await view.click();
    expect(view.snacks).toEqual(['The link could not be copied']);
    expect(view.said()).toBe(LINK_NOT_COPIED);
    const field = view.root.querySelector('input')!;
    expect(field.value).toBe(href);
    expect(field.readOnly).toBe(true);
    expect(view.root.querySelector(`label[for="${field.id}"]`)?.textContent).toContain(
      'Link to this view',
    );
    expect(document.activeElement).toBe(field);
    expect(field.selectionStart).toBe(0);
    expect(field.selectionEnd).toBe(href.length);
  });

  it('hides the field again once a copy works', async () => {
    const view = await render(true);
    await view.click();
    view.clipboard.refuse = false;
    await view.click();
    expect(view.root.querySelector('input')).toBeNull();
    expect(view.said()).toBe(LINK_COPIED);
  });
});
