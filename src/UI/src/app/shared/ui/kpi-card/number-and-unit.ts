/**
 * A written value split into its number and its unit ("33.1", "enterprises per 1,000 inhabitants"), so the unit can be set
 * smaller. Groups written with a space ("1 234 km") and a short scale word ("19,04 mil.": Romanian compact numbers)
 * belong to the number. Only the space between the two is dropped; a value without a number first is all number.
 */
export function numberAndUnit(value: string): { readonly number: string; readonly unit: string } {
  const number =
    /^\S*\d\S*(?:\s\d{3}(?!\S))*(?:\s(?:mii|mil\.|mld\.)(?!\S))?/.exec(value)?.[0] ?? value;
  return { number, unit: value.slice(number.length).trimStart() };
}
