import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { PinRef } from './pins/gods-eye-pins.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { take } from 'rxjs';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { OverlayCollection, OverlayInfo } from '../../interfaces/catalog';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { ContentStore } from '../../core/stores/content-store.service';
import { featureNamer, MAP_GAPS_VIEW } from '../../core/stores/country-content';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { credits, downloadCredits, overlayCredit } from '../../core/data/download-credits';
import { downloadText } from '../../shared/export/export';
import { drawOrder, pickedCardFeature } from '../../shared/map/line-layer';
import { hasKind, kindOf, parseHiddenKinds } from '../../shared/map/overlay-kinds';
import {
  drawsFile,
  overlayYear,
  overlayYears,
  parseOverlayTimes,
} from '../../shared/map/overlay-time';
import {
  MapFeatureLayer,
  MapFeaturePick,
  MapFeatureRef,
} from '../../shared/map/choropleth-map/choropleth-map.component';
import { GodsEyeLink } from './gods-eye-link.service';
import { parseFeatureRef, parseMeasureRefs } from './map-url-state';
import {
  allKindsBut,
  keptById,
  OverlayEntry,
  overlayEntry,
  overlayFeatureLayer,
  OverlayState,
} from './overlay-entry';

/**
 * The map overlays of God's Eye (stations, events, areas; ADR-0013): which are on (`overlays=`), their files (fetched
 * the first time one is switched on; a tiled one is read tile by tile, ADR-0016, except while it shows the one year its
 * file holds), the measure each is coloured by
 * (`measures=`), the year shown of an overlay by year (`otime=`, ADR-0045), the kinds switched off in its legend
 * (`ohide=`), the layers drawn, the selected feature
 * (`feature=`) and its card, and the whole layer's download.
 */
@Injectable()
export class GodsEyeOverlays {
  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly destroyRef = inject(DestroyRef);
  private readonly appName = inject(APP_CONFIG).appName;
  private readonly link = inject(GodsEyeLink);

  readonly activeOverlayIds = linkedSignal({
    source: () => ({
      link: { overlays: this.link.query.overlays() },
      deps: new Set(this.catalog.overlays().map((o) => o.id)),
    }),
    computation: this.link.writes.follow<
      { overlays: string | undefined },
      ReadonlySet<string>,
      readonly string[]
    >(
      ({ overlays }, known) => [
        ...new Set((overlays ?? '').split(',').filter((id) => known.has(id))),
      ],
      (previous, known) => previous.filter((id) => known.has(id)),
    ),
  });
  /** Overlay files by id, fetched the first time an overlay is drawn from its file, and kept. */
  private readonly publishedFiles = signal<ReadonlyMap<string, OverlayState>>(new Map());
  /** A file with the country's words for features without a name of their own. */
  readonly named = computed(() => featureNamer(this.content.view(MAP_GAPS_VIEW)));
  private readonly overlayFiles = computed<ReadonlyMap<string, OverlayState>>(() => {
    const named = this.named();
    return new Map(
      [...this.publishedFiles()].map(([id, state]) => [
        id,
        typeof state === 'object' ? named(state) : state,
      ]),
    );
  });
  /** Overlays whose tiles could not be read. */
  private readonly failedTiles = signal<ReadonlySet<string>>(new Set());
  /** Overlay id → numeric property it is coloured by (only declared measures). */
  readonly overlayMeasures = linkedSignal({
    source: () => ({
      link: { measures: this.link.query.measures() },
      deps: new Map(this.catalog.overlays().map((o) => [o.id, o.style.measures ?? []])),
    }),
    computation: this.link.writes.follow<
      { measures: string | undefined },
      ReadonlyMap<string, readonly string[]>,
      ReadonlyMap<string, string>
    >(
      ({ measures }, declared) =>
        new Map(
          [...parseMeasureRefs(measures)].filter(([overlay, property]) =>
            declared.get(overlay)?.includes(property),
          ),
        ),
    ),
  });

  /** Overlay id → the year asked for (link or panel); the year shown falls back to the latest (`overlayYear`). */
  private readonly overlayTimes = linkedSignal({
    source: () => ({ link: { otime: this.link.query.otime() }, deps: null }),
    computation: this.link.writes.follow<
      { otime: string | undefined },
      null,
      ReadonlyMap<string, string>
    >(({ otime }) => parseOverlayTimes(otime)),
  });

  /** Overlay id → its kinds switched off in the legend (only the categories it has, and '' for none). */
  private readonly overlayKinds = linkedSignal({
    source: () => ({
      link: { ohide: this.link.query.ohide() },
      deps: new Map(this.catalog.overlays().map((o) => [o.id, o])),
    }),
    computation: this.link.writes.follow<
      { ohide: string | undefined },
      ReadonlyMap<string, OverlayInfo>,
      ReadonlyMap<string, readonly string[]>
    >(
      ({ ohide }, known) =>
        new Map(
          [...parseHiddenKinds(ohide)].flatMap(([id, values]) => {
            const info = known.get(id);
            const own = info ? values.filter((value) => hasKind(info, value)) : [];
            return own.length > 0 ? [[id, own] as const] : [];
          }),
        ),
    ),
  });

  private readonly keptEntry = keptById<OverlayEntry>();
  private readonly keptLayer = keptById<MapFeatureLayer>();
  /** Every overlay as the panel shows it; an entry stays the same object until something of its own changes. */
  readonly overlayEntries = computed<OverlayEntry[]>(() => {
    const all = this.catalog.overlays();
    const active = this.activeOverlayIds();
    const files = this.overlayFiles();
    const failed = this.failedTiles();
    const chosen = this.overlayMeasures();
    const times = this.overlayTimes();
    const kinds = this.overlayKinds();
    return all.map((info) => {
      const on = active.includes(info.id);
      const file = files.get(info.id);
      const tilesFailed = failed.has(info.id);
      const measureId = chosen.get(info.id);
      const yearAsked = times.get(info.id);
      const hidden = kinds.get(info.id);
      return this.keptEntry(
        info.id,
        [info, all, on, file, tilesFailed, measureId, yearAsked, hidden],
        () =>
          overlayEntry(info, { all, active: on, file, tilesFailed, measureId, yearAsked, hidden }),
      );
    });
  });

  /**
   * Active overlays drawn on the map: areas first, then points, each group in catalog order. A tiled overlay is drawn
   * from its PMTiles archive (ADR-0016), or from its GeoJSON file for the one year the file holds: one map layer under
   * one id, so never both.
   */
  readonly overlayLayers = computed<MapFeatureLayer[]>(() =>
    this.overlayEntries()
      .filter(
        (e) => e.active && e.state !== 'failed' && (e.fromTiles || typeof e.state === 'object'),
      )
      .sort((a, b) => drawOrder(a.info.geometry) - drawOrder(b.info.geometry))
      .map((e) =>
        // An entry is new with the catalog, so its sources need no input of their own.
        this.keptLayer(e.info.id, [e], () =>
          overlayFeatureLayer(
            e,
            e.fromTiles && e.info.tiles
              ? {
                  url: new URL(this.dataSource.artifactUrl(e.info.tiles.path), document.baseURI)
                    .href,
                  layer: e.info.tiles.layer,
                }
              : (e.state as OverlayCollection),
            (ids) => this.catalog.sources(ids),
          ),
        ),
      ),
  );

  readonly selectedFeature = linkedSignal({
    source: () => ({
      link: { feature: this.link.query.feature() },
      deps: this.activeOverlayIds(),
    }),
    computation: this.link.writes.follow<
      { feature: string | undefined },
      readonly string[],
      MapFeatureRef | null
    >(
      ({ feature }, active) => {
        const ref = parseFeatureRef(feature);
        return ref && active.includes(ref.layerId) ? ref : null;
      },
      (previous, active) => (previous && active.includes(previous.layerId) ? previous : null),
    ),
  });
  /** The last feature picked on the map with the properties it was drawn with (a tiled layer has no file loaded). */
  private readonly pickedFeature = signal<MapFeaturePick | null>(null);
  /** The selection whose year was shown (`showSelectedYear`). */
  private yearShownFor: string | null = null;
  readonly selectedFeatureCard = computed(() => {
    const ref = this.selectedFeature();
    const entry = this.overlayEntries().find((e) => e.info.id === ref?.layerId);
    const picked = this.pickedFeature();
    // The file when it is loaded (also while another year is drawn from tiles), else what the map drew.
    const feature =
      (ref ? this.loadedFile(ref.layerId)?.features.find((f) => f.id === ref.featureId) : null) ??
      (picked && picked.layerId === ref?.layerId && picked.featureId === ref.featureId
        ? pickedCardFeature(picked)
        : undefined);
    return ref && entry && feature
      ? {
          overlay: entry.info,
          feature,
          sources: this.catalog.sources(entry.info.sourceIds),
          notes: this.catalog.overlayDetails(entry.info.id)?.notes ?? [],
          // The watch list's reference to it (wave C, ADR-0075).
          pin: { kind: 'feature', layerId: ref.layerId, id: ref.featureId } satisfies PinRef,
        }
      : null;
  });

  /** Overlay whose download failed (its link shows why). */
  readonly overlayDownloadFailed = signal<string | null>(null);

  /** An overlay's file if it was loaded, whatever the layer is drawn from now; null otherwise. */
  loadedFile(id: string): OverlayCollection | null {
    const file = this.overlayFiles().get(id);
    return typeof file === 'object' ? file : null;
  }

  /** Selects a feature picked on the map or chosen in the table (a pick keeps the properties it was drawn with). */
  selectFeature(ref: MapFeatureRef | MapFeaturePick): void {
    if ('properties' in ref) {
      this.pickedFeature.set(ref);
    }
    this.showKindOf(ref);
    this.selectedFeature.set({ layerId: ref.layerId, featureId: ref.featureId });
  }

  /**
   * The map found the selected feature of a tiled layer in its tiles (a `feature=` link): its card can show it now. A
   * pick of the same feature by a click is kept as it is.
   */
  onSelectedFeatureFound(pick: MapFeaturePick): void {
    const ref = this.selectedFeature();
    const picked = this.pickedFeature();
    if (
      ref?.layerId === pick.layerId &&
      ref.featureId === pick.featureId &&
      !(picked?.layerId === pick.layerId && picked.featureId === pick.featureId)
    ) {
      this.pickedFeature.set(pick);
    }
  }

  toggleOverlay(id: string, on: boolean): void {
    const order = this.catalog.overlays().map((o) => o.id);
    this.activeOverlayIds.update((ids) => order.filter((o) => (o === id ? on : ids.includes(o))));
    if (!on) {
      // Switched on again, a layer shows all it has.
      this.hideKinds(id, []);
      if (this.selectedFeature()?.layerId === id) {
        this.selectedFeature.set(null);
      }
    }
  }

  /** A legend entry pressed: its kind of feature drawn or not. */
  setKindShown(entry: OverlayEntry, value: string, shown: boolean): void {
    const others = entry.hidden.filter((v) => v !== value);
    this.hideKinds(entry.info.id, shown ? others : [...others, value]);
  }

  /** Draws one kind of an overlay's features alone. */
  showOnlyKind(entry: OverlayEntry, value: string): void {
    this.hideKinds(entry.info.id, allKindsBut(entry, value));
  }

  showAllKinds(id: string): void {
    this.hideKinds(id, []);
  }

  /** A selected feature the map no longer draws loses its card. */
  private hideKinds(id: string, values: readonly string[]): void {
    this.overlayKinds.update((current) => {
      const next = new Map(current);
      if (values.length > 0) {
        next.set(id, values);
      } else {
        next.delete(id);
      }
      return next;
    });
    const selected = this.selectedFeature();
    const kind = selected?.layerId === id ? this.kindOfFeature(selected) : null;
    if (kind !== null && values.includes(kind)) {
      this.selectedFeature.set(null);
    }
  }

  /** A feature chosen from the search, a pin or a question: its kind is drawn again if it was switched off. */
  private showKindOf(ref: MapFeatureRef): void {
    const kind = this.kindOfFeature(ref);
    const entry = this.overlayEntries().find((e) => e.info.id === ref.layerId);
    if (entry && kind !== null && entry.hidden.includes(kind)) {
      this.setKindShown(entry, kind, true);
    }
  }

  /** The kind of a feature of the loaded file, or of the one picked on the map; null when neither has it. */
  private kindOfFeature(ref: MapFeatureRef): string | null {
    const property = this.catalog.overlays().find((o) => o.id === ref.layerId)?.style.colorBy;
    const feature = this.knownFeature(ref);
    return property && feature ? kindOf(feature, property) : null;
  }

  /** A feature of the loaded file, else the one picked on the map or found in its tiles. */
  private knownFeature(ref: MapFeatureRef) {
    const picked = this.pickedFeature();
    return (
      this.loadedFile(ref.layerId)?.features.find((f) => f.id === ref.featureId) ??
      (picked?.layerId === ref.layerId && picked.featureId === ref.featureId
        ? pickedCardFeature(picked)
        : null)
    );
  }

  /** Shows another year of an overlay by year (ADR-0045). */
  setOverlayYear(overlayId: string, year: string): void {
    this.overlayTimes.update((current) => new Map(current).set(overlayId, year));
  }

  /**
   * Shows the year of a feature selected from the search, a pin or a link, once its file (or its tile) has it: the map
   * draws one year at a time (run in an effect; once per selection).
   */
  showSelectedYear(): void {
    const ref = this.selectedFeature();
    const key = ref && `${ref.layerId}/${ref.featureId}`;
    const year = ref && this.yearOfFeature(ref);
    if (key === this.yearShownFor || (key && !year)) {
      return;
    }
    this.yearShownFor = key;
    const entry = untracked(this.overlayEntries).find((e) => e.info.id === ref?.layerId);
    if (ref && year && entry?.years.includes(year) && entry.year !== year) {
      untracked(() => this.setOverlayYear(ref.layerId, year));
    }
  }

  /** The year of a dated layer's feature (its file's, or the one picked on the map); null when it is not known. */
  private yearOfFeature(ref: MapFeatureRef): string | null {
    const info = this.catalog.overlays().find((o) => o.id === ref.layerId);
    const date = info?.time ? this.knownFeature(ref)?.properties[info.time.property] : null;
    return typeof date === 'string' ? date.slice(0, 4) : null;
  }

  /** Colours an overlay by one of its measures, or by its categories when `propertyId` is empty. */
  setOverlayMeasure(overlayId: string, propertyId: string): void {
    this.overlayMeasures.update((current) => {
      const next = new Map(current);
      if (propertyId) {
        next.set(overlayId, propertyId);
      } else {
        next.delete(overlayId);
      }
      return next;
    });
  }

  /** An overlay whose tiles (or drawn file) the map could not read: shown as failed in the panel, like a failed file. */
  onFeatureLayerFailed(id: string): void {
    if (this.overlayEntries().find((e) => e.info.id === id)?.fromTiles) {
      this.failedTiles.update((ids) => (ids.has(id) ? ids : new Set(ids).add(id)));
    } else if (this.overlayFiles().get(id) !== 'failed') {
      this.setOverlayFile(id, 'failed');
    }
  }

  /** A feature's card shows its layer's notes, which are in the catalog's details (ADR-0044): loaded on first need. */
  loadCardNotes(): void {
    if (this.selectedFeature()) {
      this.catalog.loadDetails();
    }
  }

  /**
   * Fetches each overlay file the first time the layer is drawn from it (run in an effect); a failure is shown in the
   * panel, or the tiles are drawn. Tiled overlays are read tile by tile by the map instead, except for their file's year.
   */
  fetchActiveFiles(): void {
    const times = this.overlayTimes();
    const drawn = new Set(
      this.catalog
        .overlays()
        .filter((o) => drawsFile(o, overlayYear(overlayYears(o), times.get(o.id))))
        .map((o) => o.id),
    );
    const ids = this.activeOverlayIds().filter((id) => drawn.has(id));
    const files = untracked(this.publishedFiles);
    for (const id of ids.filter((i) => !files.has(i))) {
      this.fetchFile(id);
    }
  }

  /** Fetches an overlay's file on request, on the map or not; one that failed is tried again. */
  loadFile(id: string): void {
    const file = this.publishedFiles().get(id);
    if (file === undefined || file === 'failed') {
      this.fetchFile(id);
    }
  }

  private fetchFile(id: string): void {
    this.setOverlayFile(id, 'loading');
    this.dataSource
      .overlay(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => this.setOverlayFile(id, data),
        error: () => this.setOverlayFile(id, 'failed'),
      });
  }

  /**
   * The overlay's published GeoJSON, offered as a download (ODbL 4.6 for OSM layers, ADR-0018): the whole layer, or only
   * a part or an overview of a tiled one ({@link partialFileNote}).
   */
  overlayDownloadUrl(info: OverlayInfo): string {
    return this.dataSource.artifactUrl(info.path);
  }

  /**
   * Downloads that file with its sources, licences and disclaimer as top-level members (RFC 7946 foreign
   * members): the file's own (ADR-0025, 2026-12-04 amendment) or the app's in the page's language (`downloadCredits`).
   * The link's own URL (the published file, with its English credits) stays for "save link as".
   */
  downloadOverlay(event: Event, info: OverlayInfo): void {
    event.preventDefault();
    this.overlayDownloadFailed.set(null);
    this.dataSource
      .overlay(info.id)
      .pipe(take(1))
      .subscribe({
        next: (collection) => {
          const credited = credits(
            [overlayCredit(info, this.catalog.sources(info.sourceIds))],
            this.appName,
          );
          const file = {
            type: 'FeatureCollection',
            ...downloadCredits(collection, credited),
            features: collection.features,
          };
          downloadText(`${info.id}.geojson`, JSON.stringify(file), 'application/geo+json');
        },
        error: () => this.overlayDownloadFailed.set(info.id),
      });
  }

  private setOverlayFile(id: string, state: OverlayState): void {
    this.publishedFiles.update((files) => new Map(files).set(id, state));
  }
}
