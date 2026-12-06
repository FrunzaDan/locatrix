import {
  ContentAxis,
  ContentExamplesArtifact,
  ContentText,
  CountryContentArtifact,
} from '../../interfaces/content';
import { GeoLevel } from '../../interfaces/geography';
import {
  CORRELATION_THEMES,
  CorrelationTemplate,
  CorrelationTemplateAxis,
  CorrelationTheme,
  DashboardContent,
  GroupsTemplate,
} from '../config/country-content.constants';
import { ICONS, IconName } from '../config/icons.constants';
import { SOURCE_LANGUAGE } from '../i18n/locale';

// Pure functions from the published country content (ADR-0063) to what the pages read: every text in one language,
// the shapes the dashboard, the correlation gallery and the Groups tab already use.

/** A published text in `language`, English when it has none (the build checks every catalog language is there). */
export function contentText(text: ContentText, language: string): string {
  return text[language] ?? text[SOURCE_LANGUAGE] ?? '';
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
      icon: k.icon in ICONS ? (k.icon as IconName) : 'show_chart',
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

function axis(a: ContentAxis): CorrelationTemplateAxis {
  return { ref: { datasetId: a.ref.datasetId, indicatorId: a.ref.indicatorId }, period: a.period };
}

function theme(id: string | undefined): CorrelationTheme | undefined {
  return CORRELATION_THEMES.find((t) => t === id);
}

/** The correlation examples in `language`, in gallery order. */
export function correlationTemplates(
  examples: ContentExamplesArtifact,
  language: string,
): CorrelationTemplate[] {
  return examples.correlations.map((e) => {
    const t = theme(e.theme);
    return {
      id: e.id,
      ...(t ? { theme: t } : {}),
      title: contentText(e.title, language),
      question: contentText(e.question, language),
      x: axis(e.x),
      y: axis(e.y),
      ...(e.z ? { z: axis(e.z) } : {}),
      ...(e.yFrom ? { yFrom: e.yFrom } : {}),
      ...(e.line ? { line: e.line } : {}),
      level: e.level,
      lookFor: contentText(e.lookFor, language),
      ...(e.caveats ? { caveats: e.caveats.map((c) => contentText(c, language)) } : {}),
    };
  });
}

/** The Groups examples in `language`; `by: 'indicator'` becomes the indicator itself, as the tab reads it. */
export function groupsTemplates(
  examples: ContentExamplesArtifact,
  language: string,
): GroupsTemplate[] {
  return examples.groups.flatMap((e) => {
    const by = e.by === 'indicator' ? (e.byIndicator ? axis(e.byIndicator) : null) : e.by;
    if (!by) {
      return [];
    }
    return [
      {
        id: e.id,
        title: contentText(e.title, language),
        question: contentText(e.question, language),
        indicator: axis(e.indicator),
        level: e.level,
        by,
        ...(e.perInhabitant ? { perInhabitant: true } : {}),
        ...(e.within ? { within: true } : {}),
        lookFor: contentText(e.lookFor, language),
        ...(e.caveats ? { caveats: e.caveats.map((c) => contentText(c, language)) } : {}),
      },
    ];
  });
}
