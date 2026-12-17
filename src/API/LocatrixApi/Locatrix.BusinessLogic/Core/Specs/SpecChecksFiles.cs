namespace Locatrix.BusinessLogic.Core.Specs;

// The optional "checks" block of a spec file (ADR-0055), read as strictly as the rest of the file: what the published
// values must satisfy, checked by SpecChecks after the dataset's builder ran. A failed check is a build-report issue
// (warning unless the check names another severity); it never changes a value. dataset-spec.schema.json ($defs/checks)
// describes the same shapes; SpecSchemaTests keeps the two in step.

/// <summary>The checks a <c>tempo-locality</c>, <c>tempo-county</c>, <c>eurostat-regional</c> or <c>ratio</c> file declares.</summary>
/// <param name="SumsTo">The places of one level add up to the place of a coarser level that holds them.</param>
/// <param name="Range">Values lie within a minimum and/or maximum.</param>
/// <param name="Coverage">At least so many places of a level have a value in each period of an indicator.</param>
/// <param name="NoRepeatedPeriod">No period repeats the previous one, and no period gives every place the same value.</param>
/// <param name="Step">No place's value jumps by more than a factor from its previous period (a step the source does not flag).</param>
/// <param name="Comments">
/// For reviewers, in English, never published: why a relation that might be expected is not declared (Eurostat's
/// national totals include Extra-Regio, so the regions do not add up to them).
/// </param>
public sealed record SpecChecksFile(
    IReadOnlyList<SumsToCheckFile>? SumsTo = null,
    IReadOnlyList<RangeCheckFile>? Range = null,
    IReadOnlyList<CoverageCheckFile>? Coverage = null,
    IReadOnlyList<RepeatedPeriodCheckFile>? NoRepeatedPeriod = null,
    IReadOnlyList<string>? Comments = null,
    IReadOnlyList<StepCheckFile>? Step = null);

/// <summary>
/// For each place of level <see cref="To"/> with a value, the sum of its places of level <see cref="From"/> (the UATs of
/// a county, the counties of a region or of the country) equals it within <see cref="Tolerance"/>. Compared only where
/// every place of <see cref="From"/> it holds has a value; the others are counted in one info issue.
/// </summary>
/// <param name="Indicators">Additive (<c>sum</c>) indicators of the file; absent: every additive one.</param>
/// <param name="Tolerance">Largest difference accepted; absent: 0.5 for whole numbers, else (parts + 1) × half the last decimal.</param>
public sealed record SumsToCheckFile(
    string From, string To, IReadOnlyList<string>? Indicators = null, double? Tolerance = null, string? Severity = null);

/// <summary>Every value of the indicators (at <see cref="Levels"/>, absent: every level) lies in [<see cref="Min"/>, <see cref="Max"/>].</summary>
public sealed record RangeCheckFile(
    IReadOnlyList<string>? Indicators = null, double? Min = null, double? Max = null, IReadOnlyList<string>? Levels = null, string? Severity = null);

/// <summary>
/// In every period an indicator has a value for (from <see cref="FromYear"/>) between the first and the last period of
/// <see cref="Level"/>, at least <see cref="AtLeast"/> places of the level have one; an indicator with values but none at
/// the level fails. A national series longer than the regional one at either end is not a gap.
/// </summary>
public sealed record CoverageCheckFile(
    string Level, int AtLeast, IReadOnlyList<string>? Indicators = null, int? FromYear = null, string? Severity = null);

/// <summary>
/// At <see cref="Level"/>, a period whose values equal the previous period's at every place having both, or that gives
/// every place the same value, is a source that copied a period or one value (ANOFM 2019, ADR-0055); all-zero periods
/// pass. Compared only with at least <see cref="MinPlaces"/> places.
/// </summary>
public sealed record RepeatedPeriodCheckFile(
    string Level, IReadOnlyList<string>? Indicators = null, int MinPlaces = 3, string? Severity = null);

/// <summary>
/// At <see cref="Level"/>, a place whose value changes by more than <see cref="MaxFactor"/> times (up or down) from its
/// previous published period, both above zero, is a step the source does not flag: a recoding, a missing submission or a
/// misallocation (a possible series break; research 2026-12-17: Vâlcea deaths 2025, Iași causes of death 2025, Dolj
/// teachers 2025–2026). Periods are compared in order; a step into a period before <see cref="FromYear"/> is not checked.
/// </summary>
public sealed record StepCheckFile(
    string Level, double MaxFactor, IReadOnlyList<string>? Indicators = null, int? FromYear = null, string? Severity = null);
