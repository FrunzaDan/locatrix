/**
 * The labels of a composition bar's key without the words they all start with: a dataset's parts often read
 * "<heading>: <part>", and the key sits under that heading. The prefix is the heading plus ": " when every label
 * starts with it, else the longest start the labels share that ends in ": " (two labels or more). A label that
 * would become empty, or labels without such a start, stay as they are.
 */
export function legendLabels(labels: readonly string[], heading = ''): string[] {
  const prefix = sharedPrefix(labels, heading);
  return prefix ? labels.map((l) => l.slice(prefix.length)) : [...labels];
}

function sharedPrefix(labels: readonly string[], heading: string): string {
  if (labels.length === 0) {
    return '';
  }
  const own = heading.trim() ? `${heading.trim()}: ` : '';
  const fits = (p: string) =>
    p !== '' && labels.every((l) => l.startsWith(p) && l.length > p.length);
  if (fits(own)) {
    return own;
  }
  if (labels.length < 2) {
    return '';
  }
  let common = labels[0];
  for (const l of labels) {
    while (!l.startsWith(common)) {
      common = common.slice(0, -1);
    }
  }
  const cut = common.lastIndexOf(': ');
  const prefix = cut < 0 ? '' : common.slice(0, cut + 2);
  return fits(prefix) ? prefix : '';
}
