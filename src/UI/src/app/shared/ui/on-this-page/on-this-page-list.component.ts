import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { DOCUMENT, Location } from '@angular/common';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IconComponent } from '../icon/icon.component';
import { COPIED_MS } from '../copy-link/copy-link.component';
import { currentSection, PageSection } from './page-sections';

/**
 * The open list of "On this page": each section a plain link to its `#id`, with a button that copies its full address;
 * the one being read is marked. Downloaded when the reader reaches for the button.
 */
@Component({
  selector: 'lx-on-this-page-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconComponent],
  templateUrl: './on-this-page-list.component.html',
  styleUrl: './on-this-page-list.component.scss',
  host: { '(window:scroll)': 'follow()' },
})
export class OnThisPageListComponent implements OnInit {
  readonly sections = input.required<readonly PageSection[]>();
  /** The element the sections lie in. */
  readonly root = input.required<HTMLElement | null>();
  /** A section was chosen: the list is no longer needed. */
  readonly done = output<void>();

  private readonly doc = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly clipboard = inject(Clipboard);
  private readonly snackBar = inject(MatSnackBar);

  protected readonly current = signal<string | null>(null);
  /** The section whose address was just copied: its icon is a check mark for a moment. */
  protected readonly copied = signal<string | null>(null);
  private copiedTimer: ReturnType<typeof setTimeout> | undefined;
  private frame: number | undefined;
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');

  constructor() {
    // A long list opens at the section being read. Only the list scrolls, never the page.
    afterNextRender(() => {
      const list = this.list()?.nativeElement;
      const row = list?.querySelector<HTMLElement>('[aria-current]')?.closest('li');
      if (list && row) {
        list.scrollTop = row.offsetTop - list.clientHeight / 2;
      }
    });
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.copiedTimer);
      if (this.frame !== undefined) {
        this.doc.defaultView?.cancelAnimationFrame(this.frame);
      }
    });
  }

  ngOnInit(): void {
    this.mark();
  }

  /** The mark follows the reader, once a frame. */
  protected follow(): void {
    const view = this.doc.defaultView;
    if (view && this.frame === undefined) {
      this.frame = view.requestAnimationFrame(() => {
        this.frame = undefined;
        this.mark();
      });
    }
  }

  private mark(): void {
    const root = this.root();
    this.current.set(
      root ? currentSection(root, this.sections(), this.route.snapshot.fragment) : null,
    );
  }

  /** Copies the full address of a section, with the tab and everything else the page's address holds now. */
  protected copy(id: string): void {
    const tree = this.router.createUrlTree([], {
      relativeTo: this.route,
      queryParamsHandling: 'preserve',
      fragment: id,
    });
    const path = this.location.prepareExternalUrl(this.router.serializeUrl(tree));
    const done = this.clipboard.copy(new URL(path, this.doc.location.origin).href);
    clearTimeout(this.copiedTimer);
    this.copied.set(done ? id : null);
    if (done) {
      this.copiedTimer = setTimeout(() => this.copied.set(null), COPIED_MS);
    }
    this.snackBar.open(
      done
        ? $localize`:Short message after the page's link was copied@@datasets.copyLink.copiedSnack:Link copied`
        : $localize`:Short message when the browser refused to copy the link@@datasets.copyLink.notCopiedSnack:The link could not be copied`,
      undefined,
      { duration: 3000, politeness: 'polite' },
    );
  }

  protected copyLabel(section: string): string {
    return $localize`:Accessible name of the button beside a section in the "On this page" list that copies the section's own address@@nav.onThisPage.copy:Copy the link to ${section}:section:`;
  }
}
