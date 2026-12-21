import { computed, inject, Injectable } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, map, of } from 'rxjs';
import { DatasetInfo } from '../../interfaces/catalog';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { ObservationStore } from '../../shared/analytics/observation-store.service';
import { PlaceStore } from '../../core/stores/place-store.service';
import { bandRankWords } from '../../shared/analytics/distribution';
import { formatValue } from '../../core/i18n/format';
import { ObservationIndex } from '../../shared/analytics/observation-index';
import { placeFileGaps, placeFileGroup } from '../../shared/analytics/place-file-profile';
import { placeProfile } from '../../shared/analytics/place-profile';
import { valueOf } from '../../core/stores/resource-value';
import { DossierGroup } from './dossier/place-dossier.component';
import { GodsEyeBoundaries } from './gods-eye-boundaries.service';
import { GodsEyeLayerChoice } from './gods-eye-layer-choice.service';
import { GodsEyePlace } from './gods-eye-place.service';
import { GodsEyeValues } from './gods-eye-values.service';
import { rankDirection } from '../../shared/indicators/indicator-traits';

/**
 * The selected place's dossier on God's Eye: everything the datasets say about it, from its place file (ADR-0037,
 * `shared/analytics/place-file-profile.ts`) where the file can say, else from the datasets loaded for it (map period ≠ latest,
 * another version); ranks among places of a similar size; the datasets that failed; the map's computed value.
 */
@Injectable()
export class GodsEyeDossier {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly places = inject(PlaceStore);
  private readonly place = inject(GodsEyePlace);
  private readonly choice = inject(GodsEyeLayerChoice);
  private readonly boundaries = inject(GodsEyeBoundaries);
  private readonly values = inject(GodsEyeValues);

  /** Datasets published at the selected place's level: everything that can describe it. */
  private readonly profileDatasets = computed<readonly DatasetInfo[]>(() => {
    const level = this.place.selectedEntity()?.level;
    return level ? this.catalog.datasets().filter((d) => d.geoLevels.includes(level)) : [];
  });

  /** The period the dossier shows for an indicator: the map's for the indicator on the map. */
  private readonly preferredPeriod = computed(() => {
    const option = this.choice.option();
    const period = this.values.selectedPeriod();
    return (datasetId: string, indicatorId: string): string | undefined =>
      option?.dataset.id === datasetId && option.indicator.id === indicatorId ? period : undefined;
  });

  /**
   * The selected place's file (ADR-0037): every dataset's values and latest ranks in one small download. Null when the
   * catalog lists no place files for the level; the dossier then loads the datasets.
   */
  private readonly placeFileRequest = computed(
    () => {
      const entity = this.place.selectedEntity();
      return entity ? { level: entity.level, id: entity.id } : undefined;
    },
    { equal: (a, b) => a?.id === b?.id && a?.level === b?.level },
  );
  private readonly placeFile = rxResource({
    params: () => this.placeFileRequest(),
    stream: ({ params }) => this.places.place(params.level, params.id),
  });

  /**
   * The datasets to load once a place is selected: every one without a place file, else only those the file cannot
   * give (the map's period for the mapped indicator when it is not the place's latest, or a dataset of another
   * version). A dataset that fails is reported, not dropped silently. Of a dataset published per year only the years
   * holding the place's latest values are loaded, plus the map's year when it is the layer's dataset (ADR-0009
   * amendment).
   */
  private readonly profileRequest = computed(
    () => {
      const entity = this.place.selectedEntity();
      const file = valueOf(this.placeFile);
      if (!entity || file === undefined) {
        return undefined;
      }
      const layer = this.values.indexRequest();
      const datasets = file
        ? placeFileGaps({
            file,
            datasets: this.profileDatasets(),
            preferredPeriod: this.preferredPeriod(),
          })
        : this.profileDatasets();
      return {
        placeId: entity.id,
        level: entity.level,
        datasets: datasets.map((d) => ({
          id: d.id,
          periods: layer?.datasetId === d.id && layer.years ? layer.years : [],
        })),
      };
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  private readonly profileIndexes = rxResource({
    params: () => this.profileRequest(),
    stream: ({ params }) =>
      params.datasets.length === 0
        ? of([])
        : forkJoin(
            params.datasets.map(({ id, periods }) =>
              this.observations.forPlace(id, params.placeId, params.level, periods).pipe(
                map((index): readonly [string, ObservationIndex | null] => [id, index]),
                catchError(() => of([id, null] as const)),
              ),
            ),
          ),
  });
  readonly dossierLoading = computed(
    () => this.placeFile.isLoading() || this.profileIndexes.isLoading(),
  );

  readonly dossierGroups = computed<DossierGroup[]>(() => {
    const entity = this.place.selectedEntity();
    const loaded = valueOf(this.profileIndexes) ?? [];
    const file = valueOf(this.placeFile);
    if (!entity || file === undefined) {
      return [];
    }
    const indexes = new Map<string, ObservationIndex>();
    for (const [id, index] of loaded) {
      if (index) {
        indexes.set(id, index);
      }
    }
    const preferredPeriod = this.preferredPeriod();
    const fromObservations = (datasets: readonly DatasetInfo[]) =>
      placeProfile({
        placeId: entity.id,
        peerIds: new Set(this.geography.atLevel(entity.level).map((e) => e.id)),
        countryId: this.geography.countryCode,
        datasets,
        indexes,
        preferredPeriod,
      });
    // From the place file where it can say, else from the observations loaded for it (`profileRequest`).
    const groups = file
      ? this.profileDatasets().flatMap(
          (d) => placeFileGroup(file, d, preferredPeriod) ?? fromObservations([d]),
        )
      : fromObservations(this.profileDatasets());
    return groups.map((group) => ({
      ...group,
      sources: this.catalog.sources(group.dataset.sourceIds),
    }));
  });

  /**
   * The rank among places of a similar size (`bandRankWords`) of each dossier row the place file gives: the file's
   * dataset version and latest period and value match the row. None without a file (the observations path).
   */
  readonly dossierBandRanks = computed(() => {
    const ranks = new Map<string, string>();
    const file = valueOf(this.placeFile);
    const band = file?.peers.band;
    if (!file || !band) {
      return ranks;
    }
    for (const group of this.dossierGroups()) {
      const entry = file.datasets.find((d) => d.id === group.dataset.id);
      if (!entry || entry.version !== group.dataset.version) {
        continue;
      }
      for (const row of group.rows) {
        const latest = entry.indicators.find((i) => i.id === row.indicator.id)?.latest;
        if (!latest?.bandOf || latest.period !== row.period || latest.value !== row.value) {
          continue;
        }
        const words = bandRankWords(
          latest,
          band,
          rankDirection(row.indicator),
          this.catalog.levelCount(file.level, latest.bandOf),
        );
        if (words) {
          ranks.set(`${group.dataset.id}/${row.indicator.id}`, words);
        }
      }
    }
    return ranks;
  });

  readonly failedDatasets = computed(() => {
    const loaded = valueOf(this.profileIndexes) ?? [];
    const failedIds = new Set(loaded.filter(([, index]) => !index).map(([id]) => id));
    if (this.placeFile.error() || this.profileIndexes.error()) {
      return [
        $localize`:Subject of "… could not be loaded" in the place details when no dataset could be read@@godsEye.dossier.allFailed:The datasets`,
      ];
    }
    return this.profileDatasets()
      .filter((d) => failedIds.has(d.id))
      .map((d) => d.title);
  });

  /**
   * The selected place's value on the map when it is computed (ADR-0030), under the mapped indicator's dossier row,
   * which shows the published value: "% change 2020–2024 (computed): −1.7 % (computed from … in 2020 and … in 2024)".
   */
  readonly dossierNote = computed(() => {
    const viewed = this.values.viewed();
    const id = this.place.selectedId();
    if (!viewed?.computed || !viewed.label || !id || !this.boundaries.fillPlaceIds().has(id)) {
      return null;
    }
    const value = formatValue(viewed.value(id), this.values.unit(), this.values.decimals());
    const more = this.values.flagOf()(id);
    return `${viewed.label}: ${value}${more ? ` (${more})` : ''}`;
  });

  /** The selected place's box, for "Points nearby" (wave 17): the active point layers' loaded points near it. */
  readonly nearbyBox = computed(() => {
    const id = this.place.dossierPlace()?.id;
    return id ? this.boundaries.placeBounds(id) : null;
  });
}
