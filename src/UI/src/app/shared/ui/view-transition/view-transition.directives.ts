import {
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  OnDestroy,
  OnInit,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  finishEntry,
  followsInPlace,
  nameElement,
  samePageName,
  titleName,
  treePath,
} from './view-transition';
import { ViewTransitionService } from './view-transition.service';

/**
 * `<a [routerLink]="…" lxMorph>`: when pressed, the link (or its part matching `lxMorph`, a CSS selector such as
 * `'h3'`) morphs into the title of the page it opens; when the reader comes back from that page, the first such link
 * to it morphs back from the title. The name is set only for that one transition, so lists of links stay unique.
 */
@Directive({
  selector: '[lxMorph]',
  host: { '(click)': 'pressed($event)' },
})
export class MorphLinkDirective implements OnDestroy {
  /** A CSS selector of the part to morph (the card's title); empty: the link itself. */
  readonly lxMorph = input('');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly link = inject(RouterLink, { self: true, optional: true });
  private readonly service = inject(ViewTransitionService);
  private held: HTMLElement | null = null;

  constructor() {
    effect(() => {
      const back = this.service.returning();
      if (back === null) {
        return;
      }
      untracked(() => {
        const part = this.part();
        if (part && this.name() === back && this.service.claim(part, back)) {
          this.held = part;
          finishEntry(part);
        }
      });
    });
  }

  protected pressed(event: MouseEvent): void {
    const target = this.host.getAttribute('target');
    const name = this.name();
    const part = this.part();
    if (!name || !part || !followsInPlace(event) || (target !== null && target !== '_self')) {
      return;
    }
    this.held = part;
    this.service.markSource(part, name);
  }

  ngOnDestroy(): void {
    if (this.held) {
      this.service.forget(this.held);
    }
  }

  /** The title name of the page the link opens, or null without a router link. */
  private name(): string | null {
    const tree = this.link?.urlTree;
    return tree ? titleName(treePath(tree.root)) : null;
  }

  private part(): HTMLElement | null {
    const selector = this.lxMorph();
    return selector ? this.host.querySelector<HTMLElement>(selector) : this.host;
  }
}

/**
 * `<h1 lxPageTitle>`: the page's title, named for the page's path (`lx-title-places-RO_1`) so a link pressed on the
 * page before morphs into it. Set by `lx-page-header`; a page with its own heading (the category hero) adds it.
 * Without a router (a unit test) it stays unnamed.
 */
@Directive({ selector: '[lxPageTitle]' })
export class PageTitleDirective {
  constructor() {
    const route = inject(ActivatedRoute, { optional: true });
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    if (!route) {
      return;
    }
    const service = inject(ViewTransitionService);
    const url = toSignal(route.url);
    effect(() => {
      url();
      const path = route.pathFromRoot.flatMap((r) => r.snapshot.url.map((s) => s.path));
      const name = titleName(path);
      nameElement(el, name);
      if (service.incoming() === name) {
        finishEntry(el);
      }
    });
  }
}

/**
 * `<div lxSamePageMorph="place-map">`: named only while a navigation stays on the same kind of page (one place to
 * another), so the element morphs into its counterpart on the next page instead of fading with the page.
 */
@Directive({ selector: '[lxSamePageMorph]' })
export class SamePageMorphDirective implements OnInit, OnDestroy {
  /** The element's role on its kind of page, the same on every page of that kind. */
  readonly lxSamePageMorph = input.required<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly service = inject(ViewTransitionService);

  ngOnInit(): void {
    this.service.registerSamePage(this.host, samePageName(this.lxSamePageMorph()));
  }

  ngOnDestroy(): void {
    this.service.forget(this.host);
  }
}
