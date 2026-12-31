import { computed, inject, Injectable, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { APP_CONFIG } from '../config/app-config.constants';
import {
  ClustersTemplate,
  CorrelationTemplate,
  DistancesTemplate,
  GapsTemplate,
  GroupsTemplate,
  RelationsTemplate,
  StandoutsTemplate,
} from '../config/country-content.constants';
import { LocatrixDataSource } from '../data/data-source.service';
import { nameCompare } from '../i18n/collation';
import { appLanguage } from '../i18n/locale';
import { valueOf } from './resource-value';
import {
  clustersTemplates,
  correlationTemplates,
  dashboardContent,
  distancesTemplates,
  gapsTemplates,
  groupsTemplates,
  keyEvents,
  levelWords,
  relationsTemplates,
  standoutsTemplates,
  writtenView,
  WrittenView,
} from './country-content';

/**
 * The active country's content as the build publishes it (ADR-0063), in the build's language: the dashboard's tiles
 * and rankings (the headline indicators, read through `CatalogStore.featured()`, ADR-0065), the plurals of the levels
 * and the coverage words, the order of place names (`content/<CC>.json`, small, read on start), and the example
 * questions of Analytics in the build's language only (`content/<CC>.examples.<language>.json`, English where the
 * content names none of that language; idle until a tab asks with {@link loadExamples}). Nothing here names a dataset:
 * every id comes from the published file. Where no content is published, the pages fall back
 * to the catalog's words, feature no headline indicators and offer no examples.
 */
@Injectable({ providedIn: 'root' })
export class ContentStore {
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly countryCode = inject(APP_CONFIG).defaultCountry;

  readonly resource = rxResource({ stream: () => this.dataSource.content(this.countryCode) });
  private readonly content = computed(() => valueOf(this.resource));
  /** Whether the content has arrived or failed (a page that features it waits for this). */
  readonly settled = computed(() => !this.resource.isLoading());

  /** Level id → its plural in the build's language ("Județe"); empty until loaded or where none is published. */
  readonly levelPlurals = computed(() => levelWords(this.content()?.levelPlurals, appLanguage()));
  /** What the dashboard features; undefined until loaded or where none is published. */
  readonly dashboard = computed(() => {
    const content = this.content();
    return content ? dashboardContent(content, appLanguage()) : undefined;
  });
  /** The country's key events in the build's language, oldest first (ADR-0093); empty until loaded or where none are published. */
  readonly events = computed(() => keyEvents(this.content(), appLanguage()));
  /**
   * What a written view of the app is filled with in this country (ADR-0104), in the build's language; undefined until
   * the content arrives and where the country has no such view: the view is not shown then.
   */
  view(id: string): WrittenView | undefined {
    return writtenView(this.content(), id, appLanguage());
  }
  /** Compares place names in the country's order ("Ș" after "S"); the default order until the content arrives. */
  readonly byName = computed(() => nameCompare(this.content()?.collation));

  private readonly examplesWanted = signal(false);
  readonly examplesResource = rxResource({
    params: () => (this.examplesWanted() ? this.countryCode : undefined),
    stream: ({ params }) => this.dataSource.contentExamples(params, appLanguage()),
  });
  private readonly examples = computed(() => valueOf(this.examplesResource));
  /** The correlation examples; undefined until loaded, empty where none are published. */
  readonly correlationTemplates = computed<readonly CorrelationTemplate[] | undefined>(() => {
    const examples = this.examples();
    return examples
      ? correlationTemplates(examples)
      : this.examplesResource.error()
        ? []
        : undefined;
  });
  /** The Groups examples; undefined until loaded, empty where none are published. */
  readonly groupsTemplates = computed<readonly GroupsTemplate[] | undefined>(() => {
    const examples = this.examples();
    return examples ? groupsTemplates(examples) : this.examplesResource.error() ? [] : undefined;
  });

  /** The Gaps examples (wave 21, ADR-0070); undefined until loaded, empty where none are published. */
  readonly gapsTemplates = computed<readonly GapsTemplate[] | undefined>(() => {
    const examples = this.examples();
    return examples ? gapsTemplates(examples) : this.examplesResource.error() ? [] : undefined;
  });

  /** The Neighbours, Stand-outs and Relations examples (ADR-0145); undefined until loaded, empty where none are published. */
  readonly clustersTemplates = computed<readonly ClustersTemplate[] | undefined>(() => {
    const examples = this.examples();
    return examples ? clustersTemplates(examples) : this.examplesResource.error() ? [] : undefined;
  });
  readonly standoutsTemplates = computed<readonly StandoutsTemplate[] | undefined>(() => {
    const examples = this.examples();
    return examples ? standoutsTemplates(examples) : this.examplesResource.error() ? [] : undefined;
  });
  readonly relationsTemplates = computed<readonly RelationsTemplate[] | undefined>(() => {
    const examples = this.examples();
    return examples ? relationsTemplates(examples) : this.examplesResource.error() ? [] : undefined;
  });

  /** The Distance examples (ADR-0146); undefined until loaded, empty where none are published. */
  readonly distancesTemplates = computed<readonly DistancesTemplate[] | undefined>(() => {
    const examples = this.examples();
    return examples ? distancesTemplates(examples) : this.examplesResource.error() ? [] : undefined;
  });

  /** Loads the example questions once (every Analytics tab with examples calls it). */
  loadExamples(): void {
    this.examplesWanted.set(true);
  }
}
