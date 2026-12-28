import {
  RelationsContextArtifact,
  RelationsContextIndicator,
  RelationsEarlierFile,
} from '../../interfaces/relations';
import { EvidenceInput, EvidencePoint, fastSpearman, MIN_EVIDENCE_PLACES } from './evidence';

/**
 * What the evidence checks (ADR-0091) take from a level's relations context file (ADR-0090) for one pair: each place's
 * parent, controls, population and register ratio, the controls that do not apply, whether the pair is true by
 * definition, which sides divide by the population, and the pair at the indicators' earlier period, whose values come
 * from a file per side ({@link earlierFilesOf}). Pure; used by the 2D tab.
 */

/** One side of the pair as the reader chose it. */
export interface EvidenceSide {
  readonly datasetId: string;
  readonly indicatorId: string;
  /** The period shown; the earlier check runs only when it is the file's period. */
  readonly period?: string;
  /** The side is computed (a % change, a lag): it no longer divides by the population and has no earlier period. */
  readonly computed?: boolean;
  /** The two published indicators of a side computed from them (ADR-0092); absent for a side that shows one. */
  readonly madeOf?: MadeOf;
}

/** The published indicators A and B a side is computed from. */
export interface MadeOf {
  readonly a: { readonly datasetId: string; readonly indicatorId: string };
  readonly b: { readonly datasetId: string; readonly indicatorId: string };
  /** The side is A divided by a population (B): two such sides are the shared-population check's, not one definition. */
  readonly perInhabitant: boolean;
}

/** The files holding a pair's values at the earlier periods. */
export interface EarlierFiles {
  readonly x: RelationsEarlierFile;
  readonly y: RelationsEarlierFile;
}

/** The values of those files, each in the order of the context's places. */
export interface EarlierValues {
  readonly x: readonly (number | null)[];
  readonly y: readonly (number | null)[];
}

export type EvidenceContext = Omit<EvidenceInput, 'points' | 'scanned' | 'sensitive' | 'log'> & {
  /** The point of a place with the file's parent, controls, population and register ratio. */
  readonly point: (id: string, x: number, y: number) => EvidencePoint;
  /** The populations of the level's places that are not in `present`. */
  readonly missingPopulationsOf: (present: ReadonlySet<string>) => number[];
};

const keyOf = (s: { datasetId: string; indicatorId: string }) => `${s.datasetId}/${s.indicatorId}`;

/** The file's entry of a side, if it is tested there. */
export function relationEntry(
  context: RelationsContextArtifact,
  side: { datasetId: string; indicatorId: string },
): RelationsContextIndicator | undefined {
  return context.indicators.find(
    (i) => i.datasetId === side.datasetId && i.indicatorId === side.indicatorId,
  );
}

function shares<T>(
  a: readonly T[] | null | undefined,
  b: readonly T[] | null | undefined,
): boolean {
  return !!a && !!b && a.some((v) => b.includes(v));
}

/** What a side is made of: its published indicators, their datasets and inputs, and whether the file knows them all. */
interface Origin {
  /** The keys of the published indicators in it. */
  readonly keys: readonly string[];
  /** The keys another side made of the same ones would share by definition. */
  readonly inputs: readonly string[];
  readonly datasetIds: readonly string[];
  readonly known: boolean;
}

function originOf(
  side: EvidenceSide,
  entry: RelationsContextIndicator | undefined,
  entryOf: (key: string) => RelationsContextIndicator | undefined,
): Origin {
  if (!side.madeOf) {
    return {
      keys: [keyOf(side)],
      inputs: entry?.inputs ?? [],
      datasetIds: [side.datasetId],
      known: !!entry,
    };
  }
  const { a, b, perInhabitant } = side.madeOf;
  const own = perInhabitant ? [a] : [a, b];
  return {
    keys: [keyOf(a), keyOf(b)],
    inputs: own.flatMap((i) => [keyOf(i), ...(entryOf(keyOf(i))?.inputs ?? [])]),
    datasetIds: own.map((i) => i.datasetId),
    known: !!entryOf(keyOf(a)) && !!entryOf(keyOf(b)),
  };
}

/**
 * Why a pair is true by definition (family, shared input, same dataset); null: it is not; undefined: not known.
 * `entryOf` finds the file's entry of a published indicator a computed side is made of (`madeOf`).
 */
export function definitionOf(
  x: EvidenceSide,
  y: EvidenceSide,
  xe: RelationsContextIndicator | undefined,
  ye: RelationsContextIndicator | undefined,
  entryOf: (key: string) => RelationsContextIndicator | undefined = () => undefined,
): EvidenceInput['definition'] {
  const xo = originOf(x, xe, entryOf);
  const yo = originOf(y, ye, entryOf);
  if (xe && ye && shares(xe.families, ye.families)) {
    return 'same-family';
  }
  // Two published sides are judged only when the file has both; a computed one says itself what it is made of.
  const oneComputed = !x.madeOf !== !y.madeOf;
  if (
    (x.madeOf || y.madeOf || (xe && ye)) &&
    (shares(xo.inputs, yo.inputs) ||
      shares(xo.inputs, yo.keys) ||
      shares(yo.inputs, xo.keys) ||
      // Voters ÷ population against the population itself.
      (oneComputed && shares(xo.keys, yo.keys)))
  ) {
    return 'shared-input';
  }
  if (shares(xo.datasetIds, yo.datasetIds)) {
    return 'same-dataset';
  }
  return xo.known && yo.known ? null : undefined;
}

/**
 * Whether a side is what a control measures: of its dataset or of its family (ADR-0090). Holding it equal then says
 * nothing. The one rule of the 2D ladder and the Relations tab. Sharing an input (both divide by the population) is not
 * enough: the control is another measure, and leaving it out would grade the pattern without its strictest test.
 */
export function isMeasuredByControl(
  control: Pick<RelationsContextIndicator, 'datasetId' | 'families'>,
  side: Pick<RelationsContextIndicator, 'datasetId' | 'families'>,
): boolean {
  return control.datasetId === side.datasetId || shares(control.families, side.families);
}

/** The control ids that do not apply to a pair ({@link isMeasuredByControl} of either side). */
export function controlsNotApplicableOf(
  context: RelationsContextArtifact,
  sides: readonly { side: EvidenceSide; entry: RelationsContextIndicator | undefined }[],
): string[] {
  return context.controls
    .filter((c) => {
      const ce = relationEntry(context, c.indicator);
      const control = { datasetId: c.indicator.datasetId, families: ce?.families };
      return sides.some(({ side, entry }) =>
        isMeasuredByControl(control, { datasetId: side.datasetId, families: entry?.families }),
      );
    })
    .map((c) => c.id);
}

/**
 * The files of the pair's earlier values, when the earlier check applies: both sides have an earlier period, are shown
 * at the context's period and are not computed. Null: there is nothing to check (the check is then not made).
 */
export function earlierFilesOf(
  context: RelationsContextArtifact,
  x: EvidenceSide,
  y: EvidenceSide,
): EarlierFiles | null {
  const xe = relationEntry(context, x);
  const ye = relationEntry(context, y);
  return !xe?.earlier ||
    !ye?.earlier ||
    x.computed ||
    y.computed ||
    (x.period !== undefined && x.period !== xe.period) ||
    (y.period !== undefined && y.period !== ye.period)
    ? null
    : { x: xe.earlier, y: ye.earlier };
}

/** ρ of the pair at the earlier periods over the places with both values; undefined with too few of them. */
export function earlierOf(files: EarlierFiles, values: EarlierValues): EvidenceInput['earlier'] {
  const xs: number[] = [];
  const ys: number[] = [];
  values.x.forEach((v, i) => {
    const w = values.y[i];
    if (v !== null && w !== null && w !== undefined && Number.isFinite(v) && Number.isFinite(w)) {
      xs.push(v);
      ys.push(w);
    }
  });
  const rho = xs.length >= MIN_EVIDENCE_PLACES ? fastSpearman(xs, ys) : null;
  if (rho === null) {
    return undefined;
  }
  const period =
    files.x.period === files.y.period ? files.x.period : `${files.x.period}/${files.y.period}`;
  return [{ period, rho, n: xs.length }];
}

/**
 * The evidence context of a pair from a level's relations context file.
 *
 * @param earlier The values of {@link earlierFilesOf}'s files; null when they were not read. When the pair has such files
 *   and no values are given, the context says so (`earlierNotLoaded`): the check is never left out silently.
 */
export function evidenceContext(
  context: RelationsContextArtifact,
  x: EvidenceSide,
  y: EvidenceSide,
  earlier: EarlierValues | null,
): EvidenceContext {
  const xe = relationEntry(context, x);
  const ye = relationEntry(context, y);
  const files = earlierFilesOf(context, x, y);
  // Values of another number of places cannot be set beside each other: as good as not read.
  const values =
    earlier && [earlier.x, earlier.y].every((v) => v.length === context.places.length)
      ? earlier
      : null;
  const at = new Map(context.places.map((id, i) => [id, i]));
  const present = (v: number | null | undefined): v is number =>
    v !== null && v !== undefined && Number.isFinite(v);
  return {
    levelPlaces: context.places.length,
    controlIds: context.controls.map((c) => c.id),
    controlsNotApplicable: controlsNotApplicableOf(context, [
      { side: x, entry: xe },
      { side: y, entry: ye },
    ]),
    definition: definitionOf(x, y, xe, ye, (key) =>
      context.indicators.find((i) => keyOf(i) === key),
    ),
    perInhabitant: {
      x: !x.computed && (x.madeOf?.perInhabitant ?? !!xe?.perInhabitant),
      y: !y.computed && (y.madeOf?.perInhabitant ?? !!ye?.perInhabitant),
    },
    ...(files && values ? { earlier: earlierOf(files, values) } : {}),
    ...(files && !values ? { earlierNotLoaded: true } : {}),
    point: (id, xv, yv) => {
      const i = at.get(id);
      if (i === undefined) {
        return { id, x: xv, y: yv };
      }
      const controls: Record<string, number> = {};
      for (const c of context.controls) {
        const v = c.values[i];
        if (present(v)) {
          controls[c.id] = v;
        }
      }
      const parent = context.parents?.[i];
      const population = context.population[i];
      const ratio = context.registerRatio?.[i];
      return {
        id,
        x: xv,
        y: yv,
        controls,
        ...(parent ? { parent } : {}),
        ...(present(population) ? { population } : {}),
        ...(present(ratio) ? { registerRatio: ratio } : {}),
      };
    },
    missingPopulationsOf: (ids) =>
      context.places.flatMap((id, i) => {
        const p = context.population[i];
        return !ids.has(id) && present(p) ? [p] : [];
      }),
  };
}
