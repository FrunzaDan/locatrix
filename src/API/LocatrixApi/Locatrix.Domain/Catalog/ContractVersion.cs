namespace Locatrix.Domain.Catalog;

/// <summary>
/// The version of the published artifact contract (ADR-0063). Every published file carries it as its first member,
/// <c>schemaVersion</c> (a boundary or overlay GeoJSON as a foreign member of its FeatureCollection). One number for every
/// kind: the kinds change together, in one release, so a reader checks one number. Readers refuse a version they do not
/// know; files of the version before (<see cref="Previous"/>) are still read for one release.
/// </summary>
public static class ContractVersion
{
    /// <summary>
    /// 5 since 2026-12-21: observations as one series per indicator and period instead of rows, transit trips as patterns
    /// and profiles, the parts place files share in files of their own. 4 was the first with <c>schemaVersion</c> on
    /// every file (ADR-0063).
    /// </summary>
    public const int Current = 5;

    /// <summary>The version before, still read for one release: a dataset or feed kept from the last build can be of it.</summary>
    public const int Previous = 4;

    /// <summary>Whether a reader of this release reads a file that says <paramref name="found"/> (null: no <c>schemaVersion</c>).</summary>
    public static bool IsReadable(int? found) => found is Current or Previous;

    /// <summary>
    /// Throws <see cref="InvalidDataException"/> naming <paramref name="file"/> when <see cref="IsReadable"/> is false: a
    /// file of another contract is never read as this one.
    /// </summary>
    public static void Check(int? found, string file)
    {
        if (!IsReadable(found))
        {
            var said = found is { } v ? $"schema version {v}" : "no schema version";
            throw new InvalidDataException($"{file} has {said}; this build reads versions {Previous} and {Current} (ADR-0063).");
        }
    }
}
