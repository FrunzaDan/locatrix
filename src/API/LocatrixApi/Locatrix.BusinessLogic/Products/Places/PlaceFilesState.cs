using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Places;

namespace Locatrix.BusinessLogic.Products.Places;

/// <summary>
/// What a country's place files were written from (ADR-0037, incremental amendment), kept next to them in
/// <c>places/&lt;CC&gt;/.state.json</c> (a dot file: not an artifact the web app reads, left out of the schema check). An
/// incremental run copies a dataset's entries from the files only when everything they were computed from is the same:
/// the format, the geography, the population bands' inputs and the dataset's own key; the files must be the ones the state
/// describes (<see cref="Files"/>). Anything else rebuilds everything.
/// </summary>
/// <param name="Format">The entry format (<see cref="FormatOf"/>): a constant bumped by hand plus the contract's shape.</param>
/// <param name="Geography">Hash of the country's places (id, level, name, parent, codes) in order.</param>
/// <param name="Boundaries">Level → hash of the published boundary file the neighbours were found in.</param>
/// <param name="Bands">Hash of the population bands' inputs (<see cref="BandsOf"/>).</param>
/// <param name="Files">Hash of every place file's path and version, in path order.</param>
/// <param name="NeighbourIssues">The issues of finding the neighbours, repeated when they are copied.</param>
/// <param name="BandIssues">The issues of cutting the bands, repeated when they are copied.</param>
/// <param name="Datasets">Each dataset in the files, in catalog order.</param>
public sealed record PlaceFilesState(
    string Format,
    string Geography,
    IReadOnlyList<PlaceFilesState.LevelHash> Boundaries,
    string Bands,
    string Files,
    IReadOnlyList<BuildIssue> NeighbourIssues,
    IReadOnlyList<BuildIssue> BandIssues,
    IReadOnlyList<PlaceFilesState.DatasetState> Datasets)
{
    /// <summary>
    /// Bump when the code that computes an entry changes what it writes without changing the contract's shape (a rank
    /// rule, a rounding): every place file is then rebuilt by the next run, incremental or not.
    /// 2: the observations are read from series (contract 5).
    /// </summary>
    public const int FormatVersion = 2;

    private static readonly JsonSerializerOptions Compact = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
    };

    /// <summary>The state's path, next to the level folders.</summary>
    public static string PathOf(string countryCode) => $"{PlaceFilesBuilder.FolderOf(countryCode)}/.state.json";

    /// <param name="Key">The dataset's <see cref="KeyOf"/> when its entries were computed.</param>
    /// <param name="Issues">The warnings of reading its values (unknown places or indicators), repeated when they are copied.</param>
    public sealed record DatasetState(string Id, string Key, IReadOnlyList<BuildIssue> Issues);

    public sealed record LevelHash(string Level, string Hash);

    /// <summary>The state in a file, or null when there is none or it cannot be read (then everything is rebuilt).</summary>
    public static PlaceFilesState? Read(byte[]? bytes)
    {
        if (bytes is null)
        {
            return null;
        }

        try
        {
            return JsonSerializer.Deserialize<PlaceFilesState>(bytes, Compact);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public byte[] ToBytes() => JsonSerializer.SerializeToUtf8Bytes(this, Compact);

    /// <summary>
    /// The entry format: <see cref="FormatVersion"/>, the band rules and the member names and types of the place file's
    /// records, so a contract change rebuilds every file without anyone remembering to bump the version; and the hash of
    /// the code the entries are computed by (the pipeline's places code group, ADR-0038), so a code change does too.
    /// </summary>
    public static string FormatOf(string code = "")
    {
        var shape = new StringBuilder($"{FormatVersion};bands {PopulationBands.Of}/{PopulationBands.MinimumPlaces};code {code};");
        foreach (var type in new[] { typeof(PlaceArtifact), typeof(PlacePeers), typeof(PopulationBand), typeof(PlaceDataset), typeof(PlaceIndicator), typeof(PlaceLatest) })
        {
            shape.Append(type.Name).Append('(');
            foreach (var property in type.GetProperties())
            {
                shape.Append(property.Name).Append(':').Append(property.PropertyType).Append(',');
            }

            shape.Append(')');
        }

        return Hash(Encoding.UTF8.GetBytes(shape.ToString()));
    }

    /// <summary>The geography's hash: what the ranks' peers, the country value and every file's header come from.</summary>
    public static string GeographyOf(IReadOnlyList<GeoEntity> places) => Hash(JsonSerializer.SerializeToUtf8Bytes(places, Compact));

    /// <summary>
    /// What a dataset's entries depend on besides the geography and the bands: its version (values, credits) and the
    /// indicators' ids, directions and decimals and the coverage-gap and small-group flags, which rank, order and round the latest
    /// values but are not part of the version.
    /// </summary>
    /// <remarks>
    /// A modelled indicator (ADR-0041) adds its kind and scenario, and the dataset's key the build year, which picks the
    /// period of its latest values (<see cref="ModelledPeriods"/>); observed datasets' keys are as before. An indicator
    /// that is not ranked (sensitive or categorical, ADR-0048, <see cref="PlaceRankPolicy"/>) adds "unranked" and whether
    /// it is categorical, so marking one recomputes its entries; other keys are unchanged.
    /// </remarks>
    public static string KeyOf(DatasetInfo dataset, int? buildYear = null)
    {
        ArgumentNullException.ThrowIfNull(dataset);
        var meta = new
        {
            indicators = dataset.Indicators.Select(i => IndicatorKey(i, dataset.Indicators)),
            gaps = (dataset.Flags ?? []).Where(f => f.CoverageGap == true || f.SmallGroup == true).Select(f => f.Code).Order(StringComparer.Ordinal),
        };
        var year = buildYear is { } y && dataset.Indicators.Any(ModelledPeriods.IsModelled) ? $":y{y}" : "";
        return $"{dataset.Version}:{Hash(JsonSerializer.SerializeToUtf8Bytes(meta, Compact))}{year}";
    }

    private static object?[] IndicatorKey(IndicatorDefinition i, IReadOnlyList<IndicatorDefinition> all)
    {
        object?[] key = ModelledPeriods.IsModelled(i)
            ? [i.Id, i.Direction, i.Decimals, i.Kind, i.Scenario]
            : [i.Id, i.Direction, i.Decimals];
        return PlaceRankPolicy.IsRanked(i, all) ? key : [.. key, "unranked", PlaceRankPolicy.IsCategorical(i)];
    }

    /// <summary>
    /// The population bands' inputs: each of the pack's population indicators with its dataset's key, or "-" when the
    /// catalog does not have it. The bands also depend on the geography, which is checked on its own.
    /// </summary>
    public static string BandsOf(IReadOnlyList<IndicatorRef> populationIndicators, IReadOnlyList<DatasetInfo> datasets)
    {
        ArgumentNullException.ThrowIfNull(populationIndicators);
        var keys = populationIndicators.Select(r =>
            $"{r.DatasetId}/{r.IndicatorId}={(datasets.FirstOrDefault(d => d.Id == r.DatasetId) is { } d ? KeyOf(d) : "-")}");
        return Hash(Encoding.UTF8.GetBytes(string.Join('\n', keys)));
    }

    /// <summary>The files' hash: every path and version, in path order.</summary>
    public static string FilesOf(IEnumerable<(string Path, string Version)> files) =>
        Hash(Encoding.UTF8.GetBytes(string.Concat(files.OrderBy(f => f.Path, StringComparer.Ordinal).Select(f => $"{f.Path}\t{f.Version}\n"))));

    /// <summary>The first 16 hex digits of the SHA-256.</summary>
    public static string Hash(byte[] bytes) => Convert.ToHexStringLower(SHA256.HashData(bytes))[..16];
}
