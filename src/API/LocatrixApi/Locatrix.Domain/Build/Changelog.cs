using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Build;

/// <summary>
/// What changed in the published data, build by build: <c>changelog.json</c> (ADR-0034, 2026-12-04 amendment). The
/// publisher adds an entry whenever a dataset's or an overlay's version changes or it is added or removed; a failed or
/// stale step keeps its version and so adds nothing. Entries are kept, newest first.
/// </summary>
/// <param name="SchemaVersion">The changelog's own contract version (<see cref="CurrentSchemaVersion"/>).</param>
/// <param name="Entries">Every change recorded so far, newest first; one build's entries by kind, then id.</param>
public sealed record ChangelogArtifact(int SchemaVersion, IReadOnlyList<ChangelogEntry> Entries)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>One dataset or overlay that was added, changed or removed by one build.</summary>
/// <param name="Date">The build's date (UTC); for a seeded entry the date of the version it names.</param>
/// <param name="Kind">Whether a dataset or an overlay changed.</param>
/// <param name="Id">The dataset's or overlay's id in the catalog.</param>
/// <param name="Change">Added, changed (a new version) or removed.</param>
/// <param name="Version">The version published by this change; for a removal, the last version that was published.</param>
/// <param name="PreviousVersion">The version this change replaced (changed only).</param>
/// <param name="ObservationCount">Datasets: the number of values in <paramref name="Version"/>.</param>
/// <param name="PreviousObservationCount">Datasets: the number of values in <paramref name="PreviousVersion"/>.</param>
/// <param name="FeatureCount">Overlays: the number of features in <paramref name="Version"/>.</param>
/// <param name="PreviousFeatureCount">Overlays: the number of features in <paramref name="PreviousVersion"/>.</param>
/// <param name="Seeded">
/// True for the entries written when the file was first made: one "added" per published dataset and overlay, dated from
/// its version (the day its current content was first published), not from a record of when it was added.
/// </param>
/// <param name="FormerId">
/// The id the entry was written under when the dataset or overlay has since been renamed (ADR-0063): <paramref name="Id"/>
/// is then its current id, rewritten by a later build from the catalog's <c>formerIds</c>, so the entry links to what
/// is published. Absent when the entry was written under the current id.
/// </param>
public sealed record ChangelogEntry(
    string Date,
    string Kind,
    string Id,
    string Change,
    string Version,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? PreviousVersion = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? ObservationCount = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? PreviousObservationCount = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? FeatureCount = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? PreviousFeatureCount = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Seeded = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? FormerId = null);

/// <summary>What a changelog entry is about.</summary>
public static class ChangelogKinds
{
    public const string Dataset = "dataset";
    public const string Overlay = "overlay";
}

/// <summary>What happened to a dataset or an overlay in a build.</summary>
public static class ChangelogChanges
{
    /// <summary>Published for the first time (or, seeded, published in this version).</summary>
    public const string Added = "added";
    /// <summary>A new version: its content (values, features or credits) changed.</summary>
    public const string Changed = "changed";
    /// <summary>No longer in the catalog.</summary>
    public const string Removed = "removed";
}
