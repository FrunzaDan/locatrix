import { FeaturedIndicators, IndicatorRef, OverlayCollection } from '../../interfaces/catalog';
import {
  ContentAxis,
  ContentExamplesArtifact,
  ContentFigure,
  ContentIndicator,
  ContentText,
  ContentView,
  CountryContentArtifact,
  TabExample,
} from '../../interfaces/content';
import { GeoLevel } from '../../interfaces/geography';
import {
  ClustersTemplate,
  CORRELATION_THEMES,
  CorrelationTemplate,
  CorrelationTemplateAxis,
  CorrelationTheme,
  DashboardContent,
  DistancesTemplate,
  GapsTemplate,
  GroupsTemplate,
  KeyEvent,
  RelationsTemplate,
  StandoutsTemplate,
} from '../config/country-content.constants';
import { isIconName } from '../config/icons.constants';
import { SOURCE_LANGUAGE } from '../i18n/locale';

// Pure functions from the published country content (ADR-0063) to what the pages read: every text in one language,
// the shapes the dashboard, the correlation gallery and the Groups and Gaps tabs already use. The examples come one file per
// language with plain texts (ADR-0065); the dashboard's texts are per language code.

/** A published text in `language`, English when it has none (the build checks every catalog language is there). */
export function contentText(text: ContentText, language: string): string {
  return text[language] ?? text[SOURCE_LANGUAGE] ?? '';
}

/** A written view (ADR-0104) with its words in one language. */
export interface WrittenView {
  readonly figures: readonly WrittenFigure[];
  /** The view's own words by key; '' for a key the country gives none for. */
  readonly text: (key: string) => string;
}

export interface WrittenFigure extends Omit<ContentFigure, 'label' | 'texts'> {
  readonly label: string | null;
  /** Its words by key; '' for a key it has none for. */
  readonly text: (key: string) => string;
}

/** The view `id` of the country's content in `language`; undefined where the country has none: it is not shown then. */
export function writtenView(
  content: CountryContentArtifact | undefined,
  id: string,
  language: string,
): WrittenView | undefined {
  const view = content?.views?.find((v) => v.id === id);
  const words = (texts: ContentView['texts']) => (key: string) =>
    texts?.[key] ? contentText(texts[key], language) : '';
  return view
    ? {
        text: words(view.texts),
        figures: view.figures.map(({ label, texts, ...figure }) => ({
          ...figure,
          label: label ? contentText(label, language) : null,
          text: words(texts),
        })),
      }
    : undefined;
}

/** The view on what the map layers lack: known gaps, and words for features without a name. */
export const MAP_GAPS_VIEW = 'map-gaps';

/**
 * Gives the features of a layer the words of `view` for a name it has a text for: what the build calls a feature its
 * source leaves unnamed ("Unnamed pharmacy") is the same in every language of the published file. A file without such
 * names stays the same object; the same file always gives the same object.
 */
export function featureNamer(
  view: WrittenView | undefined,
): (file: OverlayCollection) => OverlayCollection {
  const done = new WeakMap<OverlayCollection, OverlayCollection>();
  return (file) => {
    const before = done.get(file);
    if (before || !view) {
      return before ?? file;
    }
    let changed = false;
    const features = file.features.map((f) => {
      const { name } = f.properties;
      const words = typeof name === 'string' ? view.text(name) : '';
      if (!words || words === name) {
        return f;
      }
      changed = true;
      return { ...f, properties: { ...f.properties, name: words } };
    });
    const named = changed ? { ...file, features } : file;
    done.set(file, named);
    return named;
  };
}

/** Level id → its word in `language` ("Județe"). */
export function levelWords(
  words: CountryContentArtifact['levelPlurals'] | undefined,
  language: string,
): Readonly<Partial<Record<GeoLevel, string>>> {
  return Object.fromEntries(
    Object.entries(words ?? {}).flatMap(([level, text]) =>
      text ? [[level, contentText(text, language)]] : [],
    ),
  );
}

/** The key events in `language`, oldest first (ADR-0093); an icon the app does not know shows the generic event icon. */
export function keyEvents(
  content: CountryContentArtifact | undefined,
  language: string,
): KeyEvent[] {
  return [...(content?.events ?? [])]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => ({
      id: e.id,
      date: e.date,
      label: contentText(e.label, language),
      icon: isIconName(e.icon) ? e.icon : 'event',
      sourceName: e.sourceName,
      sourceUrl: e.sourceUrl,
    }));
}

/** The dashboard's tiles and rankings in `language`; an icon the app does not know shows the generic chart icon. */
export function dashboardContent(
  content: CountryContentArtifact,
  language: string,
): DashboardContent {
  const coverage = levelWords(content.coverageLabels, language);
  return {
    kpis: content.kpis.map((k) => ({
      ref: { datasetId: k.ref.datasetId, indicatorId: k.ref.indicatorId },
      label: contentText(k.label, language),
      icon: isIconName(k.icon) ? k.icon : 'show_chart',
      lag: k.lag,
    })),
    rankings: content.rankings.map((r) => ({
      ref: { datasetId: r.ref.datasetId, indicatorId: r.ref.indicatorId },
      title: contentText(r.title, language),
      mode: r.mode,
      ...(r.lag === undefined ? {} : { lag: r.lag }),
    })),
    ...(Object.keys(coverage).length > 0 ? { coverageLabels: coverage } : {}),
  };
}

/**
 * The headline indicators of a dashboard in the shape every picker and the place page read (`CatalogStore.featured()`,
 * ADR-0065): the tiles as KPIs, then the rankings, in order.
 */
export function featuredOf(dashboard: DashboardContent): FeaturedIndicators {
  return {
    kpis: dashboard.kpis.map(({ ref, label, lag }) => ({ ...ref, label, lag })),
    rankings: dashboard.rankings.map(({ ref, title, mode, lag }) => ({
      ...ref,
      title,
      mode,
      ...(lag === undefined ? {} : { lag }),
    })),
  };
}

function axis(a: ContentAxis): CorrelationTemplateAxis {
  return { ref: { datasetId: a.ref.datasetId, indicatorId: a.ref.indicatorId }, period: a.period };
}

/** A correlation example's axis, with its computed value when it has one (ADR-0092). */
function correlationAxis(a: ContentAxis): CorrelationTemplateAxis {
  const c = a.combine;
  return {
    ...axis(a),
    ...(c
      ? {
          combine: {
            op: c.op,
            with: { datasetId: c.with.datasetId, indicatorId: c.with.indicatorId },
            ...(c.period ? { period: c.period } : {}),
          },
        }
      : {}),
  };
}

function theme(id: string | undefined): CorrelationTheme | undefined {
  return CORRELATION_THEMES.find((t) => t === id);
}

/** The correlation examples of one language's file, in gallery order. */
export function correlationTemplates(examples: ContentExamplesArtifact): CorrelationTemplate[] {
  return examples.correlations.map((e) => {
    const t = theme(e.theme);
    return {
      id: e.id,
      ...(t ? { theme: t } : {}),
      title: e.title,
      question: e.question,
      x: correlationAxis(e.x),
      y: correlationAxis(e.y),
      ...(e.z ? { z: correlationAxis(e.z) } : {}),
      ...(e.yFrom ? { yFrom: e.yFrom } : {}),
      ...(e.xFrom ? { xFrom: e.xFrom } : {}),
      ...(e.line ? { line: e.line } : {}),
      level: e.level,
      lookFor: e.lookFor,
      ...(e.caveats ? { caveats: [...e.caveats] } : {}),
    };
  });
}

/** The Groups examples of one language's file; `by: 'indicator'` becomes the indicator itself, as the tab reads it. */
export function groupsTemplates(examples: ContentExamplesArtifact): GroupsTemplate[] {
  return examples.groups.flatMap((e) => {
    const by = e.by === 'indicator' ? (e.byIndicator ? axis(e.byIndicator) : null) : e.by;
    if (!by) {
      return [];
    }
    return [
      {
        id: e.id,
        title: e.title,
        question: e.question,
        indicator: axis(e.indicator),
        level: e.level,
        by,
        ...(e.perInhabitant ? { perInhabitant: true } : {}),
        ...(e.within ? { within: true } : {}),
        lookFor: e.lookFor,
        ...(e.caveats ? { caveats: [...e.caveats] } : {}),
      },
    ];
  });
}

/**
 * The Gaps examples of one language's file (wave 21). `gaps` is an additive optional member of contract v4 (ADR-0070):
 * a file without it (data built before it, a country without them) has none.
 */
export function gapsTemplates(examples: ContentExamplesArtifact): GapsTemplate[] {
  return (examples.gaps ?? []).map((e) => {
    const t = theme(e.theme);
    return {
      id: e.id,
      title: e.title,
      question: e.question,
      indicator: { datasetId: e.indicator.datasetId, indicatorId: e.indicator.indicatorId },
      level: e.level,
      lookFor: e.lookFor,
      ...(t ? { theme: t } : {}),
      ...(e.measure ? { measure: e.measure } : {}),
      ...(e.period ? { period: e.period } : {}),
      ...(e.catchUp ? { catchUp: true } : {}),
      ...(e.catchUp && e.from ? { from: e.from } : {}),
      ...(e.catchUp && e.change ? { change: e.change } : {}),
      ...(e.caveats ? { caveats: [...e.caveats] } : {}),
    };
  });
}

function tabTemplate(e: TabExample): ClustersTemplate {
  return { ...exampleWords(e), level: e.level };
}

function exampleWords(e: Omit<TabExample, 'level'>): Omit<ClustersTemplate, 'level' | 'period'> {
  const t = theme(e.theme);
  return {
    id: e.id,
    title: e.title,
    question: e.question,
    indicator: indicatorRef(e.indicator),
    lookFor: e.lookFor,
    ...(t ? { theme: t } : {}),
    ...(e.caveats ? { caveats: [...e.caveats] } : {}),
  };
}

function indicatorRef(i: ContentIndicator): IndicatorRef {
  return { datasetId: i.datasetId, indicatorId: i.indicatorId };
}

/** The Neighbours examples of one language's file (ADR-0145); a file without them has none. */
export function clustersTemplates(examples: ContentExamplesArtifact): ClustersTemplate[] {
  return (examples.clusters ?? []).map((e) => ({
    ...tabTemplate(e),
    ...(e.period ? { period: e.period } : {}),
  }));
}

/** The Stand-outs examples of one language's file (ADR-0145). */
export function standoutsTemplates(examples: ContentExamplesArtifact): StandoutsTemplate[] {
  return (examples.standouts ?? []).map((e) => ({
    ...tabTemplate(e),
    ...(e.direction ? { direction: e.direction } : {}),
  }));
}

/** The Relations examples of one language's file (ADR-0145). */
export function relationsTemplates(examples: ContentExamplesArtifact): RelationsTemplate[] {
  return (examples.relations ?? []).map((e) => ({
    ...tabTemplate(e),
    mode: e.mode,
    ...(e.others ? { others: e.others.map(indicatorRef) } : {}),
    ...(e.categories ? { categories: [...e.categories] } : {}),
  }));
}

/** The Distance examples of one language's file (ADR-0146). */
export function distancesTemplates(examples: ContentExamplesArtifact): DistancesTemplate[] {
  return (examples.distances ?? []).map((e) => ({
    ...exampleWords(e),
    ...(e.period ? { period: e.period } : {}),
    ...(e.from ? { from: e.from } : {}),
    ...(e.show ? { show: e.show } : {}),
  }));
}
