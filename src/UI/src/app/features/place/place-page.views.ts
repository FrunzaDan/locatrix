import { IconName } from '../../core/config/icons.constants';
import { SourceInfo } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { ChildPlace } from './place-children-table.component';
import { DatasetView, RowView } from './place-dataset.component';

/** The view models of the place page's sections: what its template shows, already in words. */

/** A section of values (ADR-0047 top-level category) as the page shows it. */
export interface SectionView {
  readonly id: string;
  readonly name: string;
  readonly notes: readonly string[];
  /** The sources of every value in the section, each once. */
  readonly sources: readonly SourceInfo[];
  readonly datasets: readonly DatasetView[];
  readonly children: readonly {
    readonly id: string;
    readonly name: string;
    readonly datasets: readonly DatasetView[];
  }[];
}

/** One side of a two-source check on the place page. */
export interface CheckSideView {
  readonly dataset: string;
  readonly datasetId: string;
  readonly indicators: string;
  readonly value: string;
  readonly period: string;
  readonly sources: readonly SourceInfo[];
}

/** A two-source check that lists the place (ADR-0042). */
export interface CheckView {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly a: CheckSideView;
  readonly b: CheckSideView;
  readonly found: readonly string[];
}

export interface StandOutView {
  readonly view: RowView;
  readonly text: string;
  readonly icon: IconName | null;
  readonly tone: string;
}

export interface ChildGroup {
  readonly level: GeoLevel;
  readonly caption: string;
  readonly noun: string;
  readonly places: readonly ChildPlace[];
}
