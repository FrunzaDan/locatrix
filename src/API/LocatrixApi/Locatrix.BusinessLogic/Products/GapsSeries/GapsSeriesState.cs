using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.GapsSeries;

/// <summary>
/// What a country's Gaps files were computed from, kept next to them in <c>gaps/&lt;CC&gt;/.state.json</c> (a dot file, as
/// the place files': not an artifact the web app reads, left out of the schema check). A run reuses a dataset's files when
/// the code, the country's places and the dataset's own key (<see cref="KeyOf"/>) are the recorded ones and every file is
/// there with its recorded SHA-256; so a state left by an interrupted run never vouches for a file it does not describe.
/// </summary>
/// <param name="Code">The computing code (<see cref="CodeOf"/>).</param>
/// <param name="Places">Hash of the levels' places in order (<see cref="PlacesOf"/>).</param>
/// <param name="Datasets">Each dataset read without a problem, by id: one that could not be read (or whose population could not) is tried again.</param>
public sealed record GapsSeriesState(string Code, string Places, IReadOnlyList<GapsSeriesState.DatasetState> Datasets)
{
    /// <summary>
    /// The computation's version (ADR-0071): bump it in the same change as anything outside <see cref="CodePaths"/> that
    /// may change a file (and add the new pinned hash in <c>GapsSeriesStepTests.Golden</c>, which fails until then).
    /// 2: the observations are read from series, and other datasets than before are published per year (contract 5).
    /// </summary>
    public const int AnalysisVersion = 2;

    /// <summary>
    /// The code the files are computed by: this folder and the published records. What comes from elsewhere is keyed by
    /// value: the places, the credits, the dataset's catalog entry and the populations.
    /// </summary>
    public static readonly IReadOnlyList<string> CodePaths =
    [
        "Locatrix.BusinessLogic/Products/GapsSeries/",
        "Locatrix.Domain/Build/GapsSeries.cs",
    ];

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
        RespectNullableAnnotations = true,
        RespectRequiredConstructorParameters = true,
    };

    /// <summary>The code part: <see cref="StepCode.AnalysisHash(int, IReadOnlyList{string}, IReadOnlyList{string})"/> and the contract version the files state.</summary>
    public static string CodeOf { get; } = $"{StepCode.AnalysisHash(AnalysisVersion, CodePaths, [])} contract {GapsSeriesArtifact.CurrentSchemaVersion}";

    /// <param name="Key">The dataset's <see cref="KeyOf"/> when its files were computed.</param>
    /// <param name="OneFile">Published as one file: read once to find out, no file here.</param>
    /// <param name="Values">The values the files were computed from.</param>
    /// <param name="Periods">Periods over every indicator and level.</param>
    /// <param name="WeightedSeries">Indicator series also weighted by population.</param>
    /// <param name="Issues">The issues of computing the files, reported again when they are reused.</param>
    /// <param name="Files">The dataset's files, by level.</param>
    public sealed record DatasetState(
        string Id, string Key, bool OneFile, int Values, int Periods, int WeightedSeries, IReadOnlyList<BuildIssue> Issues, IReadOnlyList<FileState> Files);

    /// <param name="Sha256">The SHA-256 of the file's bytes.</param>
    /// <param name="Indicators">Indicators in the file.</param>
    public sealed record FileState(string Level, string Path, string Sha256, int Indicators);

    /// <summary>The state's path, next to the level folders.</summary>
    public static string PathOf(string countryCode) => $"gaps/{countryCode}/.state.json";

    /// <summary>The state in a file, or null when there is none or it cannot be read (then every dataset is computed).</summary>
    public static GapsSeriesState? Read(byte[]? bytes)
    {
        if (bytes is null)
        {
            return null;
        }

        try
        {
            return JsonSerializer.Deserialize<GapsSeriesState>(bytes, Json);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public byte[] ToBytes() => JsonSerializer.SerializeToUtf8Bytes(this, Json);

    /// <summary>The places' hash: each level with its place ids, in the order the sums follow. Nothing else of the geography is read.</summary>
    public static string PlacesOf(IEnumerable<KeyValuePair<string, List<string>>> levels)
    {
        ArgumentNullException.ThrowIfNull(levels);
        return Hash(string.Concat(levels.Select(l => $"{l.Key}\t{string.Join(' ', l.Value)}\n")));
    }

    /// <summary>
    /// Every population of the country a rate could be weighted by, in catalog order (the last tie-break of
    /// <see cref="GapsWeights.PopulationsAt"/>): its dataset part, periods, levels and file.
    /// </summary>
    public static string PopulationsOf(IReadOnlyList<DatasetInfo> datasets, string countryCode)
    {
        ArgumentNullException.ThrowIfNull(datasets);
        return Hash(string.Concat(datasets
            .Where(d => d.CountryCode == countryCode && d.Indicators.Any(i => i.Concept is { } c && GapsWeights.PopulationConcepts.Contains(c)))
            .Select(d => $"{d.Id}\t{StepFingerprint.DatasetPart(d)}\t{string.Join(' ', d.Periods)}\t{string.Join(' ', d.GeoLevels)}\t{d.ObservationsPath}\n")));
    }

    /// <summary>
    /// What a dataset's files depend on besides the code and the places: its fingerprint part (version, status, indicator
    /// definitions, flag meanings, category, licence), its levels, file and credits, and, when it has a rate the tab
    /// weights, the <paramref name="populations"/> (<see cref="PopulationsOf"/>).
    /// </summary>
    public static string KeyOf(DatasetInfo dataset, ArtifactCredits credits, string populations)
    {
        ArgumentNullException.ThrowIfNull(dataset);
        var weighted = dataset.Indicators.Any(i => GapsSeriesStep.IsRanked(i) && GapsWeights.IsRate(i));
        return Hash(string.Join('\n',
            StepFingerprint.DatasetPart(dataset), dataset.ObservationsPath, string.Join(' ', dataset.GeoLevels), string.Join(' ', dataset.SourceIds),
            JsonSerializer.Serialize(credits, Json), weighted ? populations : "-"));
    }

    private static string Hash(string text) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text)));
}
