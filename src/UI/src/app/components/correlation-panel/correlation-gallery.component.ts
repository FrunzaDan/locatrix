import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { GalleryItem, markParts, ThemeCount, ThemeFilter } from '../../utils/correlation-gallery';
import { IconComponent } from '../icon/icon.component';
import { exampleCount, noMatchText } from './gallery-texts';

/** One example as the gallery shows it: a card that links to its parameters. */
export interface GalleryExample extends GalleryItem {
  /** Query parameters the card's link sets (merged into the current ones). */
  readonly params: Readonly<Record<string, string | null>>;
  readonly levelLabel: string;
  /** Its indicators by axis ("X", "Y", "Z"). */
  readonly axes: readonly { readonly letter: string; readonly name: string }[];
  readonly badges: {
    readonly threeD: boolean;
    readonly change: boolean;
    readonly twoSources: boolean;
    readonly sensitive: boolean;
  };
}

let nextId = 0;

/**
 * The correlation tab's examples as a browsable gallery (analytics wave): a search box (title, question, indicators,
 * datasets, level and theme; diacritics ignored; matches marked), theme chips with counts, and cards that link to each
 * example. On a card ↑/↓ (and ←/→, PageUp/PageDown, Home/End) open the previous or next example of the list and move
 * the focus with it (`go`). The panel owns the filter (`theme`, `query`) so its stepper follows the same list.
 */
@Component({
  selector: 'lx-correlation-gallery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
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

  protected readonly uid = `lx-gallery-${nextId++}`;
  /** The gallery is open (closed at first: the panel's controls and chart come first). */
  protected readonly open = signal(false);

  protected readonly countText = computed(() => exampleCount(this.shown().length));
  protected readonly noMatch = computed(() => noMatchText(this.query().trim()));

  /** The cards: each text cut into parts, those matching the search marked. */
  protected readonly cards = computed(() => {
    const terms = this.terms();
    return this.shown().map((e) => ({
      example: e,
      title: markParts(e.title, terms),
      question: markParts(e.question, terms),
      axes: e.axes.map((a) => ({ letter: a.letter, name: markParts(a.name, terms) })),
    }));
  });

  constructor() {
    // A plain click on a card goes through the panel (marked at once, link applied after the paint); a click with a
    // modifier or the middle button keeps the link's own behaviour (a new tab or window).
    this.host.nativeElement.addEventListener('click', (event) => this.onCardClick(event), true);
  }

  private onCardClick(event: MouseEvent): void {
    const card = (event.target as Element | null)?.closest?.('a.example');
    const example = this.items().find(
      (e) => e.id === (card as HTMLElement | null)?.dataset['example'],
    );
    if (
      !example ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.go.emit(example);
  }

  protected setQuery(value: string): void {
    this.query.set(value);
  }

  /** Escape clears a search (and stays in the field); with nothing typed it does what it does elsewhere. */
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
