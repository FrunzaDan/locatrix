namespace Locatrix.Tests.Architecture;

/// <summary>
/// A file stays small enough to read whole: at most <see cref="MaxLines"/> lines (ADR-0059). A ratchet: the files
/// below are longer today and are split over the modularity waves; the list may only shrink, and a file not on it fails.
/// </summary>
public class FileSizeTests
{
    public const int MaxLines = 600;

    /// <summary>Files (from <c>src/API/LocatrixApi</c>) longer than <see cref="MaxLines"/> today; remove a line once split.</summary>
    private static readonly HashSet<string> NotYetSplit = new(StringComparer.Ordinal)
    {
        "Locatrix.BusinessLogic/Countries/RO/Sources/Ins/Tempo/TempoCountyBuilder.cs",
    };

    [Fact]
    public void Every_source_file_is_at_most_600_lines()
    {
        var offenders = SourceFiles.Of()
            .Where(f => !NotYetSplit.Contains(f))
            .Select(f => (File: f, Lines: SourceFiles.LineCount(f)))
            .Where(f => f.Lines > MaxLines)
            .Select(f => $"{f.File}: {f.Lines} lines")
            .ToList();

        Assert.Empty(offenders);
    }
}
