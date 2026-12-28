import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { IconName } from '../../../core/config/icons.constants';
import {
  creditLines,
  credits,
  dataDisclaimer,
  datasetCredit,
} from '../../../core/data/download-credits';
import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import { lowerFirst } from '../../../core/i18n/text';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { IndicatorOption, SourceInfo } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import {
  Evidence,
  EvidenceCheckId,
  EvidenceGrade,
  EvidenceInput,
  weighEvidence,
} from '../../../shared/analytics/evidence';
import { downloadCsv } from '../../../shared/export/export';
import type { ImageFooter } from '../../../shared/export/image-credits';
import { ImageExportComponent } from '../../../shared/export/image-export/image-export.component';
import { categoryIcon } from '../../../shared/indicators/data-icons';
import { indicatorIcon } from '../../../shared/indicators/topic-icons';
import { groupIndicators } from '../../../shared/indicators/indicator-groups';
import { IndicatorSelectComponent } from '../../../shared/indicators/indicator-select/indicator-select.component';
import { traitNotes } from '../../../shared/indicators/indicator-traits';
import { AppLink } from '../../../shared/url/app-links';
import { evidenceControlVerdict } from '../../../shared/analytics/evidence-rules';
import { controlVerdictWord, gradeLabel } from '../../../shared/ui/evidence-ladder/evidence-texts';
import { EvidenceLadderComponent } from '../../../shared/ui/evidence-ladder/evidence-ladder.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { RelationsSort } from '../relations-url-state';
import {
  FILTER_GRADES,
  GRADE_ORDER,
  isConstant,
  PreparedRelations,
  RelationRow,
  rowEvidenceInput,
  scanWith,
  strongestControl,
  WithScan,
} from './relations-data';
import {
  constantCount,
  controlName,
  definitionLabel,
  nearCopiesLabel,
  pairLink,
  relationNotes,
  toggled,
} from './relations-texts';

/** Rows a page shows before "Show more". */
const PAGE = 25;
/** Time the evidence of the rows may take before the page gets the main thread back (ms). */
const SLICE_MS = 12;
/** The checks left out of the scan (a reader who opens a row gets them): the shuffles of the shared denominator. */
const SCAN_SKIP: readonly EvidenceCheckId[] = ['denominator'];

/** `weighEvidence` with the options of the full ladder (ADR-0091; older builds ignore them). */
type Weigh = (
  input: EvidenceInput,
  options?: { readonly skip?: readonly EvidenceCheckId[] },
) => Evidence;
const weigh: Weigh = weighEvidence;

interface ControlChip {
  readonly id: string;
  readonly text: string;
  readonly partial: string;
}

interface RowView {
  readonly key: string;
  readonly name: string;
  readonly dataset: string;
  readonly datasetId: string;
  readonly indicatorId: string;
  readonly period: string;
  readonly icon: IconName;
  readonly sources: readonly SourceInfo[];
  readonly n: string;
  readonly rho: string;
  readonly r: string;
  readonly controls: readonly ControlChip[];
  readonly evidence: Evidence | null;
  readonly to2d: AppLink;
  readonly to3d: { readonly link: AppLink; readonly label: string } | null;
  readonly notes: readonly string[];
  readonly definition: string | null;
  readonly copies: readonly RowView[];
}

/**
 * What goes with… (ADR-0090): the picked indicator against every other one of the level's relations file. Per row:
 * ρ, r, n, the partial ρ of each control with the ladder's verdict in a chip, and the evidence grade (ADR-0091) weighed in
 * slices after the list shows (the shuffle check only for a row the reader opens). Near-copies fold under their row;
 * pairs true by definition sit apart, never ranked. Forbidden pairs are never computed.
 */
@Component({
  selector: 'lx-relations-with',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [
    EvidenceLadderComponent,
    IconComponent,
    ImageExportComponent,
    IndicatorSelectComponent,
    MatButton,
    MatFormFieldModule,
    MatSelectModule,
    NgTemplateOutlet,
    RouterLink,
    ScrollHintDirective,
    SourceChipComponent,
    ViewStateComponent,
  ],
  templateUrl: './relations-with.component.html',
  styleUrl: './relations-with.component.scss',
})
export class RelationsWithComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly config = inject(APP_CONFIG);

  readonly set = input.required<PreparedRelations>();
  readonly indicator = input<string | null>(null);
  readonly categories = input<readonly string[] | null>(null);
  readonly grades = input<readonly EvidenceGrade[] | null>(null);
  readonly sort = input<RelationsSort>('rho');

  readonly indicatorChange = output<string>();
  readonly categoriesChange = output<readonly string[] | null>();
  readonly gradesChange = output<readonly string[] | null>();
  readonly sortChange = output<RelationsSort>();

  protected readonly appName = this.config.appName;
  protected readonly notes = relationNotes(this.config.appName);
  protected readonly filterGrades = FILTER_GRADES;

  private readonly options = computed(
    () => new Map(this.catalog.indicatorOptions().map((o) => [o.key, o] as const)),
  );
  protected readonly level = computed(() => this.set().artifact.level as GeoLevel);
  protected readonly levelName = computed(() => this.catalog.levelName(this.level()));

  protected readonly indicatorGroups = computed(() => {
    const set = this.set();
    return groupIndicators(this.catalog.indicatorOptions().filter((o) => set.byKey.has(o.key)));
  });

  /** The scan of the picked indicator (the real lau file: about a tenth of a second). */
  protected readonly scan = computed<WithScan | null>(() => {
    const key = this.indicator();
    return key ? scanWith(this.set(), key) : null;
  });
  protected readonly picked = computed(() => {
    const scan = this.scan();
    return scan ? this.option(scan.picked.key) : undefined;
  });
  protected readonly pickedName = computed(() => {
    const scan = this.scan();
    return scan ? (this.picked()?.indicator.name ?? scan.picked.key) : '';
  });

  /** Whether the picked indicator has one value at every place, so nothing can be compared with it. */
  protected readonly pickedConstant = computed(() => {
    const picked = this.scan()?.picked;
    return !!picked && isConstant(picked);
  });

  /**
   * The grade of each row, filled in slices; the full ladder (with the shuffles) of the rows opened, which replaces the
   * grade the row shows. The filter and the sort keep the first grade, so opening a row never moves or hides it.
   */
  private readonly evidence = signal<ReadonlyMap<string, Evidence>>(new Map());
  private readonly full = signal<ReadonlyMap<string, Evidence>>(new Map());
  protected readonly weighed = computed(() => this.evidence().size);
  /** No row can have the grades chosen yet, but some are not weighed. */
  protected readonly weighing = computed(
    () => !!this.grades() && this.weighed() < (this.scan()?.rows.length ?? 0),
  );
  private run = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  /** Rows opened, near-copy groups opened, rows shown so far (a new scan starts over). */
  protected readonly opened = linkedSignal<unknown, ReadonlySet<string>>({
    source: this.scan,
    computation: () => new Set(),
  });
  protected readonly copiesOpen = linkedSignal<unknown, ReadonlySet<string>>({
    source: this.scan,
    computation: () => new Set(),
  });
  private readonly shown = linkedSignal<unknown, number>({
    source: () => [this.scan(), this.categories(), this.grades(), this.sort()],
    computation: () => PAGE,
  });

  /** Categories of the rows' indicators, by name. */
  protected readonly categoryChips = computed(() => {
    const ids = new Set(this.scan()?.rows.map((r) => r.prepared.indicator.category) ?? []);
    return [...ids]
      .map((id) => ({ id, name: this.catalog.categoryName(id), icon: categoryIcon(id) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  });

  private readonly visibleRows = computed(() => {
    const scan = this.scan();
    if (!scan) {
      return { heads: [], copies: new Map<string, RelationRow[]>(), definition: [] };
    }
    const categories = this.categories();
    const grades = this.grades();
    const evidence = this.evidence();
    const inCategory = (r: RelationRow) =>
      !categories || categories.includes(r.prepared.indicator.category);
    const matching = scan.rows.filter(
      (r) =>
        !r.definition &&
        inCategory(r) &&
        (!grades || grades.includes(evidence.get(r.key)?.grade as EvidenceGrade)),
    );
    const matched = new Set(matching.map((r) => r.key));
    // A near-copy folds under its row only while that row is listed; else it is a row of its own, never lost.
    const copies = new Map<string, RelationRow[]>();
    let heads: RelationRow[] = [];
    for (const r of matching) {
      if (r.copyOf && matched.has(r.copyOf)) {
        copies.set(r.copyOf, [...(copies.get(r.copyOf) ?? []), r]);
      } else {
        heads.push(r);
      }
    }
    if (this.sort() === 'grade') {
      const rank = (r: RelationRow) => {
        const g = evidence.get(r.key)?.grade;
        return g ? GRADE_ORDER.indexOf(g) : GRADE_ORDER.length;
      };
      heads = heads
        .map((r, i) => ({ r, i }))
        .sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i)
        .map((e) => e.r);
    }
    const definition = scan.rows.filter((r) => r.definition && inCategory(r));
    return { heads, copies, definition };
  });

  protected readonly rows = computed<readonly RowView[]>(() => {
    const { heads, copies } = this.visibleRows();
    const open = this.copiesOpen();
    return heads
      .slice(0, this.shown())
      .map((r) => this.view(r, open.has(r.key) ? (copies.get(r.key) ?? []) : []));
  });
  protected readonly definitionRows = computed(() =>
    this.visibleRows().definition.map((r) => this.view(r, [])),
  );
  protected readonly headCount = computed(() => this.visibleRows().heads.length);
  protected readonly hasMore = computed(() => this.headCount() > this.shown());

  protected readonly controlNames = computed<Record<string, string>>(() =>
    Object.fromEntries(
      this.set().controls.map((c) => {
        const ind = this.option(
          `${c.control.indicator.datasetId}/${c.control.indicator.indicatorId}`,
        );
        return [c.id, ind?.indicator.name ?? controlName(c.id)];
      }),
    ),
  );

  /** The sources of the picked indicator and of the rows on screen, each once. */
  protected readonly sources = computed<readonly SourceInfo[]>(() => {
    const ids = new Set([
      ...(this.scan() ? [this.scan()!.picked.indicator.datasetId] : []),
      ...this.rows().map((r) => r.datasetId),
      ...this.definitionRows().map((r) => r.datasetId),
    ]);
    const sourceIds = [
      ...new Set([...ids].flatMap((id) => this.catalog.dataset(id)?.sourceIds ?? [])),
    ];
    return this.catalog.sources(sourceIds);
  });
  protected readonly attribution = computed(() => this.set().artifact.credits?.attribution ?? '');

  protected readonly counts = computed(() => {
    const scan = this.scan();
    if (!scan) {
      return '';
    }
    const pairs = formatNumber(scan.scanned);
    const forbidden = formatNumber(scan.forbidden);
    const few = formatNumber(scan.tooFew);
    const shown = formatNumber(this.headCount());
    const weighed = formatNumber(this.weighed());
    const line = $localize`:Counts line of What goes with…; numbers computed in the browser@@relations.with.counts:${pairs}:pairs: pairs computed · ${forbidden}:forbidden: never compared · ${few}:few: with too few places · ${shown}:shown: shown · evidence weighed for ${weighed}:weighed:`;
    return scan.constant > 0 ? `${line} · ${constantCount(scan.constant)}` : line;
  });

  protected readonly imageFooter = computed<ImageFooter | null>(() => {
    if (!this.scan() || this.rows().length === 0) {
      return null;
    }
    const name = this.pickedName();
    const level = this.levelName();
    return {
      title: $localize`:Title under a downloaded image of What goes with…; INDICATOR is a name, LEVEL a level such as county@@relations.with.imageTitle:What goes with ${name}:indicator:, by ${level}:level:`,
      computed: true,
      notes: [],
      caveats: [...this.notes, ...(this.picked() ? traitNotes(this.picked()!.indicator) : [])],
      attributions: [
        ...new Set(
          this.sources()
            .map((s) => s.attribution)
            .filter((a) => !!a),
        ),
      ],
      disclaimer: dataDisclaimer(this.appName),
    };
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
    effect(() => {
      const scan = this.scan();
      const set = this.set();
      untracked(() => this.weighAll(set, scan));
    });
  }

  private option(key: string): IndicatorOption | undefined {
    return this.options().get(key);
  }

  private stop(): void {
    this.run++;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /** Weighs the rows' evidence a slice at a time (≈ 12 ms), so the list and the page stay responsive. */
  private weighAll(set: PreparedRelations, scan: WithScan | null): void {
    this.stop();
    this.evidence.set(new Map());
    this.full.set(new Map());
    if (!scan) {
      return;
    }
    const run = this.run;
    const rows = scan.rows;
    let next = 0;
    const slice = () => {
      this.timer = null;
      if (run !== this.run) {
        return;
      }
      const start = performance.now();
      const done = new Map(this.evidence());
      while (next < rows.length && performance.now() - start < SLICE_MS) {
        const row = rows[next++];
        done.set(row.key, weigh(rowEvidenceInput(set, scan, row), { skip: SCAN_SKIP }));
      }
      this.evidence.set(done);
      if (next < rows.length) {
        this.timer = setTimeout(slice, 0);
      }
    };
    this.timer = setTimeout(slice, 0);
  }

  protected setIndicator(key: string): void {
    this.indicatorChange.emit(key);
  }

  protected toggleCategory(id: string): void {
    const current = this.categories() ?? [];
    const next = current.includes(id) ? current.filter((c) => c !== id) : [...current, id];
    this.categoriesChange.emit(next.length > 0 ? next : null);
  }

  protected categorySelected(id: string): boolean {
    return (this.categories() ?? []).includes(id);
  }

  protected toggleGrade(id: EvidenceGrade): void {
    const current = this.grades() ?? [];
    const next = current.includes(id) ? current.filter((g) => g !== id) : [...current, id];
    this.gradesChange.emit(next.length > 0 ? next : null);
  }

  protected gradeSelected(id: EvidenceGrade): boolean {
    return (this.grades() ?? []).includes(id);
  }

  protected setSort(sort: RelationsSort): void {
    this.sortChange.emit(sort);
  }

  protected sortLabel(sort: RelationsSort): string {
    return sort === 'grade'
      ? $localize`:Sort option of What goes with…@@relations.with.sortGrade:Evidence grade`
      : $localize`:Sort option of What goes with…@@relations.with.sortRho:Strength |ρ|`;
  }

  protected gradeName(grade: EvidenceGrade): string {
    return gradeLabel(grade);
  }

  protected showMore(): void {
    this.shown.update((n) => n + PAGE);
  }

  protected toggleCopies(key: string): void {
    this.copiesOpen.update((s) => toggled(s, key));
  }

  /** Opens a row: its full ladder, the shared-denominator shuffles included. */
  protected toggleOpen(key: string): void {
    const opening = !this.opened().has(key);
    this.opened.update((s) => toggled(s, key));
    const scan = this.scan();
    const row = scan?.rows.find((r) => r.key === key);
    if (opening && scan && row && !this.full().has(key)) {
      const evidence = weigh(rowEvidenceInput(this.set(), scan, row));
      this.full.update((m) => new Map(m).set(key, evidence));
    }
  }

  private view(r: RelationRow, copies: readonly RelationRow[]): RowView {
    const scan = this.scan()!;
    const set = this.set();
    const option = this.option(r.key);
    const dataset = this.catalog.dataset(r.prepared.indicator.datasetId);
    const controls = r.stats.partials
      .filter((p) => p.applicable && p.partial !== null)
      .map((p): ControlChip => ({
        id: p.id,
        text: `${controlName(p.id)}: ${controlVerdictWord(evidenceControlVerdict(r.stats.rho, p.partial!))}`,
        partial: formatNumber(p.partial, 2),
      }));
    const z = strongestControl(r.stats);
    const zControl = z ? set.controls.find((c) => c.id === z) : undefined;
    const level = set.artifact.level;
    const x = scan.picked.indicator;
    const y = r.prepared.indicator;
    return {
      key: r.key,
      name: option?.indicator.name ?? r.key,
      dataset: option?.dataset.title ?? y.datasetId,
      datasetId: y.datasetId,
      indicatorId: y.indicatorId,
      period: formatPeriod(y.period),
      icon: indicatorIcon(y.indicatorId, y.category, y.datasetId),
      sources: this.catalog.sources(dataset?.sourceIds ?? []),
      n: formatNumber(r.stats.n),
      rho: formatNumber(r.stats.rho, 2),
      r: formatNumber(r.stats.r, 2),
      controls,
      evidence: this.full().get(r.key) ?? this.evidence().get(r.key) ?? null,
      to2d: pairLink(level, x, y),
      to3d: zControl
        ? {
            link: pairLink(level, x, y, zControl.control.indicator),
            label: $localize`:Link of a Relations row that opens the pair in the 3D correlation tab; CONTROL is the control that changes the pair most@@relations.with.open3d:Open in 3D with ${controlName(zControl.id)}:control:`,
          }
        : null,
      notes: traitNotes(option?.indicator),
      definition: r.definition ? definitionLabel(r.definition) : null,
      copies: copies.map((c) => this.view(c, [])),
    };
  }

  protected notesOf(option: IndicatorOption): string[] {
    return traitNotes(option.indicator);
  }

  protected copiesCount(row: RowView): number {
    return this.visibleRows().copies.get(row.key)?.length ?? 0;
  }

  protected copiesLabel(row: RowView): string {
    return nearCopiesLabel(this.copiesCount(row));
  }

  protected exportCsv(): void {
    const scan = this.scan();
    if (!scan) {
      return;
    }
    const set = this.set();
    const { heads, copies, definition } = this.visibleRows();
    const ordered = [...heads.flatMap((h) => [h, ...(copies.get(h.key) ?? [])]), ...definition];
    const controlIds = set.controls.map((c) => c.id);
    const evidence = this.evidence();
    const header = [
      'dataset',
      'indicator',
      'name',
      'period',
      'category',
      'n',
      'spearman_rho',
      'pearson_r',
      ...controlIds.flatMap((id) => [`partial_rho_${id}`, `verdict_${id}`]),
      'grade',
      'near_copy_of',
      'true_by_definition',
    ];
    const rows = ordered.map((r) => {
      const y = r.prepared.indicator;
      return [
        y.datasetId,
        y.indicatorId,
        this.option(r.key)?.indicator.name ?? r.key,
        y.period,
        y.category,
        r.stats.n,
        r.stats.rho.toFixed(4),
        Number.isFinite(r.stats.r) ? r.stats.r.toFixed(4) : '',
        ...controlIds.flatMap((id) => {
          const p = r.stats.partials.find((q) => q.id === id);
          return p && p.applicable && p.partial !== null
            ? [p.partial.toFixed(4), evidenceControlVerdict(r.stats.rho, p.partial)]
            : ['', p && !p.applicable ? 'not applicable' : ''];
        }),
        evidence.get(r.key)?.grade ?? '',
        r.copyOf ?? '',
        r.definition ?? '',
      ];
    });
    const level = this.level();
    const datasetIds = [
      ...new Set([
        scan.picked.indicator.datasetId,
        ...ordered.map((r) => r.prepared.indicator.datasetId),
      ]),
    ];
    const parts = datasetIds.flatMap((id) => {
      const dataset = this.catalog.dataset(id);
      return dataset
        ? [
            datasetCredit(dataset, this.catalog.sources(dataset.sourceIds), {
              appName: this.appName,
              levels: [level],
              levelName: (l) => this.catalog.levelName(l),
            }),
          ]
        : [];
    });
    const picked = scan.picked.indicator;
    const name = this.pickedName();
    const levelName = lowerFirst(this.levelName());
    const notes = [
      ...this.notes,
      $localize`:CSV note of What goes with…, what the table holds@@relations.with.csv.what:${name}:indicator: (${picked.datasetId}:dataset:/${picked.indicatorId}:id:, ${picked.period}:period:) against every other indicator published for each ${levelName}:level: at its latest period; n is the places with both values (at least 30); spearman_rho on ranks, pearson_r on values; partial_rho_* holds one control; grade is the evidence grade of the checks without the shuffle check; near_copy_of names the row above it with |ρ| at least 0.95; true_by_definition says why a pair is not a finding.`,
      $localize`:CSV note, how the control verdicts are set@@relations.with.csv.verdicts:Control verdicts from the partial ρ given the control: holds (same sign, at least 0.3 and at least half of ρ), weakens (same sign, under 0.3 or under half of ρ, not both), vanishes (under both, or under 0.3 with the opposite sign), flips (opposite sign, at least 0.3). For ρ under 0.3 only half of ρ counts.`,
      this.counts(),
      ...set.controls.map(
        (c) =>
          `${controlName(c.id)}: ${c.control.indicator.datasetId}/${c.control.indicator.indicatorId} (${c.control.indicator.period})`,
      ),
      ...new Set(ordered.flatMap((r) => traitNotes(this.option(r.key)?.indicator))),
      ...creditLines(credits(parts, this.appName)),
    ];
    downloadCsv(`relations-${picked.indicatorId}-${level}.csv`, header, rows, notes);
  }

  protected rowLabel(row: RowView): string {
    const name = row.name;
    return $localize`:Accessible name of the button that opens a Relations row's checks; NAME is the indicator@@relations.with.openRow:Checks of ${name}:name:`;
  }
}
