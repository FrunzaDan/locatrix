/** Lower-case, diacritics-free form for search matching: "Brașov" and "BRASOV" both become "brasov". */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/**
 * Lower-cases the first letter for use inside a sentence ("Municipality (UAT)" → "municipality (UAT)"), but leaves
 * a leading acronym alone ("UAT", "NUTS 3" stay as they are), in any language's catalog names.
 */
export function lowerFirst(text: string): string {
  const second = text.charAt(1);
  if (second !== '' && second !== second.toLowerCase()) {
    return text;
  }
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * A larger place with its level, "Sibiu (county)", where its bare name could be read as the town of the same name. The
 * country keeps its name: `level` is then undefined.
 */
export function nameWithLevel(name: string, level: string | undefined): string {
  return level ? `${name} (${lowerFirst(level)})` : name;
}

/** "a", "a and b", "a, b and c". */
export function listInWords(items: readonly string[]): string {
  if (items.length < 2) {
    return items[0] ?? '';
  }
  const first = items.slice(0, -1).join(', ');
  const last = items.at(-1);
  return $localize`:A list in words, e.g. counties and municipalities; first is one or more items joined by commas@@places.dashboard.listAnd:${first}:first: and ${last}:last:`;
}
