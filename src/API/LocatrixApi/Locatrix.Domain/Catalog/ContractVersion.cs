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
    /// 4 since ADR-0063: <c>schemaVersion</c> on every file, place codes as <c>codes: [{scheme, value}]</c>. 3 was the
    /// catalog's version before (ADR-0044 amendment); the other kinds had none (observations, places, entities,
    /// boundaries, overlays, the build report) or their own 1 (checks, links, changelog, representation, timetables,
    /// build inputs).
    /// </summary>
    public const int Current = 4;

    /// <summary>The version the catalog's files (core, details, texts, descriptions) carried before, still read for one release.</summary>
    public const int Previous = 3;

    /// <summary>
    /// The version the kinds with a number of their own carried before (checks, links, changelog, representation,
    /// timetables, build inputs), still read for one release. The other kinds had none.
    /// </summary>
    public const int PreviousOwn = 1;

    /// <summary>
    /// Whether a reader of this release reads a file that says <paramref name="found"/> (null: no <c>schemaVersion</c>):
    /// the current version, or the one the kind's files had before (<paramref name="previous"/>, null when they had none).
    /// </summary>
    public static bool IsReadable(int? found, int? previous) => found == Current || found == previous;

    /// <summary>
    /// Throws <see cref="InvalidDataException"/> naming <paramref name="file"/> when <see cref="IsReadable"/> is false: a
    /// file of another contract is never read as this one.
    /// </summary>
    public static void Check(int? found, int? previous, string file)
    {
        if (!IsReadable(found, previous))
        {
            var said = found is { } v ? $"schema version {v}" : "no schema version";
            throw new InvalidDataException(
                $"{file} has {said}; this build reads version {Current}{(previous is { } p ? $" and {p}" : " and files without one")} (ADR-0063).");
        }
    }
}
