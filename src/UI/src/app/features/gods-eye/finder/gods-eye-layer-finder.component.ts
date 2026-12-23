import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import { IconName, isIconName } from '../../../core/config/icons.constants';
import { formatNumber } from '../../../core/i18n/format';
import { formatLocale, pluralCategory } from '../../../core/i18n/locale';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import { MAP_GAPS_VIEW } from '../../../core/stores/country-content';
import { liveFeedAdapter } from '../../../shared/live/live-feed-adapters';
import { overlayIcon } from '../../../shared/indicators/thing-icons';
import { byteSizeText, overlayLoadSize } from '../../../shared/map/overlay-size';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { COMMAND_WORDS } from '../command/command-parser';
import { layerWords } from '../command/map-gaps';
import { GodsEyeLiveLayers } from '../gods-eye-live-layers.service';
import { GodsEyeOverlays } from '../gods-eye-overlays.service';
import { TimetableClock } from '../timetable/timetable-clock.service';
import { GodsEyeTransit } from '../transit/gods-eye-transit.service';
import { closestLayers, FinderLayer, FinderReason, searchLayers } from './layer-search';
import { LayerSet, layerSets, LIVE_KEY, pressSet, SCHEDULED_KEY, setState } from './layer-sets';
import { LayerShortcuts } from './layer-shortcuts.service';
import { RECENT_LAYERS_SHOWN, shownRecentLayers } from './recent-layers';

/** The written view with the country's ready-made sets of layers. */
export const LAYER_SETS_VIEW = 'layer-sets';

const TRAINS_KEY = `${SCHEDULED_KEY}trains`;
const TRANSIT_KEY = `${SCHEDULED_KEY}transit`;

/** A layer as the finder lists it: with what switching it on downloads (null: the catalog gives no size). */
interface ListedLayer extends FinderLayer {
  /** Said under the name in place of the category, and never searched. */
  readonly note?: string;
  readonly load: { readonly bytes: number; readonly upTo: boolean } | null;
}

/**
 * Finds a map layer (ADR-0117): by words, among the ones switched on lately, or as a ready-made set. Its switches are
 * the layer panel's own services'; while a search is typed, the page shows its results in place of the overlay list.
 */
@Component({
  selector: 'lx-gods-eye-layer-finder',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [IconComponent, MatFormFieldModule, MatInput, MatSlideToggle],
  templateUrl: './gods-eye-layer-finder.component.html',
  styleUrl: './gods-eye-layer-finder.component.scss',
})
export class GodsEyeLayerFinderComponent {
  private readonly overlays = inject(GodsEyeOverlays);
  private readonly live = inject(GodsEyeLiveLayers);
  private readonly clock = inject(TimetableClock);
  private readonly transit = inject(GodsEyeTransit);
  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  protected readonly shortcuts = inject(LayerShortcuts);
  private readonly input = viewChild<ElementRef<HTMLInputElement>>('field');

  readonly query = signal('');
  /** Whether a search is typed: the page hides the full overlay list then. */
  readonly searching = computed(() => this.query().trim().length > 0);

  /** Every switchable layer, in the panel's order. */
  private readonly layers = computed<ListedLayer[]>(() => [
    ...this.overlayLayers(),
    ...this.scheduledLayers(),
    ...this.liveLayers(),
  ]);

  private readonly overlayLayers = computed<ListedLayer[]>(() => {
    const words = this.content.view(MAP_GAPS_VIEW);
    return this.overlays.overlayEntries().map(({ info, active, year }) => ({
      key: info.id,
      title: info.title,
      category: this.catalog.categoryName(info.category),
      description: info.description,
      kinds: (info.style.categories ?? []).map((c) => c.label),
      words: splitWords(layerWords(words, info.id)),
      icon: overlayIcon(info),
      on: active,
      load: overlayLoadSize(info, year),
    }));
  });

  private readonly scheduledLayers = computed<ListedLayer[]>(() => {
    // Not a category to search: "live" must not find what says it is not live.
    const note = $localize`:Category of a layer made from a timetable, in the layer finder@@layerFinder.category.scheduled:Scheduled, not live`;
    const layers: ListedLayer[] = [];
    if (this.clock.available()) {
      layers.push({
        key: TRAINS_KEY,
        title: $localize`:Switch of the scheduled trains in the overlays@@timetable.panel.toggle:Scheduled trains`,
        category: '',
        note,
        description: $localize`:Description of the scheduled trains switch@@timetable.panel.about:Where the published railway timetables place each passenger train at a chosen date and time.`,
        kinds: [],
        words: COMMAND_WORDS.trains.shown,
        icon: 'train',
        on: this.clock.enabled(),
        load: null,
      });
    }
    if (this.transit.available()) {
      layers.push({
        key: TRANSIT_KEY,
        title: $localize`:Switch of the scheduled city buses and trams in the overlays@@transit.panel.toggle:Scheduled city transit`,
        category: '',
        note,
        description: $localize`:Description of the scheduled city transit switch@@transit.panel.about:Where the cities' published bus and tram timetables place each vehicle at the time of the trains' clock.`,
        kinds: [],
        words: splitWords(
          $localize`:Other words people look for the city transit layer by, comma-separated@@layerFinder.words.transit:bus, tram, trolleybus, metro, public transport`,
        ),
        icon: 'directions_bus',
        on: this.transit.enabled(),
        load: null,
      });
    }
    return layers;
  });

  private readonly liveLayers = computed<ListedLayer[]>(() => {
    const on = this.live.liveIds();
    const category = $localize`:Heading of the live layers in the layer panel@@live.panel.heading:Live`;
    return this.live.liveLayers().flatMap((info) => {
      const adapter = liveFeedAdapter(info.feed);
      return adapter
        ? [
            {
              key: LIVE_KEY + info.id,
              title: info.title,
              category,
              description: adapter.mapKey,
              kinds: [],
              words: COMMAND_WORDS.live.shown,
              icon: adapter.icon,
              on: on.includes(info.id),
              load: null,
            },
          ]
        : [];
    });
  });

  protected readonly results = computed(() => searchLayers(this.layers(), this.query()));
  protected readonly closest = computed(() =>
    this.searching() && this.results().length === 0
      ? closestLayers(this.layers(), this.query())
      : [],
  );
  /**
   * The recent rows as they were when the reader first switched one of them: they stay in place, so the switch, its
   * focus and the way back do not vanish. The panel, opened again, starts over.
   */
  private readonly held = signal<readonly string[]>([]);
  protected readonly recent = computed(() => {
    const byKey = new Map(this.layers().map((l) => [l.key, l]));
    const held = this.held().flatMap((key) => byKey.get(key) ?? []);
    const others = shownRecentLayers(this.shortcuts.recent(), this.layers()).filter(
      (l) => !this.held().includes(l.key),
    );
    return [...held, ...others].slice(0, RECENT_LAYERS_SHOWN);
  });

  private readonly onKeys = computed(
    () => new Set(this.layers().flatMap((l) => (l.on ? [l.key] : []))),
  );
  private readonly allSets = computed(() =>
    layerSets(
      this.content.view(LAYER_SETS_VIEW)?.figures ?? [],
      new Set(this.layers().map((l) => l.key)),
      (name): IconName => (name && isIconName(name) ? name : 'layers'),
    ),
  );
  /** Each set with its state, the names of its layers and what its map layers download. */
  protected readonly sets = computed(() => {
    const byKey = new Map(this.layers().map((l) => [l.key, l]));
    return this.allSets().map((set) => {
      const own = set.keys.map((key) => byKey.get(key)!);
      return {
        set,
        state: setState(set, this.onKeys(), this.shortcuts.setRecords()),
        names: own.map((l) => l.title).join(' · '),
        size: setSize(own),
      };
    });
  });

  protected readonly countText = computed(() => {
    if (!this.searching()) {
      return '';
    }
    const n = this.results().length;
    const count = formatNumber(n);
    if (n === 0) {
      return $localize`:Layer finder, a search that found nothing@@layerFinder.none:No layer found.`;
    }
    switch (pluralCategory(n)) {
      case 'one':
        return $localize`:Layer finder, count of results, plural form "one" (1)@@layerFinder.countOne:${count}:count: layer found`;
      case 'few':
        return $localize`:Layer finder, count of results, plural form "few" (Romanian 0, 2–19; unused in English)@@layerFinder.countFew:${count}:count: layers found`;
      default:
        return $localize`:Layer finder, count of results, plural form "other" (English 2+; Romanian 20+, which takes "de")@@layerFinder.countOther:${count}:count: layers found`;
    }
  });

  protected reasonText(reason: FinderReason): string {
    const text = reason.text;
    switch (reason.via) {
      case 'kind':
        return $localize`:Under a layer found by one of its kinds@@layerFinder.reason.kind:Has: ${text}:kind:`;
      case 'word':
        return $localize`:Under a layer found by another word for it@@layerFinder.reason.word:Also called: ${text}:word:`;
      default:
        return $localize`:Under a layer found by its description@@layerFinder.reason.description:In its description: ${text}:text:`;
    }
  }

  protected sizeText(layer: ListedLayer): string {
    return layer.load ? loadText(layer.load) : '';
  }

  protected toggle(key: string, on: boolean): void {
    this.shortcuts.switched(key, on);
    this.switchLayer(key, on);
  }

  protected toggleRecent(key: string, on: boolean): void {
    if (this.held().length === 0) {
      this.held.set(this.recent().map((l) => l.key));
    }
    this.toggle(key, on);
  }

  /** The list and its button go: the focus goes to the search field, not to nowhere. */
  protected clearRecent(): void {
    this.held.set([]);
    this.shortcuts.clearRecent();
    this.input()?.nativeElement.focus();
  }

  protected press(set: LayerSet): void {
    const press = pressSet(this.allSets(), set, this.onKeys(), this.shortcuts.setRecords());
    this.shortcuts.setRecords.set(press.records);
    for (const key of press.keys) {
      this.switchLayer(key, press.to);
    }
  }

  protected search(query: string): void {
    this.query.set(query);
    this.input()?.nativeElement.focus();
  }

  /** Escape empties the field first; with nothing typed it does what it does elsewhere on the page. */
  protected clearOnEscape(event: Event): void {
    if (this.query()) {
      event.preventDefault();
      event.stopPropagation();
      this.query.set('');
    }
  }

  private switchLayer(key: string, on: boolean): void {
    if (key === TRAINS_KEY) {
      this.clock.setEnabled(on);
    } else if (key === TRANSIT_KEY) {
      this.transit.setEnabled(on);
    } else if (key.startsWith(LIVE_KEY)) {
      this.live.toggleLive({ id: key.slice(LIVE_KEY.length), on });
    } else {
      this.overlays.toggleOverlay(key, on);
    }
  }
}

function splitWords(words: string): string[] {
  return words
    .split(',')
    .map((w) => w.trim())
    .filter((w) => w.length > 0);
}

/** "1.3 MB", or "tiles, up to 8.5 MB", as beside the switches of the overlay list. */
function loadText(load: { readonly bytes: number; readonly upTo: boolean }): string {
  const size = byteSizeText(load.bytes, formatLocale());
  if (!size) {
    return '';
  }
  return load.upTo
    ? $localize`:Beside a layer switch drawn from map tiles, the most its tiles can download, e.g. "tiles, up to 8.5 MB"@@layerGroups.sizeTiles:tiles, up to ${size}:size:`
    : $localize`:Beside a layer switch, the size of the file switching it on downloads, e.g. "1.3 MB"@@layerGroups.size:${size}:size:`;
}

/**
 * What a set's map layers download, "" when the catalog lacks one's size. Timetables and live feeds have no size in
 * the catalog: said, never guessed.
 */
function setSize(layers: readonly ListedLayer[]): string {
  const maps = layers.filter((l) => !l.key.includes(':'));
  if (maps.length === 0 || maps.some((l) => !l.load)) {
    return '';
  }
  const size = byteSizeText(
    maps.reduce((sum, l) => sum + l.load!.bytes, 0),
    formatLocale(),
  );
  const upTo = maps.some((l) => l.load!.upTo);
  const total = upTo
    ? $localize`:Size of a ready-made set of layers, some drawn from map tiles@@layerFinder.sets.sizeUpTo:Map layers: up to ${size}:size:`
    : $localize`:Size of a ready-made set of layers@@layerFinder.sets.size:Map layers: ${size}:size:`;
  return maps.length === layers.length
    ? total
    : $localize`:Size of a set that also has timetables or live feeds, whose size is not counted@@layerFinder.sets.sizeAndMore:${total}:total:, not counting timetables or live data`;
}
