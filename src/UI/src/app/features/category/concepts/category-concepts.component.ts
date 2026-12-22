import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { formatNumber } from '../../../core/i18n/format';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ConceptSummary, conceptSummaries } from '../../../shared/knowledge/concepts';
import { KnowledgeService } from '../../../shared/knowledge/knowledge.service';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import {
  conceptCounts,
  CONCEPTS_HEADING,
  showAllLabel,
  showAllName,
} from '../../../shared/ui/connected-data/connected-texts';

/** How many concepts are listed first. */
export const CONCEPTS_SHOWN = 12;

/**
 * "What is measured here" on a category's page (ADR-0100): the concepts with a figure in the category, the ones with
 * most figures first, each leading to its best figure's connected data. A concept that reaches into another category
 * counts only this one's figures. Nothing where the country publishes no knowledge.
 */
@Component({
  selector: 'lx-category-concepts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatButton, RouterLink],
  templateUrl: './category-concepts.component.html',
  styleUrl: './category-concepts.component.scss',
})
export class CategoryConceptsComponent {
  /** The category and its sub-categories. */
  readonly scope = input.required<readonly string[]>();

  private readonly knowledge = inject(KnowledgeService);
  private readonly catalog = inject(CatalogStore);

  constructor() {
    this.knowledge.load();
  }

  protected readonly concepts = computed<readonly ConceptSummary[]>(() => {
    const scope = new Set(this.scope());
    return conceptSummaries(
      this.knowledge.index()?.artifact.concepts ?? [],
      this.catalog.indicatorOptions().filter((o) => scope.has(o.dataset.category)),
      (text) => this.knowledge.text(text),
    ).sort((a, b) => b.indicators.length - a.indicators.length);
  });
  protected readonly all = linkedSignal({ source: this.scope, computation: () => false });
  protected readonly shown = computed(() =>
    this.all() ? this.concepts() : this.concepts().slice(0, CONCEPTS_SHOWN),
  );
  protected readonly count = computed(() => formatNumber(this.concepts().length));
  protected readonly showAllText = computed(() => showAllLabel(this.concepts().length));
  protected readonly counts = conceptCounts;
  protected readonly heading = CONCEPTS_HEADING;

  protected readonly showAllName = computed(() =>
    showAllName(this.concepts().length, CONCEPTS_HEADING),
  );
}
