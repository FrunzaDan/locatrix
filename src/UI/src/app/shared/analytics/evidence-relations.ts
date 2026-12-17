import { RelationIndicator, RelationsArtifact } from '../../interfaces/relations';
import { EvidenceInput, EvidencePoint, fastSpearman, MIN_EVIDENCE_PLACES } from './evidence';

/**
 * What the evidence checks (ADR-0091) take from a level's relations file (ADR-0090) for one pair: each place's parent,
 * controls, population and register ratio, the controls that do not apply, whether the pair is true by definition,
 * which sides divide by the population, and the pair at the indicators' earlier period. Pure; the 2D tab and the
 * Relations tab share it.
 */

/** One side of the pair as the reader chose it. */
export interface EvidenceSide {
  readonly datasetId: string;
  readonly indicatorId: string;
  /** The period shown; the earlier check runs only when it is the file's period. */
  readonly period?: string;
  /** The side is computed (a % change, a lag): it no longer divides by the population and has no earlier period. */
  readonly computed?: boolean;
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
  artifact: RelationsArtifact,
  side: { datasetId: string; indicatorId: string },
): RelationIndicator | undefined {
  return artifact.indicators.find(
    (i) => i.datasetId === side.datasetId && i.indicatorId === side.indicatorId,
  );
}

function shares<T>(
  a: readonly T[] | null | undefined,
  b: readonly T[] | null | undefined,
): boolean {
  return !!a && !!b && a.some((v) => b.includes(v));
}

/** Why a pair is true by definition (family, shared input, same dataset); null: it is not; undefined: not known. */
export function definitionOf(
  x: EvidenceSide,
  y: EvidenceSide,
  xe: RelationIndicator | undefined,
  ye: RelationIndicator | undefined,
): EvidenceInput['definition'] {
  if (xe && ye && shares(xe.families, ye.families)) {
    return 'same-family';
  }
  if (
    xe &&
    ye &&
    (shares(xe.inputs, ye.inputs) ||
      (xe.inputs ?? []).includes(keyOf(y)) ||
      (ye.inputs ?? []).includes(keyOf(x)))
  ) {
    return 'shared-input';
  }
  if (x.datasetId === y.datasetId) {
    return 'same-dataset';
  }
  return xe && ye ? null : undefined;
}

/** The control ids that do not apply: a side is the control's indicator, of its family or shares an input with it. */
export function controlsNotApplicableOf(
  artifact: RelationsArtifact,
  sides: readonly { side: EvidenceSide; entry: RelationIndicator | undefined }[],
): string[] {
  return artifact.controls
    .filter((c) => {
      const ce = relationEntry(artifact, c.indicator);
      return sides.some(
        ({ side, entry }) =>
          keyOf(side) === keyOf(c.indicator) ||
          (!!ce &&
            !!entry &&
            (shares(ce.families, entry.families) || shares(ce.inputs, entry.inputs))),
      );
    })
    .map((c) => c.id);
}

/** ρ of the pair at the file's earlier periods, when both sides have one and are shown at the file's period. */
export function earlierOf(
  x: EvidenceSide,
  y: EvidenceSide,
  xe: RelationIndicator | undefined,
  ye: RelationIndicator | undefined,
): EvidenceInput['earlier'] {
  if (
    !xe?.earlierPeriod ||
    !ye?.earlierPeriod ||
    !xe.earlierValues ||
    !ye.earlierValues ||
    x.computed ||
    y.computed ||
    (x.period !== undefined && x.period !== xe.period) ||
    (y.period !== undefined && y.period !== ye.period)
  ) {
    return undefined;
  }
  const xs: number[] = [];
  const ys: number[] = [];
  xe.earlierValues.forEach((v, i) => {
    const w = ye.earlierValues![i];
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
    xe.earlierPeriod === ye.earlierPeriod
      ? xe.earlierPeriod
      : `${xe.earlierPeriod}/${ye.earlierPeriod}`;
  return [{ period, rho, n: xs.length }];
}

/** The evidence context of a pair from a level's relations file. */
export function evidenceContext(
  artifact: RelationsArtifact,
  x: EvidenceSide,
  y: EvidenceSide,
): EvidenceContext {
  const xe = relationEntry(artifact, x);
  const ye = relationEntry(artifact, y);
  const at = new Map(artifact.places.map((id, i) => [id, i]));
  const controlValues = artifact.controls.map((c) => ({
    id: c.id,
    values: relationEntry(artifact, c.indicator)?.values ?? [],
  }));
  const present = (v: number | null | undefined): v is number =>
    v !== null && v !== undefined && Number.isFinite(v);
  return {
    levelPlaces: artifact.places.length,
    controlIds: artifact.controls.map((c) => c.id),
    controlsNotApplicable: controlsNotApplicableOf(artifact, [
      { side: x, entry: xe },
      { side: y, entry: ye },
    ]),
    definition: definitionOf(x, y, xe, ye),
    perInhabitant: {
      x: !x.computed && !!xe?.perInhabitant,
      y: !y.computed && !!ye?.perInhabitant,
    },
    earlier: earlierOf(x, y, xe, ye),
    point: (id, xv, yv) => {
      const i = at.get(id);
      if (i === undefined) {
        return { id, x: xv, y: yv };
      }
      const controls: Record<string, number> = {};
      for (const c of controlValues) {
        const v = c.values[i];
        if (present(v)) {
          controls[c.id] = v;
        }
      }
      const parent = artifact.parents?.[i];
      const population = artifact.population[i];
      const ratio = artifact.registerRatio?.[i];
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
      artifact.places.flatMap((id, i) => {
        const p = artifact.population[i];
        return !ids.has(id) && present(p) ? [p] : [];
      }),
  };
}
