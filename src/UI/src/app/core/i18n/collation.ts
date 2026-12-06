/**
 * A comparison for place names in the order of the country's language (the country content's `collation`, ADR-0063), so accented
 * letters sort where that language puts them. Place names are in the country's language whatever language the
 * reader chose, so the collation is the country's, not the reader's. Absent: the default order.
 */
export function nameCompare(collation: string | undefined): (a: string, b: string) => number {
  const collator = new Intl.Collator(collation);
  return (a, b) => collator.compare(a, b);
}
