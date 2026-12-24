import { CorrelationLinkedComponent } from './linked/correlation-linked.component';
import { CorrelationLink } from './linked/correlation-link.service';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  untracked,
} from '@angular/core';
import { SourceAttributionComponent } from '../../../shared/ui/source-attribution/source-attribution.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { CorrelationView, ON, PanelUrlReport, parseLag } from '../analytics-url-state';
import { ThemeFilter } from './correlation-gallery';
import { CorrelationGalleryComponent, GalleryExample } from './correlation-gallery.component';
import { CorrelationControlsComponent } from './correlation-controls.component';
import { CorrelationCasesComponent } from './correlation-cases.component';
import { CorrelationStatsComponent } from './correlation-stats.component';
import { CorrelationChart2dComponent } from './correlation-chart-2d.component';
import { CorrelationChart3dComponent } from './correlation-chart-3d.component';
import { CorrelationDotKeyComponent } from './correlation-dot-key.component';
import { CorrelationExtremesComponent } from './correlation-extremes.component';
import { CorrelationReadingComponent } from './correlation-reading.component';
import { CorrelationTableComponent } from './correlation-table.component';
import { CorrelationSelection } from './correlation-selection.service';
import { CorrelationData } from './correlation-data.service';
import { CorrelationExamples } from './correlation-examples.service';
import { CorrelationReading } from './correlation-reading.service';
import { CorrelationChart } from './correlation-chart.service';
import { CorrelationNotices } from './correlation-notices.service';
import { CorrelationExport } from './correlation-export.service';
import { AxisKey } from './correlation-model';
import { PointedPlace } from '../../../shared/pointed-place/pointed-place.service';

/**
 * An axis's computed value as the link keeps it (ADR-0092): the operation as chosen (kept while B is being picked), B
 * and B's period, the period left out while it is B's default (A's period or the nearest), so it follows A's.
 */
function combineState<K extends AxisKey>(
  key: K,
  s: CorrelationSelection,
): Record<`${K}Op` | `${K}With` | `${K}WithPeriod`, string | null> {
  const c = s.axisCombine(key);
  const op = c.op();
  const period = c.period() ?? null;
  return {
    [`${key}Op`]: op && c.withKey() ? op : null,
    [`${key}With`]: op ? c.withKey() : null,
    [`${key}WithPeriod`]: op && period !== c.defaultPeriod() ? period : null,
  } as Record<`${K}Op` | `${K}With` | `${K}WithPeriod`, string | null>;
}

/**
 * Pearson correlation between two indicators across the places of one level, each at its own chosen period. The
 * levels come from the catalog: every level with at least three places (a scatter needs no map, so levels without
 * boundaries count too), and of them the ones both indicators are published at; the maps' coarse level is the default. The state
 * comes from the page's query parameters (`x`, `xperiod`, `y`, `yperiod`, `level`, and the options below) and goes
 * back through `stateChange`. Example questions (`ContentStore.correlationTemplates`) are links that set those
 * parameters; while the view is exactly an example's, its notes are shown.
 *
 * Options (utils/analytics-url-state.ts): an axis can show the % change between two of its periods, computed in the
 * browser and marked as computed (`xfrom`, ADR-0030); an axis can have a log scale when every value on it is above 0
 * (`logx`; r, the trend and the reading are then of the logarithms, as plotted); on the 2D tab Y's period can follow
 * X's by a lag of k years (`lag`, with r for every feasible k), and dots can be sized by population (`size`).
 *
 * In `mode="3d"` (the Correlation (3D) tab, ADR-0028) a third indicator Z (`z`, `zperiod`) joins: the places are those
 * with all three values at a level all three are published at, the chart is a rotatable 3D scatter, and the reading
 * says what holding Z fixed does to the X–Y association (partial correlation, R² with both). Log scales and % changes
 * apply there too; the lag and the dot size are 2D only. Each tab passes the other's parameters through unchanged.
 *
 * Any axis may be computed in the browser from its indicator A and a second indicator B (ADR-0092): A − B, A ÷ B or A
 * as % of B (`xop`, `xwith`, `xwithperiod`, and `y…`, `z…`), labelled with its formula and both sources.
 *
 * The panel wires its parts (README.md here): it provides the feature's services, connects its inputs to
 * {@link CorrelationSelection} and reports the resolved state to the page; its children read the services.
 */
@Component({
  selector: 'lx-correlation-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    PointedPlace,
    CorrelationSelection,
    CorrelationData,
    CorrelationExamples,
    CorrelationReading,
    CorrelationChart,
    CorrelationNotices,
    CorrelationExport,
    CorrelationLink,
  ],
  imports: [
    CorrelationLinkedComponent,
    CorrelationGalleryComponent,
    CorrelationControlsComponent,
    CorrelationCasesComponent,
    CorrelationStatsComponent,
    CorrelationChart2dComponent,
    CorrelationChart3dComponent,
    CorrelationDotKeyComponent,
    CorrelationExtremesComponent,
    CorrelationReadingComponent,
    CorrelationTableComponent,
    SourceAttributionComponent,
    ViewStateComponent,
  ],
  templateUrl: './correlation-panel.component.html',
  styleUrl: './correlation-panel.component.scss',
})
export class CorrelationPanelComponent {
  /** Query parameters: indicator keys (`<dataset>/<indicator>`) and periods of both axes, and the level of places. */
  readonly x = input<string>();
  readonly xperiod = input<string>();
  readonly y = input<string>();
  readonly yperiod = input<string>();
  readonly level = input<string>();
  /** A place to pick out on the 2D chart (ADR-0118). */
  readonly cplace = input<string>();
  /** Third indicator and its period (3D mode only). */
  readonly z = input<string>();
  readonly zperiod = input<string>();
  /** The earlier period of a computed % change on an axis (ADR-0030). */
  readonly xfrom = input<string>();
  readonly yfrom = input<string>();
  readonly zfrom = input<string>();
  /** Y's period = X's + this many years (2D only). */
  readonly lag = input<string>();
  /** "1": a log scale on the axis. */
  readonly logx = input<string>();
  readonly logy = input<string>();
  readonly logz = input<string>();
  /** "1": dot size by population (2D only). */
  readonly size = input<string>();
  /** Two indicators (scatter) or three (3D scatter with partial correlation). */
  readonly mode = input<'2d' | '3d'>('2d');
  /**
   * An axis computed from its indicator and a second one (ADR-0092): `minus`, `over` or `share`, the second indicator
   * (`<dataset>/<indicator>`) and its period.
   */
  readonly xop = input<string>();
  readonly xwith = input<string>();
  readonly xwithperiod = input<string>();
  readonly yop = input<string>();
  readonly ywith = input<string>();
  readonly ywithperiod = input<string>();
  readonly zop = input<string>();
  readonly zwith = input<string>();
  readonly zwithperiod = input<string>();
  /** The resolved state, emitted once both axes' observations are loaded and whenever it changes. */
  readonly stateChange = output<PanelUrlReport<CorrelationView>>();

  private readonly selection = inject(CorrelationSelection);
  private readonly data = inject(CorrelationData);
  private readonly gallery = inject(CorrelationExamples);
  private readonly link = inject(CorrelationLink);
  private readonly notices = inject(CorrelationNotices);

  protected readonly is3d = this.selection.is3d;
  protected readonly chosenLevel = this.selection.chosenLevel;
  protected readonly points = this.data.points;
  protected readonly sources = this.data.sources;
  /** An axis whose % change is not computed because the method changed (ADR-0106): the axis itself says why. */
  protected readonly refused = computed(() =>
    [this.data.xValues(), this.data.yValues(), ...(this.is3d() ? [this.data.zValues()] : [])].some(
      (v) => v.change?.why,
    ),
  );
  protected readonly loading = this.data.loading;
  protected readonly failed = this.data.failed;
  protected readonly holding = inject(CorrelationChart).holding;

  // ---- Examples gallery (analytics wave; its stepper and case box are `lx-correlation-cases`) ----

  protected readonly examples = this.gallery.examples;
  protected readonly shownExamples = this.gallery.shownExamples;
  protected readonly galleryThemes = this.gallery.galleryThemes;
  protected readonly galleryTerms = this.gallery.galleryTerms;
  protected readonly galleryTheme = this.gallery.galleryTheme;
  protected readonly galleryQuery = this.gallery.galleryQuery;
  protected readonly currentId = this.gallery.currentId;

  /** Last state sent to the page: parameters that merely echo it are not reported again (see notices). */
  private lastEmitted: CorrelationView | null = null;

  constructor() {
    this.selection.connect({
      x: this.x,
      xperiod: this.xperiod,
      y: this.y,
      yperiod: this.yperiod,
      level: this.level,
      z: this.z,
      zperiod: this.zperiod,
      xfrom: this.xfrom,
      yfrom: this.yfrom,
      zfrom: this.zfrom,
      lag: this.lag,
      logx: this.logx,
      logy: this.logy,
      logz: this.logz,
      size: this.size,
      mode: this.mode,
      xop: this.xop,
      xwith: this.xwith,
      xwithperiod: this.xwithperiod,
      yop: this.yop,
      ywith: this.ywith,
      ywithperiod: this.ywithperiod,
      zop: this.zop,
      zwith: this.zwith,
      zwithperiod: this.zwithperiod,
    });
    this.link.connect(this.cplace);
    effect(() => {
      if (!this.data.ready()) {
        return;
      }
      const query = {
        x: this.x(),
        xperiod: this.xperiod(),
        y: this.y(),
        yperiod: this.yperiod(),
        level: this.level(),
        cplace: this.cplace(),
        z: this.z(),
        zperiod: this.zperiod(),
        xfrom: this.xfrom(),
        yfrom: this.yfrom(),
        zfrom: this.zfrom(),
        lag: this.lag(),
        logx: this.logx(),
        logy: this.logy(),
        logz: this.logz(),
        size: this.size(),
        xop: this.xop(),
        xwith: this.xwith(),
        xwithperiod: this.xwithperiod(),
        yop: this.yop(),
        ywith: this.ywith(),
        ywithperiod: this.ywithperiod(),
        zop: this.zop(),
        zwith: this.zwith(),
        zwithperiod: this.zwithperiod(),
      };
      // Each tab passes the other's parameters through: the 2D tab Z's, the 3D tab the lag and the dot size.
      const s = this.selection;
      const is3d = s.is3d();
      const log = this.data.logOn();
      const state: CorrelationView = {
        x: s.xKey(),
        xPeriod: s.xPeriod() ?? null,
        y: s.yKey(),
        yPeriod: s.yPeriod() ?? null,
        level: s.chosenLevel(),
        place: this.link.linkedPlace(),
        z: is3d ? s.zKey() : (this.z() ?? null),
        zPeriod: is3d ? (s.zPeriod() ?? null) : (this.zperiod() ?? null),
        xFrom: s.xChange()?.from ?? null,
        yFrom: s.yChange()?.from ?? null,
        zFrom: is3d ? (s.zChange()?.from ?? null) : (this.zfrom() ?? null),
        lag: is3d ? parseLag(this.lag()) : s.lagShift(),
        logX: log.x,
        logY: log.y,
        logZ: is3d ? log.z : this.logz() === ON,
        size: is3d ? this.size() === ON : this.data.sizeActive(),
        ...combineState('x', s),
        ...combineState('y', s),
        ...(is3d
          ? combineState('z', s)
          : {
              zOp: this.zop() ?? null,
              zWith: this.zwith() ?? null,
              zWithPeriod: this.zwithperiod() ?? null,
            }),
      };
      const notices = this.notices.list(untracked(() => this.lastEmitted));
      untracked(() => {
        this.lastEmitted = state;
        this.stateChange.emit({ state, notices, query });
      });
    });
  }

  protected setGalleryTheme(theme: ThemeFilter): void {
    this.gallery.setGalleryTheme(theme);
  }

  protected openExample(example: GalleryExample | null): void {
    this.gallery.openExample(example);
  }

  /** The empty state when the indicators share no level of places. */
  protected readonly noSharedLevelText = computed(() =>
    this.is3d()
      ? $localize`:Empty state of the 3D tab@@data.correlationPanel.noSharedLevel3d:The three indicators have no level of places in common. Choose another indicator.`
      : $localize`:Empty state of the 2D tab@@data.correlationPanel.noSharedLevel:The two indicators have no level of places in common. Choose another indicator.`,
  );

  /** The empty state when fewer than three places have every value. */
  protected readonly tooFewText = computed(() => {
    const level = this.selection.levelNoun();
    return this.is3d()
      ? $localize`:Empty state of the 3D tab; level such as county@@data.correlationPanel.tooFew3d:Fewer than three places (by ${level}:level:) have values for all three selections.`
      : $localize`:Empty state of the 2D tab; level such as county@@data.correlationPanel.tooFew:Fewer than three places (by ${level}:level:) have values for both selections.`;
  });
}
