import { ValueFlag } from './flags';

/**
 * What a flag means for reading its value on this site (ADR-0122), from what the catalog marks the code as, never from
 * the code. The source's own word for it ("provisional") is the flag's label: this adds how the site treats the value,
 * and never guesses what the source meant.
 */
export function flagMeaning(flag: {
  readonly [K in 'coverageGap' | 'smallGroup' | 'seriesBreak']?: ValueFlag[K] | boolean;
}): string {
  if (flag.coverageGap) {
    return $localize`:What a flag that marks a coverage gap means (ADR-0027), in a value's details and on its dataset's page@@valueDetails.value.gap:Not a measured value: it has no rank and is left out of the map's colour classes.`;
  }
  if (flag.smallGroup) {
    return $localize`:What a flag on a share or rate of too few people or firms means (ADR-0103)@@valueDetails.flag.smallGroup:Too few people or firms stand behind the value: it is shown and coloured, but has no rank and is not called better or worse.`;
  }
  if (flag.seriesBreak) {
    return $localize`:What a flag that marks a break in the time series means@@valueDetails.flag.seriesBreak:Values from this period on are not fully comparable with earlier ones: trend charts break the line here, and no change is worked out across it.`;
  }
  return $localize`:What a status flag (estimated, provisional, a doubtful station) means for reading the value@@valueDetails.flag.status:A note on the value, from the source or from Clar. The value is shown as published, and ranked and compared like any other.`;
}
