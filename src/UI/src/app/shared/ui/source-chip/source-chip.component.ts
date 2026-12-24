import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatTooltip } from '@angular/material/tooltip';
import { SourceInfo } from '../../../interfaces/catalog';
import { datasetLink, sourceLink } from '../../url/app-links';
import { IconComponent } from '../icon/icon.component';

/** The most sources a full line names; more are folded behind "Sources (3)". */
const MAX_NAMED = 2;

/**
 * "Source: INS TEMPO-Online · Dataset": the sources of a value, indicator, chart or table, next to it (UX wave,
 * 2026-12-05: every value shows where it comes from). Each source's name links to its entry on the About page
 * (`#source-<id>`: publisher, licence, link out) and shows its attribution and licence on hover and focus; with a
 * `datasetId` a last link opens the dataset's page (at the indicator, with `indicatorId`). The licence lines a source
 * requires are still printed by `lx-source-attribution` where a page shows its data; the chip is the short form.
 * Three or more sources are one button, "Sources (16)", that opens their names in place (ADR-0124); print has them all.
 */
@Component({
  selector: 'lx-source-chip',
  imports: [NgTemplateOutlet, RouterLink, MatTooltip, IconComponent],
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
  /** One short line where room is tight (under a KPI tile, in a map panel): the first source's name, the others folded. */
  readonly compact = input(false);

  protected readonly links = computed(() =>
    this.sources().map((s) => ({
      source: s,
      link: sourceLink(s.id),
      tooltip: `${s.attribution} · ${s.licence.name}`,
    })),
  );
  /** The sources always named on the line; the rest are {@link folded}. */
  protected readonly named = computed(() => {
    const links = this.links();
    if (this.compact()) {
      return links.slice(0, 1);
    }
    return links.length > MAX_NAMED ? [] : links;
  });
  protected readonly folded = computed(() => this.links().slice(this.named().length));
  protected readonly foldedNames = computed(() =>
    this.folded()
      .map((l) => l.source.name)
      .join(', '),
  );
  private readonly sourceIds = computed(() =>
    this.sources()
      .map((s) => s.id)
      .join(' '),
  );
  /** Whether the folded names show; other sources fold them again, the same ones in a new list do not. */
  protected readonly open = linkedSignal({ source: this.sourceIds, computation: () => false });
  protected readonly dataset = computed(() => {
    const id = this.datasetId();
    return id ? datasetLink(id, this.indicatorId()) : null;
  });

  /** The line can sit in a row or tile that answers a click itself. */
  protected toggle(event: Event): void {
    event.stopPropagation();
    this.open.update((open) => !open);
  }
}
