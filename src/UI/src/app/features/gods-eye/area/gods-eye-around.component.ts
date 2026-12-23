import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  output,
  viewChild,
} from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { IconName } from '../../../core/config/icons.constants';
import { formatLocale } from '../../../core/i18n/locale';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import { MAP_GAPS_VIEW } from '../../../core/stores/country-content';
import { overlayIcon } from '../../../shared/indicators/thing-icons';
import { PointsAtDirective } from '../../../shared/map/map-pointing';
import { isListable, NearestOfKind, nearestOfKinds } from '../../../shared/map/nearby';
import { byteSizeText } from '../../../shared/map/overlay-size';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceAttributionComponent } from '../../../shared/ui/source-attribution/source-attribution.component';
import { coordinateText } from '../command/coordinates';
import { GodsEyeOverlays } from '../gods-eye-overlays.service';
import { GodsEyeSelection } from '../gods-eye-selection.service';
import { kmText } from './area-map';
import { GodsEyeArea } from './gods-eye-area.service';

/** The nearest thing of one kind, with the layer it is in. */
interface NearestRow extends NearestOfKind {
  readonly layerId: string;
  readonly shownIcon: IconName;
}

/** A layer whose file is not here yet: looked up only when the reader asks, with the size said before. */
interface LayerToLoad {
  readonly id: string;
  readonly icon: IconName;
  readonly title: string;
  readonly size: string;
  readonly state: 'ask' | 'loading' | 'failed';
}

/**
 * "What is around here": the nearest thing of each kind (hospital, pharmacy, stop, school…) to a point clicked on God's
 * Eye, in a straight line. Every point layer the browser can read is offered, on the map or not; dated layers (events)
 * are not things that stand near a place, so they are left out. Nothing is downloaded unasked. A row opens the thing on
 * the map, its layer switched on.
 */
@Component({
  selector: 'lx-gods-eye-around',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatButton, MatIconButton, PointsAtDirective, SourceAttributionComponent],
  templateUrl: './gods-eye-around.component.html',
  styleUrl: './gods-eye-around.component.scss',
})
export class GodsEyeAroundComponent {
  private readonly area = inject(GodsEyeArea);
  private readonly overlays = inject(GodsEyeOverlays);
  private readonly selection = inject(GodsEyeSelection);
  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly closed = output<void>();

  private readonly list = viewChild<ElementRef<HTMLElement>>('list');

  private readonly layers = computed(() =>
    this.overlays.overlayEntries().filter((e) => isListable(e.info) && !e.info.time),
  );

  protected readonly pointText = computed(() => {
    const point = this.area.aroundPoint();
    return point ? coordinateText({ lat: point[1], lng: point[0] }) : '';
  });

  protected readonly rows = computed<readonly NearestRow[]>(() => {
    const point = this.area.aroundPoint();
    return point
      ? this.layers()
          .flatMap(({ info, state }) =>
            typeof state === 'object'
              ? nearestOfKinds(info, state, point).map((nearest) => ({
                  ...nearest,
                  layerId: info.id,
                  shownIcon: nearest.icon ?? overlayIcon(info),
                }))
              : [],
          )
          .sort((a, b) => a.point.km - b.point.km)
      : [];
  });

  protected readonly toLoad = computed<readonly LayerToLoad[]>(() =>
    this.layers().flatMap(({ info, state }) =>
      typeof state === 'object'
        ? []
        : [
            {
              id: info.id,
              icon: overlayIcon(info),
              title: info.title,
              size: byteSizeText(info.byteSize, formatLocale()),
              state: state ?? 'ask',
            },
          ],
    ),
  );

  /** The layers the rows come from. */
  private readonly listed = computed(() => {
    const ids = new Set(this.rows().map((r) => r.layerId));
    return this.layers().filter((e) => ids.has(e.info.id));
  });

  protected readonly sources = computed(() =>
    this.catalog.sources([...new Set(this.listed().flatMap((e) => e.info.sourceIds))]),
  );

  /** A listed layer has kinds switched off in its legend: they are listed here all the same, and that is said. */
  protected readonly listsHidden = computed(() => this.listed().some((e) => e.hidden.length > 0));

  /** What a listed layer is known to lack, in the country's words: something nearer may be missing from it. */
  protected readonly gaps = computed(() => {
    const view = this.content.view(MAP_GAPS_VIEW);
    return this.listed().flatMap(({ info }) => {
      const text = view?.text(info.id);
      return text ? [{ id: info.id, text: `${info.title}: ${text}` }] : [];
    });
  });

  constructor() {
    // A layer's button goes once its file is here: the focus on it moves to the list that now has its things.
    effect(() => {
      const waiting = new Set(this.toLoad().map((l) => l.id));
      const focused = document.activeElement;
      const id =
        focused instanceof HTMLElement && this.host.nativeElement.contains(focused)
          ? focused.dataset['load']
          : undefined;
      if (id !== undefined && !waiting.has(id)) {
        afterNextRender(() => this.list()?.nativeElement.focus({ preventScroll: true }), {
          injector: this.injector,
        });
      }
    });
  }

  protected load(layer: LayerToLoad): void {
    if (layer.state !== 'loading') {
      this.overlays.loadFile(layer.id);
    }
  }

  protected open(row: NearestRow): void {
    this.selection.goToFeature({
      layerId: row.layerId,
      id: row.point.id,
      position: row.position,
    });
  }

  protected distance(km: number): string {
    return kmText(km);
  }

  protected loadLabel(layer: LayerToLoad): string {
    return layer.size
      ? $localize`:Button that downloads a map layer to look up the nearest of its things; size is e.g. "1.3 MB"@@area.around.load:Look up (${layer.size}:size:)`
      : $localize`:Button that downloads a map layer to look up the nearest of its things, its size not known@@area.around.loadNoSize:Look up`;
  }
}
