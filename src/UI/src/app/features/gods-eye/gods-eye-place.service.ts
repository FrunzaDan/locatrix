import { computed, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { GeoEntity, GeoLevel } from '../../interfaces/geography';
import { ContentStore } from '../../core/stores/content-store.service';
import { fold } from '../../core/i18n/text';
import { DossierPlace } from './dossier/place-dossier.component';
import { GodsEyeLevels } from './gods-eye-levels.service';
import { GodsEyeLink } from './gods-eye-link.service';

const MAX_SUGGESTIONS = 30;

/** The place selected on God's Eye (`place=`), what the dossier says of it before any value, and the place search. */
@Injectable()
export class GodsEyePlace {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly link = inject(GodsEyeLink);
  private readonly levels = inject(GodsEyeLevels);
  private readonly content = inject(ContentStore);

  /** The link's place (a former id gives its current place, ADR-0023) at a level with boundaries, then the user's. */
  readonly selectedId = linkedSignal({
    source: () => ({
      link: { place: this.link.query.place() },
      deps: {
        entity: this.geography.entity(this.geography.currentId(this.link.query.place())),
        levels: this.levels.boundaryLevels(),
      },
    }),
    computation: this.link.writes.follow<
      { place: string | undefined },
      { entity: GeoEntity | undefined; levels: GeoLevel[] },
      string | null
    >((_, { entity, levels }) => (entity && levels.includes(entity.level) ? entity.id : null)),
  });
  readonly selectedEntity = computed(() => this.geography.entity(this.selectedId()));

  /** The dossier's head: the place, its level, its parent and its facts. */
  readonly dossierPlace = computed<DossierPlace | null>(() => {
    const entity = this.selectedEntity();
    if (!entity) {
      return null;
    }
    const parent =
      entity.level === this.levels.fineLevel() ? this.geography.entity(entity.parentId) : undefined;
    return {
      id: entity.id,
      name: entity.name,
      level: entity.level,
      levelLabel: this.levels.levelName(entity.level),
      facts: this.placeFacts(entity, parent),
      countryName: this.levels.countryName(),
      parent: parent ? { id: parent.id, name: parent.name } : undefined,
      levelNames: Object.fromEntries(
        (this.catalog.country()?.levels ?? []).map((l) => [l.id, l.name]),
      ),
    };
  });

  // ── Search ────────────────────────────────────────────────────────────────
  readonly query = signal('');
  private readonly searchable = computed(() => {
    const levels = this.levels.boundaryLevels();
    return this.geography
      .entities()
      .filter((e) => levels.includes(e.level))
      .map((e) => {
        const parent =
          e.level === this.levels.fineLevel() ? this.geography.entity(e.parentId) : undefined;
        const detail = parent ? `${parent.name}` : this.levels.levelName(e.level);
        return {
          id: e.id,
          name: e.name,
          detail,
          key: fold(e.name),
          coarse: e.level !== this.levels.fineLevel(),
        };
      });
  });
  /** Places whose name starts with the query first (counties before municipalities), then other matches. */
  readonly suggestions = computed(() => {
    const q = fold(this.query().trim());
    if (!q) {
      return [];
    }
    const words = this.searchable().filter((s) => s.key.includes(q));
    const rank = (s: (typeof words)[number]) =>
      (s.key.startsWith(q) || s.key.includes(' ' + q) ? 0 : 2) + (s.coarse ? 0 : 1);
    const byName = this.content.byName();
    return words
      .sort((a, b) => rank(a) - rank(b) || byName(a.name, b.name))
      .slice(0, MAX_SUGGESTIONS);
  });

  private placeFacts(entity: GeoEntity, parent: GeoEntity | undefined): string[] {
    const facts: string[] = [];
    if (parent) {
      const kind = entity.kind ? entity.kind[0].toUpperCase() + entity.kind.slice(1) : null;
      const area =
        entity.urban === undefined
          ? null
          : entity.urban
            ? $localize`:Place details, a municipality classed as urban@@godsEye.dossier.urban:urban`
            : $localize`:Place details, a municipality classed as rural@@godsEye.dossier.rural:rural`;
      facts.push(
        [kind, area, `${this.levels.levelName(parent.level)} ${parent.name}`]
          .filter(Boolean)
          .join(' · '),
      );
    }
    const children = this.geography.children(entity.id);
    if (children.length > 0) {
      const byKind = new Map<string, number>();
      for (const child of children) {
        const kind =
          child.kind ??
          $localize`:Place details, count of sub-units without a kind ("3 other")@@godsEye.dossier.otherKind:other`;
        byKind.set(kind, (byKind.get(kind) ?? 0) + 1);
      }
      const kinds = [...byKind.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([kind, n]) => `${n} ${kind}`)
        .join(', ');
      facts.push(`${children.length} × ${this.levels.levelName(children[0].level)}: ${kinds}`);
    }
    return facts;
  }
}
