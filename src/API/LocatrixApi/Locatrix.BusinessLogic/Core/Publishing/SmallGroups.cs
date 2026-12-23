namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// Shares and rates of few people or firms (ADR-0103): below <see cref="Least"/> one more or one fewer moves the value by
/// more than 5 points, so it is published with the flag <see cref="Flag"/> and no ranking counts it.
/// </summary>
public static class SmallGroups
{
    /// <summary>The fewest people or firms a value is ranked with (owner, 2026-12-22).</summary>
    public const int Least = 20;

    /// <summary>The flag of a value of a smaller group, or of a level where the indicator is never ranked.</summary>
    public const string Flag = "small_group";

    /// <summary>The flag's label where a dataset gives none of its own.</summary>
    public const string Label = "small group (fewer than 20), not ranked";

    /// <summary>The dataset note beside the flag.</summary>
    public const string Note = "A value computed from fewer than 20 people or firms is marked as a small group: it is published, but it has no rank and is not among the stand-outs, because one person or firm more or less changes it a lot.";

    /// <summary>The flag of a value whose group has <paramref name="size"/> people or firms; null when it is large enough.</summary>
    public static string? FlagOf(double size) => size < Least ? Flag : null;
}
