/** Lower-case, diacritics-free form for search matching: "Brașov" and "BRASOV" both become "brasov". */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Lower-cases the first letter for use inside a sentence ("Municipality (UAT)" → "municipality (UAT)"). */
export function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}
