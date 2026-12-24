import { formatNumber, formatUtcDate } from '../../core/i18n/format';
import { CountedItem, ItemField } from '../../interfaces/items';

/**
 * The names of a record's fields (`ItemFields` in the pipeline, ADR-0083), in the build's language. Typed by the
 * contract's list, so a field the pipeline adds fails to compile until it has a name here.
 */
export const ITEM_FIELD_LABELS: Readonly<Record<ItemField, string>> = {
  kind: $localize`:Name of a record's field in a list behind a count, what the record is (its profile, type)@@items.field.kind:Type`,
  category: $localize`:Name of a record's field in a list behind a count, its classification or star rating@@items.field.category:Category`,
  address: $localize`:Name of a record's field in a list behind a count, its address@@items.field.address:Address`,
  locality: $localize`:Name of a record's field in a list behind a count, the village or town it is in@@items.field.locality:Locality`,
  operator: $localize`:Name of a record's field in a list behind a count, the body it belongs or reports to@@items.field.operator:Operator or authority`,
  denomination: $localize`:Name of a record's field in a list behind a count, a place of worship's religious denomination@@items.field.denomination:Denomination`,
  programme: $localize`:Name of a record's field in a list behind a count, the funding programme of a project@@items.field.programme:Programme`,
  status: $localize`:Name of a record's field in a list behind a count, its status at the source@@items.field.status:Status`,
  date: $localize`:Name of a record's field in a list behind a count, its date@@items.field.date:Date`,
  period: $localize`:Name of a record's field in a list behind a count, a span of time@@items.field.period:Period`,
  magnitude: $localize`:Name of a record's field in a list behind a count, an earthquake's magnitude@@items.field.magnitude:Magnitude`,
  depthKm: $localize`:Name of a record's field in a list behind a count, an earthquake's depth in kilometres@@items.field.depthKm:Depth (km)`,
  amountLei: $localize`:Name of a record's field in a list behind a count, an amount of money in lei@@items.field.amountLei:Amount (lei)`,
  capacity: $localize`:Name of a record's field in a list behind a count, its capacity (rooms, places)@@items.field.capacity:Capacity`,
  length: $localize`:Name of a record's field in a list behind a count, a length@@items.field.length:Length`,
  website: $localize`:Name of a record's field in a list behind a count, its own website@@items.field.website:Website`,
};

/** The order fields are shown in (the pipeline's `ItemFields.All`). */
const ORDER: readonly ItemField[] = [
  'kind',
  'category',
  'address',
  'locality',
  'operator',
  'denomination',
  'programme',
  'status',
  'date',
  'period',
  'magnitude',
  'depthKm',
  'amountLei',
  'capacity',
  'length',
  'website',
];

/** One field as the list shows it. */
export interface ItemFieldView {
  readonly id: ItemField;
  readonly label: string;
  readonly text: string;
  /** A link for the website field (http or https only); null otherwise. */
  readonly href: string | null;
}

function isField(id: string): id is ItemField {
  return (ORDER as readonly string[]).includes(id);
}

/**
 * Statuses the pipeline writes as English words because the source has only a code for them; another status is the
 * source's own text and stays as written.
 */
const STATUS_WORDS: Readonly<Partial<Record<string, string>>> = {
  'legal entity': $localize`:Status of a school in the list behind a count, one with its own legal personality@@items.status.legalEntity:legal entity`,
  'attached structure': $localize`:Status of a school in the list behind a count, one that belongs to another school@@items.status.attachedStructure:attached to another school`,
};

/** Digits after the decimal point of a plain number as published ("4.50" → 2), at most `max`. */
function decimalsOf(value: string, max: number): number {
  return Math.min(max, (value.trim().split('.')[1] ?? '').length);
}

/**
 * A field's value for the screen: numbers and dates in the build's language, text as the source writes it. A date is
 * read in UTC so it never shifts with the reader's time zone, and a time stamp keeps its time (an earthquake's).
 */
export function fieldText(id: ItemField, value: string): string {
  switch (id) {
    case 'date':
      return /^\d{4}-\d{2}-\d{2}/.test(value) ? formatUtcDate(value) : value;
    case 'magnitude':
    case 'depthKm':
    case 'amountLei':
    case 'capacity': {
      const n = Number(value);
      if (!Number.isFinite(n) || value.trim() === '') {
        return value;
      }
      return formatNumber(n, decimalsOf(value, id === 'capacity' ? 0 : 2));
    }
    case 'status':
      return STATUS_WORDS[value] ?? value;
    default:
      return value;
  }
}

/** A web address only when it is http or https (a source's text is never trusted as a link otherwise). */
export function safeHref(value: string | null | undefined): string | null {
  const text = value?.trim();
  if (!text) {
    return null;
  }
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `http://${text}`;
  try {
    const url = new URL(withScheme);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** The title of a record with neither a name nor a field to describe it by. */
const UNNAMED = $localize`:A record in the list behind a count that the source gives no name for (or whose name is a person's)@@items.dialog.unnamed:No name published`;

/** What a record is called in the list: its name, else words made from its fields. */
export interface ItemTitle {
  readonly text: string;
  /**
   * The source gives no name (or the name is a person's, ADR-0083): `text` describes the record from its fields (an
   * earthquake's magnitude and date, a pharmacy's type), shown as a description rather than a name.
   */
  readonly described: boolean;
  /** The fields `text` is made of, left out of the record's field list so nothing is said twice. */
  readonly used: readonly ItemField[];
}

/**
 * A record's title: its name as the source writes it; without one, its magnitude and date (an earthquake), else its
 * type or category, else its date; else "No name published". Values as `fieldText` shows them.
 */
export function itemTitle(item: CountedItem): ItemTitle {
  const name = item.name?.trim();
  if (name) {
    return { text: name, described: false, used: [] };
  }
  const fields = item.fields ?? {};
  const has = (id: ItemField) => !!fields[id]?.trim();
  const text = (id: ItemField) => fieldText(id, fields[id]!.trim());
  if (has('magnitude')) {
    const magnitude = text('magnitude');
    if (has('date')) {
      const date = text('date');
      return {
        text: $localize`:Title of a record without a name in the list behind a count, an earthquake; MAGNITUDE e.g. 4.2, DATE its date and UTC time, e.g. 4 Mar 1977 at 19 h 21@@items.title.magnitudeDate:Magnitude ${magnitude}:magnitude:, ${date}:date:`,
        described: true,
        used: ['magnitude', 'date'],
      };
    }
    return {
      text: $localize`:Title of a record without a name or date in the list behind a count, an earthquake; MAGNITUDE e.g. 4.2@@items.title.magnitude:Magnitude ${magnitude}:magnitude:`,
      described: true,
      used: ['magnitude'],
    };
  }
  for (const id of ['kind', 'category', 'date'] as const) {
    if (has(id)) {
      return { text: text(id), described: true, used: [id] };
    }
  }
  return { text: UNNAMED, described: true, used: [] };
}

/**
 * A record's fields in the shown order, each with its name; unknown ids (a newer pipeline) and those in `omit` (said
 * in its title) are left out.
 */
export function itemFields(item: CountedItem, omit: readonly ItemField[] = []): ItemFieldView[] {
  const fields = item.fields ?? {};
  return ORDER.filter(
    (id) => isField(id) && !omit.includes(id) && fields[id] !== undefined && fields[id] !== '',
  ).map((id) => {
    const value = fields[id] as string;
    return {
      id,
      label: ITEM_FIELD_LABELS[id],
      text: fieldText(id, value),
      href: id === 'website' ? safeHref(value) : null,
    };
  });
}
