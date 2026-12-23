import { inject, Injectable, signal, untracked } from '@angular/core';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { formatPeriod, formatUtcDate } from '../../core/i18n/format';
import { overlayTimeProblems } from './overlays/overlay-link';
import { hiddenKindProblems } from '../../shared/map/overlay-kinds';
import { valueViewNotice } from '../../shared/url/value-view-url';
import { GodsEyeArea } from './area/gods-eye-area.service';
import { GodsEyeBasemap } from './gods-eye-basemap.service';
import { GodsEyeLayerChoice } from './gods-eye-layer-choice.service';
import { GodsEyeLink } from './gods-eye-link.service';
import { GodsEyeLiveLayers } from './gods-eye-live-layers.service';
import { GodsEyeOverlays } from './gods-eye-overlays.service';
import { GodsEyePanels } from './gods-eye-panels.service';
import { GodsEyePlace } from './gods-eye-place.service';
import { GodsEyeSceneState } from './gods-eye-scene-state.service';
import { GodsEyeUrl } from './gods-eye-url.service';
import { GodsEyeValues } from './gods-eye-values.service';
import { NO_LAYER, parseMeasureRefs, parseView } from './map-url-state';
import { GodsEyePins } from './pins/gods-eye-pins.service';
import { parseClockDate, parseClockTime } from './timetable/timetable-clock';
import { TimetableClock } from './timetable/timetable-clock.service';
import { GodsEyeStop } from './transit/stop/gods-eye-stop.service';
import { GodsEyeTrip } from './trip/gods-eye-trip.service';

/** A value from the opening link, quoted in a notice. */
const quoted = (text: string): string =>
  $localize`:A value from the page's link, quoted in a notice@@godsEye.link.quoted:“${text}:text:”`;

/**
 * Parts of the opening link of God's Eye that could not be used, judged once everything it names has loaded and
 * before the page rewrites the URL, so every fallback (unknown layer, period, place, overlay…) is said in words
 * instead of silently replaced.
 */
@Injectable()
export class GodsEyeLinkNotices {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly link = inject(GodsEyeLink);
  private readonly panels = inject(GodsEyePanels);
  private readonly place = inject(GodsEyePlace);
  private readonly choice = inject(GodsEyeLayerChoice);
  private readonly values = inject(GodsEyeValues);
  private readonly basemap = inject(GodsEyeBasemap);
  private readonly overlays = inject(GodsEyeOverlays);
  private readonly scenes = inject(GodsEyeSceneState);
  private readonly url = inject(GodsEyeUrl);
  private readonly area = inject(GodsEyeArea);
  private readonly live = inject(GodsEyeLiveLayers);
  private readonly pins = inject(GodsEyePins);
  private readonly clock = inject(TimetableClock);
  private readonly trip = inject(GodsEyeTrip);
  private readonly stop = inject(GodsEyeStop);

  readonly linkNotices = signal<readonly string[]>([]);
  private readonly linkChecked = signal(false);
  /** The opening link's date of the scheduled clock, until the timetable (loaded on first need) has judged it. */
  private readonly clockDate = signal<string | null>(null);

  dismissNotices(): void {
    this.linkNotices.set([]);
  }

  /** Another link has landed (a step of a story): its parts are judged as the opening link's are. */
  judgeAgain(): void {
    this.linkNotices.set([]);
    this.linkChecked.set(false);
  }

  /** Judges the opening link once its data has loaded, before the URL is rewritten (run in an effect). */
  checkOnce(): void {
    if (this.linkChecked() || !this.url.ready()) {
      return;
    }
    this.linkChecked.set(true);
    this.clockDate.set(untracked(() => parseClockDate(this.link.query.tdate())));
    this.say(untracked(() => this.checkLink()));
  }

  /**
   * Says once that the timetable does not cover the opening link's date, which the clock then moves to its nearest day
   * (run in an effect). The file may load long after the page, with the trains, the transit or a place's departures.
   */
  checkClockDate(): void {
    const asked = this.clockDate();
    const timetable = this.clock.timetable();
    const shown = this.clock.date();
    if (!asked || !timetable || !shown) {
      return;
    }
    this.clockDate.set(null);
    // A date the reader chose meanwhile is no longer the link's.
    if (untracked(this.clock.chosenDate) === asked && shown !== asked) {
      this.say([
        $localize`:Link notice; the timetable of the scheduled trains and transit does not cover the date from the link; from and to are the days it is valid@@timetable.link.dateOutside:The timetable does not cover ${formatUtcDate(asked)}:date: (it is valid ${formatUtcDate(timetable.validFrom)}:from: – ${formatUtcDate(timetable.validTo)}:to:); the scheduled clock shows ${formatUtcDate(shown)}:shown:.`,
      ]);
    }
  }

  /** Says what the link asked of the trip by train or of a city stop and their files do not have (run in an effect). */
  checkTripAndStop(): void {
    for (const notice of [this.trip.linkNotice, this.stop.linkNotice]) {
      const text = notice();
      if (text) {
        notice.set(null);
        this.say([text]);
      }
    }
  }

  private say(notices: readonly string[]): void {
    if (notices.length > 0) {
      this.linkNotices.update((said) => [...said, ...notices]);
      this.panels.panelOpen.set(true);
    }
  }

  /** Compares the link's parameters with what the page resolved from them. */
  private checkLink(): string[] {
    const q = this.link.query;
    const notices: string[] = [];
    const layer = q.layer();
    const option = this.choice.option();
    if (layer && layer !== NO_LAYER && this.choice.layerKey() !== layer) {
      const shown =
        option?.indicator.name ??
        $localize`:What the map shows instead of an unknown layer from the link@@godsEye.link.noLayer:no layer`;
      notices.push(
        $localize`:Link notice; the layer from the link is unknown@@godsEye.link.badLayer:${quoted(layer)}:layer: is not a layer of this map; showing ${shown}:shown:.`,
      );
    }
    const period = q.period();
    const shownPeriod = this.values.selectedPeriod();
    if (
      period &&
      option &&
      (!layer || this.choice.layerKey() === layer) &&
      period !== shownPeriod
    ) {
      notices.push(
        shownPeriod
          ? $localize`:Link notice; the layer has no values for the period from the link@@godsEye.link.badPeriod:${option.indicator.name}:indicator: has no values for ${quoted(period)}:period:; showing ${formatPeriod(shownPeriod)}:shown:.`
          : $localize`:Link notice; the layer has no values for the period from the link, nor for any other@@godsEye.link.badPeriodNone:${option.indicator.name}:indicator: has no values for ${quoted(period)}:period:.`,
      );
    }
    const compare = q.compare();
    if (compare && compare !== NO_LAYER && this.choice.compareKey() !== compare) {
      notices.push(
        $localize`:Link notice; the second indicator from the link cannot be compared@@godsEye.link.badCompare:${quoted(compare)}:compare: cannot be compared with this layer; showing the layer alone.`,
      );
    }
    const place = q.place();
    // A former id (ADR-0023) opens its place; the URL is rewritten to the current id.
    if (place && this.place.selectedId() !== this.geography.currentId(place)) {
      notices.push(
        $localize`:Link notice; the place from the link is unknown@@godsEye.link.badPlace:${quoted(place)}:place: is not a place on this map.`,
      );
    }
    const basemap = q.basemap();
    if (basemap && this.basemap.basemapId() !== basemap) {
      const shown =
        this.basemap.basemapOption()?.label ??
        $localize`:What the map shows instead of an unknown basemap from the link, when there is none@@godsEye.link.noBasemap:none`;
      notices.push(
        $localize`:Link notice; the basemap from the link is unknown@@godsEye.link.badBasemap:${quoted(basemap)}:basemap: is not a basemap; showing ${shown}:shown:.`,
      );
    }
    const borders = q.borders();
    if (borders && borders !== '0' && borders !== '1') {
      notices.push(
        $localize`:Link notice; the borders parameter of the link is not 0 or 1@@godsEye.link.badBorders:${quoted(borders)}:borders: is not a borders setting (0 or 1); borders are shown.`,
      );
    }
    const table = q.table();
    if (table && table !== '1') {
      notices.push(
        $localize`:Link notice; the table parameter of the link is not 1@@godsEye.link.badTable:${quoted(table)}:table: is not a table setting (1); showing the map.`,
      );
    }
    const opacity = q.opacity();
    if (opacity && Number(opacity) !== this.basemap.fillOpacity()) {
      // The numbers are the link's own syntax (0.2, 0.85), so they stay machine-formatted.
      notices.push(
        $localize`:Link notice; the opacity parameter of the link (numbers as written in a link) is out of range@@mapUx.link.badOpacity:${quoted(opacity)}:opacity: is not an opacity between 0.1 and 1; using ${this.basemap.fillOpacity()}:used:.`,
      );
    }
    const view = q.view();
    if (view && !parseView(view)) {
      notices.push(
        $localize`:Link notice; the view parameter of the link is not "longitude,latitude,zoom"@@godsEye.link.badView:${quoted(view)}:view: is not a map view (longitude,latitude,zoom); showing the whole map.`,
      );
    }
    const active = new Set(this.overlays.activeOverlayIds());
    for (const id of new Set((q.overlays() ?? '').split(',').filter((o) => o))) {
      if (!active.has(id)) {
        notices.push(
          $localize`:Link notice; an overlay from the link is unknown@@godsEye.link.badOverlay:${quoted(id)}:overlay: is not an overlay of this map; left out.`,
        );
      }
    }
    const measures = this.overlays.overlayMeasures();
    for (const [overlay, property] of parseMeasureRefs(q.measures())) {
      if (!active.has(overlay) || measures.get(overlay) !== property) {
        notices.push(
          $localize`:Link notice; an overlay measure from the link is unknown@@godsEye.link.badMeasure:${quoted(`${overlay}:${property}`)}:measure: is not a measure of an overlay shown; left out.`,
        );
      }
    }
    const scene = q.scene();
    if (scene && !this.scenes.activeScene()) {
      notices.push(
        $localize`:Link notice; the scene from the link is unknown@@scenes.godsEye.badScene:${quoted(scene)}:scene: is not a scene of this map; showing the layers of the link.`,
      );
    }
    // An otime= year the overlay does not cover is shown as its latest, and said (wave 15: never a silent fallback).
    for (const problem of overlayTimeProblems(q.otime(), this.catalog.overlays())) {
      notices.push(
        problem.kind === 'year'
          ? $localize`:Link notice; the overlay shown one year at a time does not cover the year from the link; e.g. "Fire detections has no year 1850 (it covers 2001–2025); showing 2025."@@overlayPick.link.badYear:${problem.overlay.title}:overlay: has no year ${problem.year}:year: (it covers ${problem.overlay.period}:period:); showing ${problem.shown}:shown:.`
          : $localize`:Link notice; a part of the overlay years in the link is not an overlay shown one year at a time and a year@@overlayPick.link.badPart:${quoted(problem.text)}:part: is not an overlay shown one year at a time with one of its years; ignored.`,
      );
    }
    const shown = this.catalog.overlays().filter((o) => active.has(o.id));
    for (const part of hiddenKindProblems(q.ohide(), shown)) {
      notices.push(
        $localize`:Link notice; a kind of map feature the link switches off is not in the legend of a layer shown@@overlayKinds.link.badKind:${quoted(part)}:part: is not a kind of feature of a layer shown; ignored.`,
      );
    }
    const feature = q.feature();
    if (feature && !this.overlays.selectedFeature()) {
      notices.push(
        $localize`:Link notice; the selected feature from the link is unknown@@godsEye.link.badFeature:${quoted(feature)}:feature: is not a feature of an overlay shown on this map.`,
      );
    }
    // Wave C (ADR-0075, agent C1): an area that is not a circle or a polygon is left out.
    const area = this.area.linkProblem();
    if (area) {
      notices.push(
        $localize`:Link notice; the area from the link is not a circle or a polygon@@area.link.badArea:${quoted(area)}:area: is not an area (a circle c:longitude,latitude,radius km or a polygon p:longitude latitude;… of 3 to 50 corners); no area is drawn.`,
      );
    }
    notices.push(...this.checkLiveAndClock());
    for (const pin of this.pins.linkProblems()) {
      notices.push(
        $localize`:Link notice; a pin of the watch list from the link is unknown, or one too many@@pins.link.badPin:${quoted(pin)}:pin: is not a place or a map feature that can be pinned here, or the watch list is full; left out.`,
      );
    }
    const values = option
      ? valueViewNotice(
          { values: q.values(), from: q.from(), pop: q.pop() },
          this.values.shownView(),
          this.values.viewOptions(),
          option.indicator.name,
        )
      : null;
    return values ? [...notices, values] : notices;
  }

  /** The live layers and their window, the switches of the scheduled trains and transit, and the clock they share. */
  private checkLiveAndClock(): string[] {
    const q = this.link.query;
    const notices: string[] = [];
    const on = new Set(this.live.liveIds());
    for (const id of new Set((q.live() ?? '').split(',').filter((l) => l))) {
      if (!on.has(id)) {
        notices.push(
          $localize`:Link notice; a live layer from the link is unknown, or its feed cannot be read@@live.link.badLayer:${quoted(id)}:layer: is not a live layer this map can show; left out.`,
        );
      }
    }
    const window = q.lwin();
    // The layers on say which windows there are; with none on, the window waits for any of them.
    const layers = this.live.liveLayers();
    const asked = layers.filter((l) => on.has(l.id));
    if (window && !(asked.length ? asked : layers).some((l) => l.windows?.includes(window))) {
      notices.push(
        $localize`:Link notice; the time window of the live layers in the link is unknown@@live.link.badWindow:${quoted(window)}:window: is not a time window of the live layers; each shows its usual one.`,
      );
    }
    const trains = q.trains();
    if (trains && trains !== '1') {
      notices.push(
        $localize`:Link notice; the trains parameter of the link is not 1@@timetable.link.badTrains:${quoted(trains)}:trains: is not a setting of the scheduled trains (1); they are off.`,
      );
    }
    const transit = q.transit();
    if (transit && transit !== '1') {
      notices.push(
        $localize`:Link notice; the transit parameter of the link is not 1@@transit.link.badTransit:${quoted(transit)}:transit: is not a setting of the scheduled city transit (1); it is off.`,
      );
    }
    const reach = q.reach();
    if (reach && reach !== '1') {
      notices.push(
        $localize`:Link notice; the reach parameter of the link is not 1@@station.link.badReach:${quoted(reach)}:reach: is not a setting of the stations reached by train (1); they are off.`,
      );
    }
    const date = q.tdate();
    if (date && !parseClockDate(date)) {
      notices.push(
        $localize`:Link notice; the date of the scheduled clock in the link is not a date; year-month-day is how a link writes it@@timetable.link.badDate:${quoted(date)}:date: is not a date (year-month-day); the scheduled clock starts from today.`,
      );
    }
    const time = q.ttime();
    if (time && parseClockTime(time) === null) {
      notices.push(
        $localize`:Link notice; the time of the scheduled clock in the link is not a time; 0930 is how a link writes half past nine@@timetable.link.badTime:${quoted(time)}:time: is not a time of day (such as 0930); the scheduled clock starts from now.`,
      );
    }
    return notices;
  }
}
