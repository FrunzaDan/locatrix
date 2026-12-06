using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Localisation;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Core.Specs;

/// <summary>
/// Reads and checks the dataset spec files (ADR-0031, ADR-0060). The file's <c>kind</c> names its
/// <see cref="ISpecKind"/> in <see cref="SpecKindRegistry"/> (an unknown kind is an error), which deserialises it strictly
/// (no unknown member, every required member present, no null where none is allowed) and checks its own members; the
/// loader checks what every kind shares: the path, the id against the file name and country, the category against the
/// folder, unique ids, one translation per English text and the declared checks. Any problem throws a
/// <see cref="InvalidDataException"/> whose message starts with "Dataset spec &lt;file&gt;:".
/// </summary>
public static partial class DatasetSpecLoader
{
    private const string ResourcePrefix = "Locatrix.BusinessLogic.";

    internal static readonly JsonSerializerOptions Strict = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = false,
        UnmappedMemberHandling = System.Text.Json.Serialization.JsonUnmappedMemberHandling.Disallow,
        RespectNullableAnnotations = true,
        RespectRequiredConstructorParameters = true,
        AllowDuplicateProperties = false,
        ReadCommentHandling = JsonCommentHandling.Disallow,
        AllowTrailingCommas = false,
    };

    internal static readonly IReadOnlySet<string> KnownCategories = ConstantsOf(typeof(Categories));
    internal static readonly IReadOnlySet<string> KnownSensitivities = ConstantsOf(typeof(IndicatorSensitivity));
    internal static readonly IReadOnlySet<string> KnownMoneyBases = ConstantsOf(typeof(IndicatorMoneyBasis));
    internal static readonly IReadOnlySet<string> KnownLevels = ConstantsOf(typeof(GeoLevels));
    internal static readonly IReadOnlySet<string> KnownResolutions = ConstantsOf(typeof(TemporalResolution));
    internal static readonly IReadOnlySet<string> KnownAggregations = ConstantsOf(typeof(Aggregation));
    internal static readonly IReadOnlySet<string> KnownDirections = ConstantsOf(typeof(IndicatorDirection));
    internal static readonly IReadOnlySet<string> KnownConcepts = ConstantsOf(typeof(IndicatorConcept));
    internal static readonly IReadOnlySet<string> KnownKinds = ConstantsOf(typeof(IndicatorKind));

    /// <summary>The embedded spec files: (path from the project folder, e.g. "Countries/RO/Specs/housing/x.json", JSON).</summary>
    public static IReadOnlyList<(string Path, string Json)> EmbeddedFiles()
    {
        var assembly = typeof(DatasetSpecLoader).Assembly;
        return
        [
            .. assembly.GetManifestResourceNames()
                .Where(n => n.StartsWith(ResourcePrefix, StringComparison.Ordinal) && n.EndsWith(".json", StringComparison.Ordinal))
                .Select(n => (Path: n[ResourcePrefix.Length..].Replace('\\', '/'), Name: n))
                // Only Countries/<CC>/Specs/**: a country's other content (checks.json, scenes.json) has its own loader.
                .Where(f => f.Path.StartsWith("Countries/", StringComparison.Ordinal) && f.Path.Contains("/Specs/", StringComparison.Ordinal))
                .OrderBy(f => f.Path, StringComparer.Ordinal)
                .Select(f => (f.Path, Read(assembly, f.Name))),
        ];
    }

    private static string Read(Assembly assembly, string name)
    {
        using var stream = assembly.GetManifestResourceStream(name) ?? throw new InvalidOperationException($"Embedded spec {name} is missing.");
        using var reader = new StreamReader(stream, Encoding.UTF8);
        return reader.ReadToEnd();
    }

    /// <summary>
    /// Loads spec files given as (path, JSON); the path must be <c>Countries/&lt;CC&gt;/Specs/&lt;category&gt;/&lt;id&gt;.json</c>.
    /// <paramref name="languages"/> are the catalog's other languages: every translatable text needs each of them.
    /// </summary>
    public static DatasetSpecs Load(IEnumerable<(string Path, string Json)> files, IReadOnlyCollection<string> languages)
    {
        ArgumentNullException.ThrowIfNull(files);
        ArgumentNullException.ThrowIfNull(languages);
        var infos = new List<DatasetSpecFileInfo>();
        var byId = new Dictionary<string, object>(StringComparer.Ordinal);
        var translations = new List<InlineTranslation>();
        var checks = new Dictionary<string, DatasetChecks>(StringComparer.Ordinal);
        var seenIds = new Dictionary<string, string>(StringComparer.Ordinal);
        var seenTexts = new Dictionary<(string Language, string English), (string Text, string File)>();

        foreach (var (path, json) in files)
        {
            var check = new SpecFileChecker(path, languages);
            var (countryCode, category, fileId) = check.Location();
            var kind = check.KindOf(json);
            // The kind reads and checks its own members; the rest is common to every kind.
            var loaded = SpecKindRegistry.Find(kind)!.Load(json, check);
            check.Declared(loaded.Id, loaded.Checks, loaded.Indicators);
            var (id, specCategory) = (loaded.Id, loaded.Category);
            check.That(id == fileId, $"id '{id}' must be the file name ('{fileId}').");
            check.That(id.StartsWith(countryCode.ToLowerInvariant() + "-", StringComparison.Ordinal),
                $"id '{id}' must start with the country code of its folder ('{countryCode.ToLowerInvariant()}-').");
            check.That(specCategory == category, $"category '{specCategory}' must be the name of its folder ('{category}').");
            if (seenIds.TryGetValue(id, out var other))
            {
                check.Fail($"dataset id '{id}' is also used by {other}.");
            }

            seenIds[id] = path;
            foreach (var translation in check.Translations)
            {
                if (seenTexts.TryGetValue((translation.Language, translation.English), out var earlier))
                {
                    check.That(earlier.Text == translation.Translation,
                        $"\"{Short(translation.English)}\" has another '{translation.Language}' text in {earlier.File} (\"{Short(earlier.Text)}\"); one English text has one translation.");
                    continue;
                }

                seenTexts[(translation.Language, translation.English)] = (translation.Translation, path);
                translations.Add(translation);
            }

            if (check.Checks is { } declared)
            {
                checks[id] = declared;
            }

            byId[id] = loaded.Spec;
            infos.Add(new DatasetSpecFileInfo(path, countryCode, kind, id));
        }

        return new DatasetSpecs(infos, byId, translations, checks);
    }

    /// <summary>A spec file that cannot be used: the build stops before any download, naming the file and the problem.</summary>
    public static InvalidDataException Problem(string file, string problem) => new($"Dataset spec {file}: {problem}");

    internal static string Short(string text) => text.Length <= 80 ? text : text[..80] + "…";

    internal static HashSet<string> ConstantsOf(Type type) =>
    [
        .. type.GetFields(BindingFlags.Public | BindingFlags.Static)
            .Where(f => f.IsLiteral && f.FieldType == typeof(string))
            .Select(f => (string)f.GetRawConstantValue()!),
    ];

    [GeneratedRegex("^Countries/(?<cc>[A-Z]{2})/Specs/(?<category>[a-z][a-z0-9-]*)/(?<id>[^/]+)\\.json$")]
    internal static partial Regex PathRegex();

    [GeneratedRegex("^[a-z][a-z0-9]*(-[a-z0-9]+)*$")]
    internal static partial Regex DatasetIdRegex();

    [GeneratedRegex("^[a-z][a-z0-9]*(_[a-z0-9]+)*$")]
    internal static partial Regex CodeRegex();

    [GeneratedRegex("^[A-Z]{3}[0-9]{3,4}[A-Z]?$")]
    internal static partial Regex TempoMatrixRegex();

    [GeneratedRegex("^[a-z]{2}$")]
    internal static partial Regex LanguageRegex();
}
