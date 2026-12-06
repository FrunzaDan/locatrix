import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatTooltip } from '@angular/material/tooltip';
import { SourceInfo } from '../../../interfaces/catalog';
import { datasetLink, sourceLink } from '../../url/app-links';
import { IconComponent } from '../icon/icon.component';

/**
 * "Source: INS TEMPO-Online · Dataset": the sources of a value, indicator, chart or table, next to it (UX wave,
 * 2026-12-05: every value shows where it comes from). Each source's name links to its entry on the About page
 * (`#source-<id>`: publisher, licence, link out) and shows its attribution and licence on hover and focus; with a
 * `datasetId` a last link opens the dataset's page (at the indicator, with `indicatorId`). The licence lines a source
 * requires are still printed by `lx-source-attribution` where a page shows its data; the chip is the short form.
 */
@Component({
  selector: 'lx-source-chip',
  imports: [RouterLink, MatTooltip, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './source-chip.component.html',
  styleUrl: './source-chip.component.scss',
  host: { '[class.compact]': 'compact()' },
})
export class SourceChipComponent {
  readonly sources = input.required<readonly SourceInfo[]>();
  /** The dataset the value belongs to: adds a link to its page. */
  readonly datasetId = input<string | null | undefined>(null);
  /** With `datasetId`: the dataset page opens at this indicator. */
  readonly indicatorId = input<string | null | undefined>(null);
  /**
   * One short line where room is tight (under a KPI tile, in a map panel): the icon, the first source's name (every
   * source's attribution in its tooltip) and "+N" for the others, which the dataset page lists.
   */
  readonly compact = input(false);

  protected readonly links = computed(() =>
    this.sources().map((s) => ({
      source: s,
      link: sourceLink(s.id),
      tooltip: `${s.attribution} · ${s.licence.name}`,
    })),
  );
  /** The sources named on the line: all, or only the first when compact (its tooltip then names every one). */
  protected readonly shown = computed(() => {
    const links = this.links();
    if (!this.compact() || links.length < 2) {
      return links;
    }
    return [{ ...links[0], tooltip: links.map((l) => l.tooltip).join('\n') }];
  });
  /** How many sources the compact line leaves out; 0 when it names them all. */
  protected readonly more = computed(() => this.links().length - this.shown().length);
  protected readonly dataset = computed(() => {
    const id = this.datasetId();
    return id ? datasetLink(id, this.indicatorId()) : null;
  });
}
