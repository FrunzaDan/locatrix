import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injectable,
  Injector,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ExamplesFoldDirective, plainClick } from '../examples-fold.directive';
import { GalleryItem, markParts, ThemeCount, ThemeFilter } from './correlation-gallery';
import { FoldEvent, FoldState, foldStep, themeIcon } from './correlation-icons';
import { IconName } from '../../../core/config/icons.constants';
import { prefersReducedMotion } from '../../../shared/charts/chart-theme';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { exampleCount, noMatchText } from './gallery-texts';

/** One example as the gallery shows it: a card that links to its parameters. */
export interface GalleryExample extends GalleryItem {
  /** Query parameters the card's link sets (merged into the current ones). */
  readonly params: Readonly<Record<string, string | null>>;
  readonly levelLabel: string;
  /** Its indicators by axis ("X", "Y", "Z"), each with its dataset's category icon. */
  readonly axes: readonly {
    readonly letter: string;
    readonly name: string;
    readonly icon: IconName;
  }[];
  readonly badges: {
    readonly threeD: boolean;
    readonly change: boolean;
    readonly twoSources: boolean;
    readonly sensitive: boolean;
  };
}

let nextId = 0;

/**
 * The gallery's state shared by the 2D and 3D tabs (UX wave 2): each tab draws its own panel, so without it a switch
 * would close the gallery and drop the search and the theme. Lives as long as the app (a root service).
 */
@Injectable({ providedIn: 'root' })
export class CorrelationGalleryMemory {
  /** The gallery was left open. */
  readonly open = signal(false);
  readonly theme = signal<ThemeFilter>(null);
  readonly query = signal('');
}

/** Longest wait for the closing fold's end (its transition is `--lx-motion-medium`, 240 ms); then the body goes. */
const FOLD_END_FALLBACK_MS = 480;

/**
 * The correlation tab's examples as a browsable gallery (analytics wave): a search box (title, question, indicators,
 * datasets, level and theme; diacritics ignored; matches marked), theme chips with counts, and cards that link to each
 * example. On a card ↑/↓ (and ←/→, PageUp/PageDown, Home/End) open the previous or next example of the list and move
 * the focus with it (`go`), the list open; choosing one (a click or Enter) closes it, and so does Escape. The panel owns the filter (`theme`, `query`) so its stepper follows the same list.
 */
@Component({
  selector: 'lx-correlation-gallery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [
    ExamplesFoldDirective,
    MatButton,
    MatIconButton,
    MatFormFieldModule,
    MatInputModule,
    NgTemplateOutlet,
    RouterLink,
    IconComponent,
  ],
  templateUrl: './correlation-gallery.component.html',
  styleUrl: './correlation-gallery.component.scss',
})
export class CorrelationGalleryComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Every example of the tab. */
  readonly items = input.required<readonly GalleryExample[]>();
  /** The examples of the chosen theme that match the search, in order. */
  readonly shown = input.required<readonly GalleryExample[]>();
  readonly themes = input.required<readonly ThemeCount[]>();
  /** The search's folded words (for the marks). */
  readonly terms = input<readonly string[]>([]);
  /** The example shown now, or the one just picked while it loads. */
  readonly currentId = input<string | null>(null);
  readonly is3d = input(false);
  readonly theme = model<ThemeFilter>(null);
  readonly query = model('');
  /** A card picked (a plain click) or a key on a card asks for an example; the panel opens it. */
  readonly go = output<GalleryExample>();

  private readonly memory = inject(CorrelationGalleryMemory);

  protected readonly uid = `lx-gallery-${nextId++}`;
  /**
   * The fold (UX wave 2): closed at first (the panel's controls and chart come first) unless the other tab left it open.
   * The `<details>` is open while the body is drawn, `closing` included, so the body folds up before it goes.
   */
  protected readonly fold = signal<FoldState>(this.memory.open() ? 'open' : 'closed');
  /**
   * Drawn open at once, without the unfold or the cards' stagger: the gallery came back open on a tab switch, so it
   * stays where it was. Cleared by the next press on the summary.
   */
  protected readonly instant = signal(this.memory.open());
  protected readonly themeIcon = themeIcon;
  private foldTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly injector = inject(Injector);
  /**
   * A press on the summary is not drawn yet: a `toggle` event that arrives meanwhile reports the element's state before
   * it (our own earlier open), not a change from outside, and is ignored.
   */
  private pressPending = false;
  private readonly foldBack = viewChild.required(ExamplesFoldDirective);

  protected readonly countText = computed(() => exampleCount(this.shown().length));
  protected readonly noMatch = computed(() => noMatchText(this.query().trim()));

  /** The cards: each text cut into parts, those matching the search marked. */
  protected readonly cards = computed(() => {
    const terms = this.terms();
    return this.shown().map((e) => ({
      example: e,
      title: markParts(e.title, terms),
      question: markParts(e.question, terms),
      axes: e.axes.map((a) => ({ ...a, name: markParts(a.name, terms) })),
    }));
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.foldTimer));
    // A plain click on a card goes through the panel (marked at once, link applied after the paint); a click with a
    // modifier or the middle button keeps the link's own behaviour (a new tab or window).
    this.host.nativeElement.addEventListener('click', (event) => this.onCardClick(event), true);
  }

  private onCardClick(event: MouseEvent): void {
    const card = (event.target as Element | null)?.closest?.('a.example');
    const example = this.items().find(
      (e) => e.id === (card as HTMLElement | null)?.dataset['example'],
    );
    if (!example || !plainClick(event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.go.emit(example);
    this.foldBack().close();
  }

  /** An example was chosen, or Escape pressed: the list folds up, also one drawn open on a tab switch. */
  protected onDone(): void {
    this.instant.set(false);
    this.step('done');
  }

  /**
   * A press on the summary (a click, or Enter or Space, which the browser turns into a click): the fold is ours, so the
   * browser's own toggle is cancelled and the body unfolds, or folds up and then goes.
   */
  protected onSummary(event: Event): void {
    event.preventDefault();
    this.instant.set(false);
    this.pressPending = true;
    afterNextRender(() => (this.pressPending = false), { injector: this.injector });
    this.step('summary');
  }

  /** The `<details>` changed: after our own change (nothing to do), or opened or closed by a script or the browser. */
  protected onToggle(event: Event): void {
    if (this.pressPending) {
      return;
    }
    this.step((event.target as HTMLDetailsElement).open ? 'opened' : 'closed');
  }

  /**
   * The fold's transition started: on a busy page that can be well after the press, so the fallback counts from here
   * (the body is not cut off mid-fold).
   */
  protected onFoldRun(event: TransitionEvent): void {
    if (
      event.target === event.currentTarget &&
      event.propertyName === 'grid-template-rows' &&
      this.fold() === 'closing'
    ) {
      this.armFoldFallback();
    }
  }

  /** The closing fold ended: the body goes and the `<details>` closes. */
  protected onFoldEnd(event: TransitionEvent): void {
    if (event.target === event.currentTarget && event.propertyName === 'grid-template-rows') {
      this.step('folded');
    }
  }

  private step(event: FoldEvent): void {
    const next = foldStep(this.fold(), event, prefersReducedMotion());
    if (next === this.fold()) {
      return;
    }
    this.fold.set(next);
    this.memory.open.set(next === 'open');
    clearTimeout(this.foldTimer);
    if (next === 'closing') {
      this.armFoldFallback();
    }
  }

  /** No transition end without transitions (an old browser, a test DOM): the body goes after the fold's time. */
  private armFoldFallback(): void {
    clearTimeout(this.foldTimer);
    this.foldTimer = setTimeout(() => this.step('folded'), FOLD_END_FALLBACK_MS);
  }

  protected setQuery(value: string): void {
    this.query.set(value);
  }

  /** Escape clears a search (and stays in the field); with nothing typed it closes the list. */
  protected onSearchKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.query() !== '') {
      event.preventDefault();
      event.stopPropagation();
      this.query.set('');
    }
  }

  protected clearSearch(): void {
    this.query.set('');
    this.host.nativeElement.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
  }

  protected pickTheme(theme: ThemeFilter): void {
    this.theme.set(this.theme() === theme ? null : theme);
  }

  /** ↑/↓ and the like on a card: the previous or next example of the list opens and takes the focus. */
  protected onCardKey(event: KeyboardEvent, index: number): void {
    const list = this.shown();
    const target = cardTarget(event.key, index, list.length);
    if (target === null) {
      return;
    }
    event.preventDefault();
    if (target === index) {
      return;
    }
    const example = list[target];
    this.go.emit(example);
    this.focusCard(example.id);
  }

  private focusCard(id: string): void {
    const card = [...this.host.nativeElement.querySelectorAll<HTMLElement>('a.example')].find(
      (a) => a.dataset['example'] === id,
    );
    card?.focus();
  }
}

/** The index a key on the card at `index` moves to (clamped to the list); null for a key that does not move. */
export function cardTarget(key: string, index: number, length: number): number | null {
  const last = length - 1;
  switch (key) {
    case 'ArrowDown':
    case 'ArrowRight':
    case 'PageDown':
      return Math.min(last, index + 1);
    case 'ArrowUp':
    case 'ArrowLeft':
    case 'PageUp':
      return Math.max(0, index - 1);
    case 'Home':
      return 0;
    case 'End':
      return last;
    default:
      return null;
  }
}
