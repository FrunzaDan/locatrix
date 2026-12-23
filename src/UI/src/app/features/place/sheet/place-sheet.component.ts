import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { dataDisclaimer } from '../../../core/data/download-credits';
import { formatNumber, formatPeriod, formatValue } from '../../../core/i18n/format';
import { WrittenView } from '../../../core/stores/country-content';
import { joinPlaceNames, PlaceNames } from '../../../shared/geography/place-names';
import { hereItems } from '../overview/here/here-items';
import { creditText, moreRows, sourcesUsed, Used } from './one-page';
import { closeInSize } from '../close-in-size';
import { COUNTED, PlaceWords } from './place-words';
import { yearsText } from './sheet-sentences';

/**
 * One page about a place, for paper (view `one-page`, ADR-0104): sentences, then the numbers behind them. It is built only
 * while the browser prints, from the place's own file and what the page has already loaded: it asks for nothing.
 */
@Component({
  selector: 'lx-place-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './place-sheet.component.html',
  styleUrl: './place-sheet.component.scss',
})
export class PlaceSheetComponent extends PlaceWords {
  private readonly names = inject(PlaceNames);
  protected readonly appName = inject(APP_CONFIG).appName;
  protected readonly disclaimer = dataDisclaimer(this.appName);
  protected readonly number = formatNumber;
  protected readonly period = formatPeriod;
  protected readonly yearsText = yearsText;

  /** "County: Sibiu", "Development region: Centru": the places around this one, nearest first, without the country. */
  protected readonly where = computed(() => {
    const place = this.place();
    const country = this.geography.country()?.id;
    const parent = this.geography.entity(place.parentId);
    const ids = [parent?.id, ...(place.memberOf ?? []), ...(parent?.memberOf ?? [])];
    return [...new Set(ids)]
      .flatMap((id) => (id && id !== country ? (this.geography.entity(id) ?? []) : []))
      .map((e) => ({ id: e.id, level: this.catalog.levelName(e.level), name: e.name }));
  });

  protected readonly bars = computed(() => {
    const years = this.people()?.years ?? [];
    const first = years[0]?.year ?? 0;
    const top = Math.max(...years.map((y) => y.value), 1);
    return {
      width: Math.max((years.at(-1)?.year ?? 0) - first + 1, 1),
      items: years.map((y) => ({ x: y.year - first, height: (100 * y.value) / top, ...y })),
    };
  });

  protected readonly here = computed(() =>
    this.isFinest()
      ? hereItems(this.content.view('what-is-here'), this.file(), this.datasets())
      : [],
  );
  /** Births and deaths are rows only where they are no sentence. */
  protected readonly more = computed(() => this.rows(...(this.birthsDeaths() ? [] : COUNTED)));

  private rows(...groups: string[]) {
    return moreRows(this.view(), ['more', ...groups], this.file(), this.datasets());
  }

  /** The places that share a border, by name. */
  protected readonly neighbours = computed(() =>
    joinPlaceNames(
      this.file()
        .neighbours.map((id) => this.names.name(id))
        .sort(this.content.byName()),
    ),
  );
  /** The places of a similar size it is ranked among; none where they run from a town to the largest city. */
  protected readonly similar = computed(() => {
    const band = this.file().peers.band;
    if (!band || this.isCountry() || !closeInSize(band)) {
      return null;
    }
    const places = this.catalog.levelCount(this.place().level, band.count);
    const from = formatNumber(band.from);
    const to = formatValue(band.to, 'persons');
    return $localize`:Printed page of a place, after "Similar size"; PLACES e.g. 635 municipalities, FROM and TO the fewest and the most people, e.g. 2,522 and 3,524 people@@placeSheet.around.similar:${places}:places: with ${from}:from: to ${to}:to: registered`;
  });

  protected readonly sources = computed(() => {
    const budget = this.budget();
    const ids = (view: WrittenView | undefined) => view?.figures[0]?.refs[0]?.datasetId ?? '';
    const used: Used[] = [
      ...[
        this.people(),
        this.ages(),
        ...this.exams().map((e) => e.exam),
        ...this.rows(...COUNTED),
      ].flatMap((part) => (part ? [part.used] : [])),
      ...this.here().map((i) => ({
        datasetId: i.ref.datasetId,
        periods: i.state === 'none' ? [] : [i.period],
      })),
      ...(budget ? [{ datasetId: ids(this.budgetView()), periods: budget.years }] : []),
    ];
    return sourcesUsed(used, this.datasets(), (all) => this.catalog.sources(all)).flatMap(
      ({ sourceId, years }) =>
        this.catalog.sources([sourceId]).map((s) => ({
          id: s.id,
          text: creditText(s, years),
        })),
    );
  });
}
