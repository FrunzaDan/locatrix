import { computed, inject, Injectable, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { IndicatorRef, indicatorKey } from '../../interfaces/catalog';
import { KnowledgeConcept } from '../../interfaces/knowledge';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { appLanguage } from '../../core/i18n/locale';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { contentText } from '../../core/stores/country-content';
import { valueOf } from '../../core/stores/resource-value';
import { connectionsOf, KnownIndicator, knowledgeIndex } from './connections';

/** A question of a theme with its concept, in the build's language. */
export interface ThemeStep {
  readonly concept: KnowledgeConcept;
  readonly name: string;
  readonly ask: string;
  /** Said where the place has no figure, when the app withholds some (ADR-0102); absent: no source publishes one. */
  readonly none?: string;
}

export interface Theme {
  readonly id: string;
  readonly icon: string;
  readonly title: string;
  readonly question: string;
  readonly steps: readonly ThemeStep[];
}

/**
 * The country's knowledge file (ADR-0100): its concepts and themes. Read once and only when a view asks ({@link load});
 * a country without a knowledge file has none, and the views then show nothing of it. The search box is on every page and
 * uses this service, so it reads this one file; the patterns of `links.json` are in `ConnectionsService`.
 */
@Injectable({ providedIn: 'root' })
export class KnowledgeService {
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly catalog = inject(CatalogStore);
  private readonly countryCode = inject(APP_CONFIG).defaultCountry;

  private readonly wanted = signal(false);
  /** Whether the catalog names a knowledge file. */
  readonly published = computed(() => !!this.catalog.country()?.knowledge);
  private readonly file = rxResource({
    params: () => (this.wanted() && this.published() ? this.countryCode : undefined),
    stream: ({ params }) => this.dataSource.knowledge(params),
  });

  readonly loading = this.file.isLoading;
  readonly failed = computed(() => !!this.file.error());

  /** The file joined once; without the patterns. */
  readonly index = computed(() => {
    const artifact = valueOf(this.file);
    return artifact ? knowledgeIndex(artifact, undefined) : undefined;
  });

  /** The themes in the build's language; a step whose concept the file does not hold is left out. */
  readonly themes = computed<readonly Theme[]>(() => {
    const index = this.index();
    return (index?.artifact.themes ?? []).map((t) => ({
      id: t.id,
      icon: t.icon,
      title: this.text(t.title),
      question: this.text(t.question),
      steps: t.steps.flatMap((s) => {
        const concept = index?.concepts.get(s.concept);
        return concept
          ? [
              {
                concept,
                name: this.text(concept.name),
                ask: this.text(s.ask),
                ...(s.none ? { none: this.text(s.none) } : {}),
              },
            ]
          : [];
      }),
    }));
  });

  /** Reads the file, once. */
  load(): void {
    this.wanted.set(true);
  }

  retry(): void {
    if (this.file.error()) {
      this.file.reload();
    }
  }

  concept(ref: IndicatorRef): KnowledgeConcept | undefined {
    return this.index()?.conceptOf.get(indicatorKey(ref));
  }

  private readonly knownIndicators = computed(
    () =>
      new Map<string, KnownIndicator>(
        this.catalog
          .indicatorOptions()
          .map((o) => [o.key, { indicator: o.indicator, sourceIds: o.dataset.sourceIds }] as const),
      ),
  );
  /** An indicator of the catalog, as the joins need it. */
  known(key: string): KnownIndicator | undefined {
    return this.knownIndicators().get(key);
  }

  /**
   * Whether the file itself connects the indicator to another at `level`, so a page can offer the connections without
   * reading the patterns.
   */
  isConnected(ref: IndicatorRef, level: string): boolean {
    const index = this.index();
    return (
      !!index && connectionsOf(index, indicatorKey(ref), (key) => this.known(key), level).length > 0
    );
  }

  text(text: Readonly<Record<string, string>>): string {
    return contentText(text, appLanguage());
  }
}
