import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { formatDate, formatPeriod } from '../../../core/i18n/format';
import { ageText } from '../../../shared/live/live-summary';
import { GodsEyeBoundaries } from '../gods-eye-boundaries.service';
import { GodsEyeLayerChoice } from '../gods-eye-layer-choice.service';
import { GodsEyeLevels } from '../gods-eye-levels.service';
import { GodsEyeLiveLayers } from '../gods-eye-live-layers.service';
import { GodsEyePlace } from '../gods-eye-place.service';
import { GodsEyeValues } from '../gods-eye-values.service';
import { GodsEyeViewport } from '../gods-eye-viewport.service';
import { builtText, coordinatesText, liveText, readoutText, zoomText } from './status-strip';

/**
 * The status strip along the bottom edge of God's Eye (wave A, ADR-0073, agent A3): a text HUD with the pointer
 * position, zoom, the level and period filled, a one-line readout of the view, the live feeds' last answers and when
 * the data was built. Plain text, never announced (no live region): the numbers change with every mouse or camera move.
 * Shown on wide screens only; on narrow ones only the readout stays.
 */
@Component({
  selector: 'lx-gods-eye-status-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  host: {
    role: 'group',
    'aria-label': $localize`:Accessible name of the line of text along the bottom of the map@@statusStrip.name:Map status`,
  },
  styleUrl: './gods-eye-status-strip.component.scss',
  template: `
    @if (pointer(); as p) {
      <span class="part pointer">{{ p }}</span>
    }
    @if (zoom(); as z) {
      <span class="part wide">{{ z }}</span>
    }
    <span class="part readout" [title]="readout()">{{ readout() }}</span>
    @if (live(); as l) {
      <span class="part wide live" [title]="l">{{ l }}</span>
    }
    @if (built(); as b) {
      <a
        class="part wide built"
        routerLink="/admin"
        i18n-title="Tooltip of the data-built link in the status strip@@statusStrip.built.title"
        title="Open the data operations page"
        >{{ b }}</a
      >
    }
  `,
})
export class GodsEyeStatusStripComponent {
  private readonly viewport = inject(GodsEyeViewport);
  private readonly levels = inject(GodsEyeLevels);
  private readonly boundaries = inject(GodsEyeBoundaries);
  private readonly choice = inject(GodsEyeLayerChoice);
  private readonly values = inject(GodsEyeValues);
  private readonly place = inject(GodsEyePlace);
  private readonly liveLayers = inject(GodsEyeLiveLayers);
  private readonly catalog = inject(CatalogStore);

  protected readonly pointer = computed(() => {
    const cursor = this.viewport.cursor();
    return cursor ? coordinatesText(cursor[0], cursor[1]) : null;
  });
  protected readonly zoom = computed(() => {
    const view = this.levels.currentView();
    return view ? zoomText(view.zoom) : null;
  });
  protected readonly readout = computed(() => {
    const layers = this.viewport.switchedOnLayers();
    const counts = this.viewport.countsInView();
    return readoutText({
      place: this.place.selectedEntity()?.name ?? null,
      level: this.boundaries.fillLevel() ? this.boundaries.fillPlaces() : null,
      period: this.choice.option() ? formatPeriod(this.values.selectedPeriod()) : null,
      counts: new Map(layers.map(({ id }) => [id, counts.get(id) ?? null])),
      layerCount: layers.length,
      hasView: this.viewport.box() !== null,
    });
  });
  protected readonly live = computed(() =>
    liveText(this.liveLayers.liveAnswers(), this.liveLayers.service.now(), ageText),
  );
  protected readonly built = computed(() => {
    const generated = this.catalog.catalog()?.generatedAt;
    return generated ? builtText(formatDate(generated)) : null;
  });
}
