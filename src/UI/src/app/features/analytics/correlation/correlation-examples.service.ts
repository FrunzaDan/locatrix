import { computed, inject, Injectable, linkedSignal, PendingTasks, untracked } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import {
  availableTemplates,
  isTemplate3d,
  matchingTemplate,
  templateQueryParams,
  ViewCombine,
} from './correlation-templates';
import { isSensitive } from '../../../shared/indicators/indicator-traits';
import { CorrelationTemplate } from '../../../core/config/country-content.constants';
import { CORRELATION_THEME_LABELS, OTHER_THEME_LABEL } from './correlation-themes';
import {
  filterGallery,
  OTHER_THEME,
  searchTerms,
  stepFrom,
  surprisePick,
  themeCounts,
  ThemeFilter,
} from './correlation-gallery';
import { indicatorIcon } from '../../../shared/indicators/topic-icons';
import { CorrelationGalleryMemory, GalleryExample } from './correlation-gallery.component';
import { noPositionText, positionText } from './gallery-texts';
import { AXIS_NAMES } from './correlation-model';
import { CorrelationSelection } from './correlation-selection.service';
import { CorrelationData } from './correlation-data.service';

/** An example of the tab with its template. */
export type PanelExample = GalleryExample & { readonly template: CorrelationTemplate };

/**
 * The correlation panel's example questions (`ContentStore.correlationTemplates`, ADR-0063): the gallery's cards, its theme and
 * search (kept across the 2D and 3D tabs), stepping through the cases, and the example the view matches (whose notes are
 * shown, and whose `line` makes a "same thing, two sources" chart). Provided by `lx-correlation-panel`.
 */
@Injectable()
export class CorrelationExamples {
  private readonly catalog = inject(CatalogStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly pendingTasks = inject(PendingTasks);
  private readonly selection = inject(CorrelationSelection);
  private readonly data = inject(CorrelationData);

  /** The country's example questions (`content/<CC>.examples.json`), loaded with the panel; none until they arrive. */
  private readonly content = inject(ContentStore);
  private readonly templates = this.content.correlationTemplates;

  constructor() {
    this.content.loadExamples();
  }
  /** Example questions of this tab (with a third indicator in 3D) the catalog can show, as gallery cards. */
  readonly examples = computed<PanelExample[]>(() =>
    availableTemplates(
      (this.templates() ?? []).filter((t) => isTemplate3d(t) === this.selection.is3d()),
      this.catalog.datasets(),
      this.selection.comparableLevels(),
    ).map((template) => this.galleryExample(template)),
  );

  /** One example as a card: its texts, indicators, datasets, level and theme to search, and its badges. */
  private galleryExample(template: CorrelationTemplate): PanelExample {
    const axes = [
      { letter: AXIS_NAMES.x, option: this.catalog.indicatorOption(template.x.ref) },
      { letter: AXIS_NAMES.y, option: this.catalog.indicatorOption(template.y.ref) },
      ...(template.z
        ? [{ letter: AXIS_NAMES.z, option: this.catalog.indicatorOption(template.z.ref) }]
        : []),
    ];
    const levelLabel = this.catalog.levelPlural(template.level);
    return {
      template,
      id: template.id,
      title: template.title,
      question: template.question,
      theme: template.theme ?? OTHER_THEME,
      themeLabel: template.theme ? CORRELATION_THEME_LABELS[template.theme] : OTHER_THEME_LABEL,
      searchable: [
        ...axes.flatMap(({ option }) =>
          option ? [option.indicator.name, option.dataset.title] : [],
        ),
        levelLabel,
      ],
      // An example shows published values of its own periods: a % change or a lag of the current view is dropped.
      params: { ...NO_COMPUTED_VALUES, ...templateQueryParams(template) },
      levelLabel,
      axes: axes.map(({ letter, option }) => ({
        letter,
        name: option?.indicator.name ?? '',
        icon: indicatorIcon(option?.indicator.id, option?.dataset.category, option?.dataset.id),
      })),
      badges: {
        threeD: !!template.z,
        change: !!template.yFrom || !!template.xFrom,
        twoSources: template.line === 'identity',
        sensitive: axes.some(({ option }) => isSensitive(option?.indicator)),
      },
    };
  }

  // ---- Examples gallery and stepping through the cases (analytics wave) ----

  /**
   * The gallery's theme filter and search; the stepper steps through the same list. Kept across the 2D and 3D tabs
   * (UX wave 2, {@link CorrelationGalleryMemory}), so a switch keeps the list where it was.
   */
  private readonly galleryMemory = inject(CorrelationGalleryMemory);
  readonly galleryQuery = this.galleryMemory.query;
  readonly galleryTerms = computed(() => searchTerms(this.galleryQuery()));
  readonly galleryThemes = computed(() => themeCounts(this.examples()));
  /** The chosen theme, or all when this tab has no example of it (chosen on the other tab). */
  readonly galleryTheme = computed<ThemeFilter>(() => {
    const theme = this.galleryMemory.theme();
    return theme === null || this.galleryThemes().some((t) => t.id === theme) ? theme : null;
  });
  readonly shownExamples = computed(() =>
    filterGallery(this.examples(), this.galleryTheme(), this.galleryTerms()),
  );
  setGalleryTheme(theme: ThemeFilter): void {
    this.galleryMemory.theme.set(theme);
  }
  /**
   * The example the link asks for, read from the link itself: known as soon as a card or a step is taken, before its
   * observations load, so the card, the position and the case's box answer at once.
   */
  private readonly requestedTemplate = computed(() => {
    const p = this.selection.params;
    const combine = (op?: string, w?: string, period?: string): ViewCombine | null =>
      op && w ? { op, with: w, period: period ?? null } : null;
    return p.zfrom() || p.lag()
      ? null
      : matchingTemplate(
          this.examples().map((e) => e.template),
          {
            x: p.x() ?? null,
            xPeriod: p.xperiod() ?? null,
            y: p.y() ?? null,
            yPeriod: p.yperiod() ?? null,
            level: p.level() ?? null,
            z: p.z() ?? null,
            zPeriod: p.zperiod() ?? null,
          },
          {
            xFrom: p.xfrom() ?? null,
            yFrom: p.yfrom() ?? null,
            x: combine(p.xop(), p.xwith(), p.xwithperiod()),
            y: combine(p.yop(), p.ywith(), p.ywithperiod()),
            z: combine(p.zop(), p.zwith(), p.zwithperiod()),
          },
        );
  });
  /**
   * The example just picked, shown at once while its link is applied after the next paint (so the click's frame only
   * marks the card, moves the case's box and says the position; the heavy work follows). Cleared by the link.
   */
  private readonly pendingId = linkedSignal<CorrelationTemplate | null, string | null>({
    source: this.requestedTemplate,
    computation: () => null,
  });
  /** The example shown: the one just picked, the resolved view's, or while the next one loads the one asked for. */
  readonly caseTemplate = computed<CorrelationTemplate | null>(() => {
    const pending = this.pendingId();
    const picked = pending ? this.examples().find((e) => e.id === pending)?.template : undefined;
    return (
      picked ?? (this.data.loading() ? this.requestedTemplate() : this.activeTemplate()) ?? null
    );
  });
  readonly currentId = computed(() => this.caseTemplate()?.id ?? null);
  readonly previousExample = computed(() => stepFrom(this.shownExamples(), this.currentId(), -1));
  readonly nextExample = computed(() => stepFrom(this.shownExamples(), this.currentId(), 1));
  readonly canSurprise = computed(() =>
    this.shownExamples().some((e) => e.id !== this.currentId()),
  );
  /** "Example 3 of 12 in Health", or how many there are when the view is none of them; said politely. */
  readonly stepperText = computed(() => {
    const list = this.shownExamples();
    const theme = this.galleryTheme();
    const label =
      theme === null ? null : (this.galleryThemes().find((t) => t.id === theme)?.label ?? null);
    const at = list.findIndex((e) => e.id === this.currentId());
    return at >= 0 ? positionText(at + 1, list.length, label) : noPositionText(list.length, label);
  });
  /**
   * The case's box moves in the direction of travel: down the list (next) it leaves upwards and the new one rises from
   * below; up the list the other way. From the examples' order, whatever opened it (card, key, step, surprise, back).
   */
  readonly caseTravel = linkedSignal<
    CorrelationTemplate | null,
    { readonly template: CorrelationTemplate | null; readonly back: boolean }
  >({
    source: this.caseTemplate,
    computation: (template, previous) => {
      const before = previous?.value.template ?? null;
      if (!before || !template || before === template) {
        return { template, back: previous?.value.back ?? false };
      }
      const order = untracked(() => this.examples().map((e) => e.template));
      return { template, back: order.indexOf(template) < order.indexOf(before) };
    },
  });
  readonly caseList = computed(() => {
    const t = this.caseTravel().template;
    return t ? [t] : [];
  });

  /**
   * Opens an example (a card, a step, a key on a card, a surprise): marked at once, then its parameters merged into the
   * link after the next paint, so the click shows its result in its own frame and the loading and drawing come after.
   */
  openExample(example: GalleryExample | null): void {
    if (!example) {
      return;
    }
    this.pendingId.set(example.id);
    const done = this.pendingTasks.add();
    afterPaint(() => {
      this.router
        .navigate([], {
          relativeTo: this.route,
          queryParams: example.params,
          queryParamsHandling: 'merge',
          replaceUrl: true,
        })
        .finally(done);
    });
  }

  surprise(): void {
    this.openExample(surprisePick(this.shownExamples(), this.currentId()));
  }
  /** The example whose axes, periods and level are all the current ones (also when opened from a shared link). */
  readonly activeTemplate = computed(() => {
    const s = this.selection;
    const combine = (key: 'x' | 'y' | 'z'): ViewCombine | null => {
      const c = s.axisCombine(key).active();
      return c ? { op: c.op, with: c.b.key, period: c.bPeriod } : null;
    };
    return s.zChange() || s.lagOn()
      ? undefined
      : matchingTemplate(
          this.examples().map((e) => e.template),
          {
            x: s.xKey(),
            xPeriod: s.xPeriod() ?? null,
            y: s.yKey(),
            yPeriod: s.yPeriod() ?? null,
            level: s.chosenLevel(),
            z: s.zKey(),
            zPeriod: s.zPeriod() ?? null,
          },
          {
            xFrom: s.xChange()?.from ?? null,
            yFrom: s.yChange()?.from ?? null,
            x: combine('x'),
            y: combine('y'),
            z: combine('z'),
          },
        );
  });

  /** The view is a "same thing, two sources" example: the 45° line and the reading of agreement replace the trend. */
  readonly identity = computed(() => this.activeTemplate()?.line === 'identity');
}

/** Query parameters an example link clears: values computed from two periods or two indicators, and the lag. */
const NO_COMPUTED_VALUES = {
  xfrom: null,
  yfrom: null,
  zfrom: null,
  lag: null,
  xop: null,
  xwith: null,
  xwithperiod: null,
  yop: null,
  ywith: null,
  ywithperiod: null,
  zop: null,
  zwith: null,
  zwithperiod: null,
} as const;

/** Runs `work` once the browser has painted the next frame (at once where there are no frames, as in tests). */
function afterPaint(work: () => void): void {
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => setTimeout(work));
  } else {
    setTimeout(work);
  }
}
