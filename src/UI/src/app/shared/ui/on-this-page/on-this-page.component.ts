import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { IconComponent } from '../icon/icon.component';
import { OnThisPageListComponent } from './on-this-page-list.component';
import { PageSection, pageSections, sameSections } from './page-sections';

/** A page with fewer sections than this needs no list of them. */
export const MIN_SECTIONS = 3;

/** Scrolled less than this the page is at its top. */
const TOP_PX = 40;

/** How long the page may keep changing before its sections are read again. */
export const READ_AGAIN_MS = 200;

/**
 * "On this page" (ADR-0119): a floating button beside "Back to top" that opens the list of the page's sections, or of
 * the tab shown ({@link OnThisPageListComponent}). The sections are read from the page itself ({@link pageSections}), so the list follows what loads late and
 * what a tab hides. Not drawn for a page with fewer than {@link MIN_SECTIONS}.
 */
@Component({
  selector: 'lx-on-this-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, OnThisPageListComponent],
  templateUrl: './on-this-page.component.html',
  styleUrl: './on-this-page.component.scss',
  host: {
    class: 'no-print',
    '(document:pointerdown)': 'closeOutside($event)',
    '(document:keydown.escape)': 'escape($event)',
    '(window:scroll)': 'onScroll()',
  },
})
export class OnThisPageComponent {
  /** The element whose sections are listed; the element around this component when not given. */
  readonly within = input<HTMLElement>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly minSections = MIN_SECTIONS;
  protected readonly sections = signal<readonly PageSection[]>([], { equal: sameSections });
  protected readonly open = signal(false);
  /** Past the top of the page the button is its icon alone, so it covers less; its words come back when it is reached for. */
  protected readonly scrolled = signal(false);
  private readonly button = viewChild<ElementRef<HTMLButtonElement>>('button');

  constructor() {
    effect((onCleanup) => {
      const root = this.root();
      if (!root) {
        return;
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const read = () => {
        timer = undefined;
        this.sections.set(pageSections(root));
      };
      // Counted from the first change, not the last: a page that never rests (a playing map) is still read.
      const observer = new MutationObserver(() => (timer ??= setTimeout(read, READ_AGAIN_MS)));
      observer.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['hidden'],
      });
      timer = setTimeout(read);
      onCleanup(() => {
        observer.disconnect();
        clearTimeout(timer);
      });
    });
  }

  protected onScroll(): void {
    this.scrolled.set(window.scrollY > TOP_PX);
  }

  protected root(): HTMLElement | null {
    return this.within() ?? this.host.parentElement;
  }

  protected toggle(): void {
    if (this.open()) {
      this.open.set(false);
      return;
    }
    const root = this.root();
    if (root) {
      this.sections.set(pageSections(root));
    }
    this.open.set(true);
  }

  protected close(): void {
    this.open.set(false);
  }

  protected closeOutside(event: Event): void {
    if (this.open() && !event.composedPath().includes(this.host)) {
      this.close();
    }
  }

  protected escape(event: Event): void {
    if (this.open() && !event.defaultPrevented) {
      event.preventDefault();
      this.close();
      this.button()?.nativeElement.focus({ preventScroll: true });
    }
  }
}
