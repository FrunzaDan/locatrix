import { computed, linkedSignal, Signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { forkJoin, map, Observable, of } from 'rxjs';
import { IndicatorOption } from '../../../interfaces/catalog';
import { PlaceArtifact } from '../../../interfaces/place';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { placeFilesSeries } from '../../../shared/analytics/place-file-profile';
import { valueOf } from '../../../core/stores/resource-value';
import { LineSeries } from '../../../shared/charts/line-chart/line-chart.component';
import { joinPlaceNames } from '../../../shared/geography/place-names';
import { unavailableText } from '../analytics-url-state';

/** What the compared places' data is read from. */
export interface CompareDataDeps {
  readonly option: Signal<IndicatorOption | undefined>;
  readonly selection: () => readonly string[];
  readonly observations: ObservationStore;
  /** A place's file; null when it has none or fails. */
  readonly placeFile: (id: string) => Observable<PlaceArtifact | null>;
  /** The lines the chart draws now. */
  readonly series: () => readonly LineSeries[];
  /** A place's name in a sentence. */
  readonly name: (id: string) => string;
}

/** Reads what the comparison needs, and the loading and error state of it (call in an injection context). */
export function compareData(deps: CompareDataDeps) {
  const outline = rxResource({
    params: () => deps.option()?.dataset.id,
    stream: ({ params }) => deps.observations.outline(params),
  });
  const perYear = computed(() => {
    const read = valueOf(outline);
    return read && read.datasetId === deps.option()?.dataset.id ? read.perYear : undefined;
  });

  /**
   * The compared places' files (ADR-0037), read instead of every year of a dataset published per year: at most
   * `MAX_COMPARED` small files, shared by every indicator. A place without one (no files for its level, or a
   * file that fails) is null and the dataset is read instead.
   */
  const filesRequest = computed(() => (perYear() ? [...deps.selection()] : undefined), {
    equal: (a, b) => a?.join() === b?.join(),
  });
  const placeFiles = rxResource({
    params: () => filesRequest(),
    stream: ({ params }) =>
      params.length === 0
        ? of(new Map<string, PlaceArtifact | null>())
        : forkJoin(
            params.map((id) => deps.placeFile(id).pipe(map((file) => [id, file] as const))),
          ).pipe(map((entries) => new Map(entries))),
  });
  /** The files last loaded, kept while a newly added place's file loads so the chart does not blink. */
  const files = linkedSignal<
    {
      readonly loading: boolean;
      readonly value: ReadonlyMap<string, PlaceArtifact | null> | undefined;
    },
    ReadonlyMap<string, PlaceArtifact | null> | undefined
  >({
    source: () => ({ loading: placeFiles.isLoading(), value: valueOf(placeFiles) }),
    computation: (now, previous) => (now.loading ? previous?.value : now.value),
  });
  /** Each compared place's series from its file; null when the dataset is read instead. */
  const fileSeries = computed(() => {
    const option = deps.option();
    const loaded = files();
    if (!option || !loaded || !perYear()) {
      return null;
    }
    return placeFilesSeries(
      loaded,
      // A place added a moment ago joins once its file is in.
      deps.selection().filter((id) => loaded.has(id)),
      option.dataset,
      option.indicator.id,
    );
  });
  /** Every observation of the dataset: a dataset in one file, or one whose places' files cannot give the series. */
  const readDataset = computed(
    () =>
      perYear() === false ||
      (perYear() === true &&
        !placeFiles.isLoading() &&
        (!!placeFiles.error() || fileSeries() === null)),
  );
  const index = rxResource({
    params: () => (readDataset() ? deps.option()?.dataset.id : undefined),
    stream: ({ params }) => deps.observations.index(params),
  });
  const loadError = computed(() => !!outline.error() || !!index.error());
  const loading = computed(
    () =>
      outline.isLoading() ||
      index.isLoading() ||
      (placeFiles.isLoading() && deps.series().length === 0),
  );

  /** Names the compared places that have no value of the indicator, so no line and no column; null when all have. */
  const withoutValues = computed(() => {
    const fromFiles = fileSeries();
    const datasetId = deps.option()?.dataset.id;
    // A place added a moment ago is not said to have none while its file loads.
    const read = (id: string) =>
      fromFiles ? fromFiles.has(id) : !!datasetId && valueOf(index)?.datasetId === datasetId;
    const drawn = new Set(deps.series().map((s) => s.id));
    const ids = deps.selection().filter((id) => read(id) && !drawn.has(id));
    return ids.length > 0 ? unavailableText(joinPlaceNames(ids.map(deps.name))) : null;
  });

  return { fileSeries, files, index, loadError, loading, withoutValues };
}
