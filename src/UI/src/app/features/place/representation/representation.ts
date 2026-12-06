import type { ArtifactCredits } from '../../../interfaces/catalog';
import type {
  Constituency,
  Legislature,
  RepresentationArtifact,
  RepresentationMember,
} from '../../../interfaces/representation';

/** One legislature's members of the place's constituency. */
export interface LegislatureMembers {
  readonly legislature: Legislature;
  readonly constituency: Constituency;
  /** By name, never by a counter (ADR-0048: no ranking). */
  readonly members: readonly RepresentationMember[];
  /** Whether any member has a parliamentary group (the older legislatures' lists have none). */
  readonly hasGroup: boolean;
  /** Whether any member has official counters. */
  readonly hasCounters: boolean;
}

/** One chamber's legislatures for the place, newest first, with the chamber's index in the file (its credit's index). */
export interface ChamberMembers {
  /** The chamber's id as the file writes it ("deputies", "senate"). */
  readonly chamber: string;
  readonly legislatures: readonly LegislatureMembers[];
}

/** The members of the constituency a place belongs to, per chamber in the file's order (deputies first). */
export interface PlaceRepresentation {
  /** The county (constituency place) the members were elected in. */
  readonly placeId: string;
  /** Whether it is the place itself (a county page) and not an ancestor's (a lower level page). */
  readonly own: boolean;
  readonly chambers: readonly ChamberMembers[];
}

/**
 * The members elected in the first of `placeIds` (the place and its ancestors, nearest first) that is a constituency's
 * place in any legislature; undefined when none is. Each legislature lists the constituency's members by name; the
 * chambers keep the order of their first legislature in the file.
 */
export function placeRepresentation(
  artifact: RepresentationArtifact,
  placeIds: readonly string[],
  locale: string,
): PlaceRepresentation | undefined {
  const placeId = placeIds.find((id) =>
    artifact.legislatures.some((l) => l.constituencies.some((c) => c.placeId === id)),
  );
  if (placeId === undefined) {
    return undefined;
  }
  const collator = new Intl.Collator(locale);
  const legislatures = artifact.legislatures.flatMap((legislature) => {
    const constituency = legislature.constituencies.find((c) => c.placeId === placeId);
    if (!constituency) {
      return [];
    }
    const members = [...constituency.members].sort((a, b) => collator.compare(a.name, b.name));
    return [
      {
        legislature,
        constituency,
        members,
        hasGroup: members.some((m) => m.group !== undefined),
        hasCounters: members.some((m) => m.counters !== undefined),
      },
    ];
  });
  const byChamber = new Map<string, LegislatureMembers[]>();
  for (const item of legislatures) {
    byChamber.set(item.legislature.chamber, [
      ...(byChamber.get(item.legislature.chamber) ?? []),
      item,
    ]);
  }
  const chambers = [...byChamber].map(([chamber, items]) => ({ chamber, legislatures: items }));
  return { placeId, own: placeIds[0] === placeId, chambers };
}

/** The source line of a file's credits: publisher, the site's host name and the page to link. */
export interface CreditLine {
  readonly publisher: string;
  readonly host: string;
  readonly url: string;
}

/**
 * The credited source at `index` of an artifact as a line ("Camera Deputaților", "cdep.ro"), undefined without one. The
 * pipeline writes the sources in the order of the chambers (deputies, then senate), so a chamber's index is its credit's.
 */
export function creditLine(
  credits: ArtifactCredits | undefined,
  index = 0,
): CreditLine | undefined {
  const source = credits?.sources[index];
  if (!source) {
    return undefined;
  }
  let host = source.url;
  try {
    host = new URL(source.url).hostname.replace(/^www\./, '');
  } catch {
    // A URL that does not parse is shown as written.
  }
  return { publisher: source.publisher, host, url: source.url };
}

/** A `yyyy-MM-dd` date as a long date in the locale (UTC: the date has no time of day). */
export function readDate(date: string, locale: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString(locale, { dateStyle: 'long', timeZone: 'UTC' });
}
