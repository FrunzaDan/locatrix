import { kindLabel, KindOf } from '../../../core/data/indicator-kind';
import { traitNotes, TraitsOf } from '../../../shared/indicators/indicator-traits';

/** One axis of a chart (a correlation's X, Y or Z) and the indicator it shows. */
export interface NotedAxis {
  /** The axis' short name, e.g. X. */
  readonly name: string;
  readonly indicator: (TraitsOf & KindOf) | null | undefined;
}

/**
 * The notes of a chart's axes, each said once with the axes it belongs to ("X and Y: Self-declared at the census…"):
 * the modelled label (ADR-0041), the sensitivity note and justice caution (ADR-0048), the money basis and the programme
 * money caution (ADR-0046), in axis order. The same lines go on the screen, in the CSV and under the PNG. `join` lists
 * the axes' names in the page language ("X and Y").
 */
export function axisNoteLines(
  axes: readonly NotedAxis[],
  join: (names: readonly string[]) => string,
): string[] {
  const byNote = new Map<string, string[]>();
  for (const axis of axes) {
    for (const note of [kindLabel(axis.indicator), ...traitNotes(axis.indicator)]) {
      if (!note) {
        continue;
      }
      const names = byNote.get(note) ?? [];
      if (!names.includes(axis.name)) {
        names.push(axis.name);
      }
      byNote.set(note, names);
    }
  }
  return [...byNote].map(([note, names]) => {
    const axesText = join(names);
    return $localize`:A note of the indicators on some axes of a correlation chart; AXES such as X, or X and Y, NOTE a sentence such as An indictment is not a conviction.@@notes.axisNotes.line:${axesText}:axes:: ${note}:note:`;
  });
}
