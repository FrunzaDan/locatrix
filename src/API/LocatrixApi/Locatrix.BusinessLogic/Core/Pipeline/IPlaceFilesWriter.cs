using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Places;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// Writes a country's place files (ADR-0037): the seam between Core's places step (<c>Steps/PlacesStep</c>, one per
/// pack) and the module that writes them (<c>Products/Places</c>), which registers its writer (ADR-0059 amendment, wave 20).
/// </summary>
public interface IPlaceFilesWriter
{
    /// <summary>Above this total size of the place files, the step warns.</summary>
    long WarnBytes { get; }

    /// <returns>The files published, or null when the step failed (an error in <paramref name="issues"/>; nothing written).</returns>
    PlaceFilesResult? Build(PlaceFilesInput input, IssueLog issues, CancellationToken ct = default);
}

/// <summary>What the place step needs of one country (ADR-0037).</summary>
/// <param name="Datasets">The catalog's datasets, in any order (written in catalog order; other countries' are skipped).</param>
/// <param name="Boundaries">Level → path of the level's published boundary GeoJSON (levels without boundaries have none).</param>
/// <param name="PopulationIndicators">The pack's population indicators, in order of preference.</param>
/// <param name="LevelNames">Level id → its name ("County"), for the credits' notes.</param>
/// <param name="Rebuilt">
/// The datasets this run rebuilt: an incremental run recomputes their entries and copies the others' from the published
/// files when nothing they depend on changed (ADR-0037, incremental amendment). Null: everything is recomputed.
/// </param>
public sealed record PlaceFilesInput(
    GeographyReference Geography,
    IReadOnlyList<DatasetInfo> Datasets,
    IReadOnlyDictionary<string, string> Boundaries,
    IReadOnlyList<IndicatorRef> PopulationIndicators,
    IReadOnlyList<SourceInfo> Sources,
    IReadOnlyDictionary<string, string> LevelNames,
    DateTimeOffset BuildTime,
    IReadOnlySet<string>? Rebuilt = null,
    string Code = "");

/// <summary>What the place step published.</summary>
/// <param name="Files">The catalog's entry (<see cref="CountryInfo.Places"/>).</param>
/// <param name="ValuesRead">Observations read, for the build report.</param>
/// <param name="Largest">The largest file's path and size.</param>
/// <param name="Mode">Incremental or full, and which datasets were recomputed.</param>
public sealed record PlaceFilesResult(
    PlaceFiles Files, int Written, int Unchanged, int Removed, long TotalBytes, int ValuesRead, (string Path, int Bytes) Largest, PlaceFilesMode Mode);

/// <summary>How the place files were made.</summary>
/// <param name="Incremental">True when some datasets' entries were copied from the published files.</param>
/// <param name="Reason">Why the run was full; empty when incremental.</param>
/// <param name="Recomputed">The datasets whose entries were computed from their observations, in catalog order.</param>
/// <param name="Copied">Number of datasets whose entries were copied from the published files.</param>
/// <param name="Dropped">Number of datasets in the published files that the catalog no longer has.</param>
public sealed record PlaceFilesMode(bool Incremental, string Reason, IReadOnlyList<string> Recomputed, int Copied, int Dropped);
