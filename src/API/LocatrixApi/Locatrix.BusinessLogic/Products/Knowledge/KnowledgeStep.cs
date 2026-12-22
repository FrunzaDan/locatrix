using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Localisation;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Products.Checks;
using Locatrix.BusinessLogic.Products.Content;
using Locatrix.BusinessLogic.Products.Links;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Products.Knowledge;

/// <summary>
/// The knowledge file of every country (ADR-0100), <c>knowledge/&lt;CC&gt;.json</c>: its indicators' concepts, the relations
/// between them (<see cref="RelationSources"/>) and its themes. One report step, <c>knowledge</c>, after the links and
/// checks it reads; kept when those, the datasets, the country's files and the code are unchanged (ADR-0038). A relation
/// that names an unpublished indicator or a pair that may not be shown together is left out and counted; an entry of the
/// country's files with a problem is left out and reported; indicators no concept reaches are listed, so new data that
/// is not connected yet is seen. A country without knowledge files still gets its relations.
/// </summary>
public sealed class KnowledgeStep : IPipelineStep, ICountryFileStep
{
    /// <summary>The report step's id and kind; also an id <c>--only</c> accepts.</summary>
    public const string StepId = "knowledge";

    /// <summary>Error: a knowledge file that cannot be read, or an entry left out.</summary>
    public const string InvalidCode = "knowledge.invalid";

    /// <summary>Warning: a pattern that matches no published indicator, or two concepts that name one equally closely.</summary>
    public const string PatternCode = "knowledge.pattern";

    /// <summary>Info: a country's counts (concepts, indicators in one, relations per kind, the file's size).</summary>
    public const string SummaryCode = "knowledge.summary";

    /// <summary>Info: a dataset with indicators in no concept, with their number and the first ids.</summary>
    public const string NoConceptCode = "knowledge.no-concept";

    /// <summary>Info: relations left out, per kind and reason.</summary>
    public const string LeftOutCode = "knowledge.left-out";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    private readonly IArtifactStore _store;
    private readonly IReadOnlyList<ICountryPack> _countries;
    private readonly IReadOnlyList<ContentFileText> _files;
    private readonly IReadOnlyList<RatioDatasetSpec> _ratios;
    private readonly IReadOnlyList<string> _languages;

    public KnowledgeStep(IArtifactStore store, IEnumerable<ICountryPack> countries)
        : this(store, countries, KnowledgeFiles.EmbeddedFiles(countries), DatasetSpecs.Embedded.Of<RatioDatasetSpec>(), [LocalisedText.English, .. TextTranslations.EmbeddedLanguages])
    {
    }

    /// <param name="files">The knowledge files and example questions (tests give their own).</param>
    /// <param name="languages">The catalog's languages, English first: every text needs each.</param>
    public KnowledgeStep(
        IArtifactStore store, IEnumerable<ICountryPack> countries, IReadOnlyList<ContentFileText> files, IReadOnlyList<RatioDatasetSpec> ratios, IReadOnlyList<string> languages)
    {
        ArgumentNullException.ThrowIfNull(countries);
        _store = store ?? throw new ArgumentNullException(nameof(store));
        _countries = [.. countries];
        _files = files ?? throw new ArgumentNullException(nameof(files));
        _ratios = ratios ?? throw new ArgumentNullException(nameof(ratios));
        _languages = languages ?? throw new ArgumentNullException(nameof(languages));
    }

    string IPipelineStep.Id => StepId;

    /// <summary>After the checks and the links, whose files it reads.</summary>
    public PipelinePhase Phase => PipelinePhase.Content;

    public bool Active => _countries.Count > 0;

    /// <summary>The published path of a country's knowledge, relative to the data root.</summary>
    public static string FileOf(string countryCode) => $"knowledge/{countryCode}.json";

    public IReadOnlyList<string> Files => [.. _countries.Select(c => FileOf(c.Code))];

    /// <summary>Every dataset, and the two products it reads (ADR-0034).</summary>
    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps)
    {
        ArgumentNullException.ThrowIfNull(steps);
        return steps.Where(s => s.Phase is PipelinePhase.Datasets or PipelinePhase.Derived || s.Id is LinksStep.StepId or ChecksStep.StepId)
            .Select(s => s.Id).ToHashSet(StringComparer.Ordinal);
    }

    public async Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (!context.Executor.SelectOrCarry(StepId))
        {
            return;
        }

        await context.Executor.KeepOrRunAsync(new StepWork(
            StepId, StepId, Fingerprint(context.Datasets), Files, ReadsSources: false,
            reason => context.Logger.LogInformation("Joining what the indicators measure and how they connect ({Reason})", reason),
            ex => context.Logger.LogError(ex, "The knowledge step failed."),
            (_, _) => Task.FromResult(Run(context.Datasets, context.BuildTime))), ct);
    }

    /// <summary>The country's knowledge file when one is published.</summary>
    public CountryInfo WithCountryFile(CountryInfo country, ArtifactPublisher publisher)
    {
        ArgumentNullException.ThrowIfNull(country);
        ArgumentNullException.ThrowIfNull(publisher);
        return _countries.Any(c => c.Code == country.Code) && publisher.Exists(FileOf(country.Code))
            ? country with { Knowledge = FileOf(country.Code) }
            : country;
    }

    /// <summary>
    /// What the files are made from (ADR-0038): the code, the country's files, the ratios' inputs (in the modules' code and
    /// the ratio datasets' versions), every dataset, and the links and checks files as published now.
    /// </summary>
    public FingerprintParts Fingerprint(IReadOnlyList<DatasetInfo> datasets)
    {
        ArgumentNullException.ThrowIfNull(datasets);
        var ratios = new StringBuilder();
        foreach (var relation in _ratios.SelectMany(s => s.Ratios.Select(r => $"{s.Id}/{r.Indicator.Id}={r.Numerator.Describe()}:{r.Denominator.Describe()}")).Order(StringComparer.Ordinal))
        {
            ratios.Append(relation).Append('\n');
        }

        return new FingerprintParts(StepCode.HashOf(typeof(KnowledgeStep)), $"{string.Join(" ", _countries.Select(c => c.Code).Order(StringComparer.Ordinal))} {string.Join(" ", _languages)}")
        {
            Spec = $"{ContentFiles.Hash(_files)} {Hash(Encoding.UTF8.GetBytes(ratios.ToString()))}",
            Datasets = datasets.ToDictionary(d => d.Id, d => StepFingerprint.DatasetPart(d), StringComparer.Ordinal),
            Other = new Dictionary<string, string>(StringComparer.Ordinal)
            {
                [LinksStep.FileName] = _store.Read(LinksStep.FileName) is { } links ? Hash(links) : "-",
                [ChecksStep.FileName] = _store.Read(ChecksStep.FileName) is { } checks ? Hash(checks) : "-",
            },
        };
    }

    /// <summary>Joins every country's knowledge and writes its file unless its content is unchanged.</summary>
    public BuildStepResult Run(IReadOnlyList<DatasetInfo> datasets, DateTimeOffset buildTime)
    {
        ArgumentNullException.ThrowIfNull(datasets);
        var timer = Stopwatch.StartNew();
        var issues = new IssueLog();
        var links = Product<LinksArtifact>(LinksStep.FileName, issues);
        var checks = Product<ChecksArtifact>(ChecksStep.FileName, issues);
        int read = 0, published = 0;
        foreach (var code in _countries.Select(c => c.Code))
        {
            var own = datasets.Where(d => d.CountryCode == code).OrderBy(d => d.Id, StringComparer.Ordinal).ToList();
            var checker = new KnowledgeChecks(code, own, _languages, issues);
            var concepts = checker.Concepts(File<ConceptsContentFile>(code, KnowledgeFiles.Concepts, issues)?.Concepts ?? [], PathOf(code, KnowledgeFiles.Concepts));
            var match = ConceptMatcher.Match(concepts, own, _ratios);
            var named = checker.Published(concepts, match);
            var themes = checker.Themes(File<ThemesContentFile>(code, KnowledgeFiles.Themes, issues)?.Themes ?? [], named, PathOf(code, KnowledgeFiles.Themes));
            var examples = File<CorrelationsContentFile>(code, ContentFiles.Correlations, issues)?.Correlations ?? [];
            var inputs = new RelationInputs(code, own, _ratios, links, checks, examples);
            var groups = RelationSources.All.Select(s => checker.Relations(s, inputs, ref read)).Where(g => g.Relations.Count > 0).ToList();
            published += groups.Sum(g => g.Relations.Count);
            Write(new KnowledgeArtifact(KnowledgeArtifact.CurrentSchemaVersion, "", code, named, groups, themes), buildTime, own, match, issues);
        }

        var status = issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published;
        return new BuildStepResult(StepId, StepId, status, buildTime, timer.ElapsedMilliseconds, read, published, issues.Issues);
    }

    private void Write(KnowledgeArtifact artifact, DateTimeOffset buildTime, List<DatasetInfo> datasets, ConceptMatch match, IssueLog issues)
    {
        var path = FileOf(artifact.CountryCode);
        var hash = Hash(JsonSerializer.SerializeToUtf8Bytes(artifact, Json))[..8];
        if (VersionOf(path)?.EndsWith($"-{hash}", StringComparison.Ordinal) != true)
        {
            _store.Write(path, JsonSerializer.SerializeToUtf8Bytes(
                artifact with { Version = string.Create(CultureInfo.InvariantCulture, $"{buildTime.UtcDateTime:yyyyMMdd}-{hash}") }, Json));
        }

        var indicators = datasets.Sum(d => d.Indicators.Count);
        issues.Info(SummaryCode, string.Create(CultureInfo.InvariantCulture,
            $"{artifact.CountryCode}: {artifact.Concepts.Count} concepts hold {match.Of.Count} of {indicators} indicators ({match.Inherited} through what they are made of); " +
            $"{string.Join(", ", artifact.Relations.Select(g => $"{g.Relations.Count} {g.Kind}"))}; {artifact.Themes.Count} themes; {_store.Read(path)!.Length:N0} bytes."),
            artifact.CountryCode);
        foreach (var dataset in datasets)
        {
            var without = dataset.Indicators.Where(i => !match.Of.ContainsKey(new IndicatorKey(dataset.Id, i.Id))).Select(i => i.Id).ToList();
            if (without.Count > 0)
            {
                issues.Info(NoConceptCode,
                    $"{dataset.Id}: {without.Count} of {dataset.Indicators.Count} indicators are in no concept ({string.Join(", ", without.Take(3))}{(without.Count > 3 ? ", …" : "")}).",
                    dataset.Id);
            }
        }
    }

    private string? VersionOf(string path)
    {
        if (_store.Read(path) is not { } stored)
        {
            return null;
        }

        try
        {
            using var document = JsonDocument.Parse(stored);
            return document.RootElement.GetProperty("version").GetString();
        }
        catch (Exception ex) when (ex is JsonException or KeyNotFoundException or InvalidOperationException)
        {
            return null; // An unreadable old file is replaced.
        }
    }

    /// <summary>A file another step published; missing: its relations are absent (the country may have none); unreadable: an error.</summary>
    private T? Product<T>(string path, IssueLog issues)
        where T : class
    {
        try
        {
            return _store.Read(path) is { } bytes ? JsonSerializer.Deserialize<T>(bytes, Json) : null;
        }
        catch (JsonException ex)
        {
            issues.Error(InvalidCode, $"{path} could not be read ({ex.Message}): its relations are left out.", path);
            return null;
        }
    }

    private T? File<T>(string code, string name, IssueLog issues)
        where T : class
    {
        if (_files.FirstOrDefault(f => f.CountryCode == code && ContentFiles.NameOf(f) == name) is not { } file)
        {
            return null;
        }

        try
        {
            return ContentFiles.Read<T>(file);
        }
        catch (InvalidDataException ex)
        {
            issues.Error(InvalidCode, $"{ex.Message} Nothing of it is used.", code);
            return null;
        }
    }

    private string PathOf(string code, string name) => _files.FirstOrDefault(f => f.CountryCode == code && ContentFiles.NameOf(f) == name)?.Path ?? name;

    private static string Hash(byte[] bytes) => Convert.ToHexStringLower(SHA256.HashData(bytes));
}
