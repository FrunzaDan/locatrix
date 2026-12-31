import { IconName } from '../../../core/config/icons.constants';
import { SourceInfo } from '../../../interfaces/catalog';
import {
  Evidence,
  EvidenceCheckId,
  EvidenceInput,
  weighEvidence,
} from '../../../shared/analytics/evidence';
import { AppLink } from '../../../shared/url/app-links';
import { PreparedRelations, rowEvidenceInput, WithScan } from './relations-data';
import { Steps } from './slices';

/** What a row of What goes with… shows, and the steps that weigh the evidence of the rows. */

export interface CategoryChip {
  readonly id: string;
  readonly name: string;
  readonly icon: IconName;
}

export interface ControlChip {
  readonly id: string;
  readonly text: string;
  readonly partial: string;
}

/** A row without its evidence, which arrives later and changes only the badge. */
export interface RowView {
  readonly key: string;
  readonly name: string;
  readonly dataset: string;
  readonly datasetId: string;
  readonly indicatorId: string;
  readonly period: string;
  readonly icon: IconName;
  readonly sources: readonly SourceInfo[];
  readonly n: string;
  readonly rho: string;
  readonly r: string;
  readonly controls: readonly ControlChip[];
  readonly to2d: AppLink;
  readonly to3d: { readonly link: AppLink; readonly label: string } | null;
  readonly notes: readonly string[];
  readonly definition: string | null;
}

/** How often the page gets the evidence weighed so far (ms). */
const PUBLISH_MS = 150;
/** The checks left out of the scan (a reader who opens a row gets them): the shuffles of the shared denominator. */
const SCAN_SKIP: readonly EvidenceCheckId[] = ['denominator'];

/** `weighEvidence` with the options of the full ladder (ADR-0091; older builds ignore them). */
type Weigh = (
  input: EvidenceInput,
  options?: { readonly skip?: readonly EvidenceCheckId[] },
) => Evidence;
export const weigh: Weigh = weighEvidence;

type EvidenceByKey = ReadonlyMap<string, Evidence>;

/**
 * Weighs the evidence of a scan's rows, a row a step: those on screen first, then the strongest. `publish` gets what is
 * weighed so far every {@link PUBLISH_MS}, not at every slice; the result is the evidence of every row.
 */
export function* weighSteps(
  set: PreparedRelations,
  scan: WithScan,
  page: {
    /** What an earlier run of the same scan weighed. */
    readonly known: EvidenceByKey;
    readonly onScreen: () => readonly { readonly key: string }[];
    readonly publish: (evidence: EvidenceByKey) => void;
  },
): Steps<EvidenceByKey> {
  const done = new Map(page.known);
  const left = new Map(scan.rows.filter((r) => !done.has(r.key)).map((r) => [r.key, r] as const));
  let published = performance.now();
  while (left.size > 0) {
    const shown = page.onScreen().find((r) => left.has(r.key));
    const row = left.get(shown?.key ?? '') ?? left.values().next().value!;
    done.set(row.key, weigh(rowEvidenceInput(set, scan, row), { skip: SCAN_SKIP }));
    left.delete(row.key);
    if (performance.now() - published >= PUBLISH_MS) {
      page.publish(new Map(done));
      published = performance.now();
    }
    yield;
  }
  return done;
}
