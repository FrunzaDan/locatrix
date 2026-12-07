using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Localisation;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Products.Checks;

/// <summary>A country's checks file as embedded: its path, the pack's country code and the JSON.</summary>
public sealed record ChecksFileText(string Path, string CountryCode, string Json);

/// <summary>
/// Reads and checks the two-source checks files (ADR-0042), like the dataset spec files (ADR-0031): strict
/// deserialisation (no unknown member, every required member, no null where none is allowed), then ids, levels, tests,
/// period rules and a text in every catalog language. Any problem throws an <see cref="InvalidDataException"/> whose
/// message starts with "Checks file &lt;file&gt;:", so the CLI stops at start-up (exit 2) before any download.
/// </summary>
public static partial class ChecksLoader
{
    private const string ResourcePrefix = "Locatrix.BusinessLogic.";

    private static readonly JsonSerializerOptions Strict = new()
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

    private static readonly IReadOnlySet<string> KnownLevels = ConstantsOf(typeof(GeoLevels));
    private static readonly IReadOnlySet<string> KnownTests = ConstantsOf(typeof(CheckTests));

    /// <summary>The checks file of every pack that names one (<see cref="ICountryPack.ChecksFile"/>), as embedded.</summary>
    /// <exception cref="InvalidDataException">A pack names a file that is not embedded.</exception>
    public static IReadOnlyList<ChecksFileText> EmbeddedFiles(IEnumerable<ICountryPack> packs)
    {
        ArgumentNullException.ThrowIfNull(packs);
        var assembly = typeof(ChecksLoader).Assembly;
        var resources = assembly.GetManifestResourceNames()
            .Where(n => n.StartsWith(ResourcePrefix, StringComparison.Ordinal))
            .ToDictionary(n => n[ResourcePrefix.Length..].Replace('\\', '/'), n => n, StringComparer.Ordinal);
        var files = new List<ChecksFileText>();
        foreach (var pack in packs)
        {
            if (pack.ChecksFile is not { } path)
            {
                continue;
            }

            if (!resources.TryGetValue(path, out var name))
            {
                throw Problem(path, $"the {pack.Name} pack names it, but it is not embedded in the pipeline (Locatrix.BusinessLogic.csproj).");
            }

            files.Add(new ChecksFileText(path, pack.Code, Read(assembly, name)));
        }

        return files;
    }

    /// <summary>The checks of the given files, every one checked; <paramref name="languages"/> are the other catalog languages.</summary>
    public static IReadOnlyList<CheckDeclaration> Load(IEnumerable<ChecksFileText> files, IReadOnlyCollection<string> languages)
    {
        ArgumentNullException.ThrowIfNull(files);
        ArgumentNullException.ThrowIfNull(languages);
        var checks = new List<CheckDeclaration>();
        var seen = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var file in files)
        {
            var check = new Checker(file.Path, languages);
            check.That(PathRegex().Match(file.Path) is { Success: true } match && match.Groups["cc"].Value == file.CountryCode,
                $"a checks file must be at Countries/{file.CountryCode}/checks.json.");
            var spec = check.Deserialize(file.Json);
            check.That(spec.Checks.Count > 0, "'checks' is empty.");
            foreach (var c in spec.Checks)
            {
                var declaration = check.Check(c, file.CountryCode);
                if (seen.TryGetValue(declaration.Id, out var other))
                {
                    check.Fail($"check id '{declaration.Id}' is also used in {other}.");
                }

                seen[declaration.Id] = file.Path;
                checks.Add(declaration);
            }
        }

        return checks;
    }

    /// <summary>
    /// Checks every side against what the pipeline can build, when it is put together (as the ratio inputs,
    /// <c>Ratios/RatioInputCheck</c>): the dataset is built by some builder and has each indicator. Whether a build
    /// actually published it is found when the step runs (a warning, the check skipped).
    /// </summary>
    /// <param name="buildable">Dataset id → the indicator ids its builder can publish.</param>
    public static void CheckInputs(IReadOnlyList<CheckDeclaration> checks, IReadOnlyDictionary<string, IReadOnlyCollection<string>> buildable)
    {
        ArgumentNullException.ThrowIfNull(checks);
        ArgumentNullException.ThrowIfNull(buildable);
        foreach (var check in checks)
        {
            foreach (var (role, side) in new[] { ("a", check.A), ("b", check.B) })
            {
                if (!buildable.TryGetValue(side.DatasetId, out var indicators))
                {
                    throw Problem(check.File, $"check {check.Id}: side {role} dataset '{side.DatasetId}' is not built by the pipeline (no builder or spec file has this id).");
                }

                var missing = side.Indicators.Where(i => !indicators.Contains(i, StringComparer.Ordinal)).ToList();
                if (missing.Count > 0)
                {
                    throw Problem(check.File,
                        $"check {check.Id}: side {role} indicator{(missing.Count == 1 ? "" : "s")} {string.Join(", ", missing.Select(m => $"'{m}'"))} not in dataset '{side.DatasetId}'.");
                }
            }
        }
    }

    /// <summary>SHA-256 of the files' JSON, in order: the "spec" part of the step's fingerprint (ADR-0038).</summary>
    public static string Hash(IEnumerable<ChecksFileText> files)
    {
        ArgumentNullException.ThrowIfNull(files);
        var text = new StringBuilder();
        foreach (var file in files)
        {
            text.Append(file.Path).Append('\n').Append(file.Json).Append('\n');
        }

        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text.ToString())));
    }

    /// <summary>A checks file that cannot be used: the build stops before any download, naming the file and the problem.</summary>
    public static InvalidDataException Problem(string file, string problem) => new($"Checks file {file}: {problem}");

    private static string Read(Assembly assembly, string name)
    {
        using var stream = assembly.GetManifestResourceStream(name) ?? throw new InvalidOperationException($"Embedded file {name} is missing.");
        using var reader = new StreamReader(stream, Encoding.UTF8);
        return reader.ReadToEnd();
    }

    private static HashSet<string> ConstantsOf(Type type) =>
    [
        .. type.GetFields(BindingFlags.Public | BindingFlags.Static)
            .Where(f => f.IsLiteral && f.FieldType == typeof(string))
            .Select(f => (string)f.GetRawConstantValue()!),
    ];

    [GeneratedRegex("^Countries/(?<cc>[A-Z]{2})/checks\\.json$")]
    private static partial Regex PathRegex();

    [GeneratedRegex("^[a-z][a-z0-9]*(-[a-z0-9]+)*$")]
    private static partial Regex IdRegex();

    [GeneratedRegex("^[a-z][a-z0-9]*(_[a-z0-9]+)*$")]
    private static partial Regex CodeRegex();

    [GeneratedRegex("^[a-z]{2}$")]
    private static partial Regex LanguageRegex();

    /// <summary>The checks of one file; every failure names it.</summary>
    private sealed class Checker(string path, IReadOnlyCollection<string> languages)
    {
        public void Fail(string problem) => throw Problem(path, problem);

        public void That(bool condition, string problem)
        {
            if (!condition)
            {
                Fail(problem);
            }
        }

        public ChecksSpecFile Deserialize(string json)
        {
            try
            {
                return JsonSerializer.Deserialize<ChecksSpecFile>(json, Strict) ?? throw Problem(path, "the file is empty.");
            }
            catch (JsonException ex)
            {
                Fail(ex.Message);
                throw;
            }
        }

        public CheckDeclaration Check(CheckSpecFile spec, string countryCode)
        {
            var prefix = countryCode.ToLowerInvariant() + "-";
            That(IdRegex().IsMatch(spec.Id) && spec.Id.StartsWith(prefix, StringComparison.Ordinal),
                $"check id '{spec.Id}' must be lower-case words joined by '-', starting with '{prefix}'.");
            var where = $"check {spec.Id}";
            That(KnownLevels.Contains(spec.Level),
                $"{where}: unknown level '{spec.Level}'; known: {string.Join(", ", KnownLevels.Order(StringComparer.Ordinal))}.");
            That(CheckPeriodRules.All.Contains(spec.Periods, StringComparer.Ordinal),
                $"{where}: unknown period rule '{spec.Periods}'; known: {string.Join(", ", CheckPeriodRules.All)}.");
            That(spec.Tests.Count > 0, $"{where}: 'tests' is empty.");
            foreach (var test in spec.Tests)
            {
                That(KnownTests.Contains(test), $"{where}: unknown test '{test}'; known: {string.Join(", ", KnownTests.Order(StringComparer.Ordinal))}.");
            }

            That(spec.Tests.Distinct(StringComparer.Ordinal).Count() == spec.Tests.Count, $"{where}: a test is listed twice.");
            var a = Side(spec.A, $"{where} side a");
            var b = Side(spec.B, $"{where} side b");
            That(a.ToString() != b.ToString(), $"{where}: both sides are the same indicator.");
            var translations = new List<InlineTranslation>();
            var title = Text(spec.Title, $"{where} title", translations);
            var description = Text(spec.Description, $"{where} description", translations);
            return new CheckDeclaration(path, countryCode, spec.Id, title, description, spec.Level, spec.Periods, a, b, spec.Tests, translations);
        }

        private CheckSideDeclaration Side(CheckSideSpecFile side, string where)
        {
            That(IdRegex().IsMatch(side.DatasetId), $"{where}: '{side.DatasetId}' is not a dataset id.");
            var plus = side.Plus ?? [];
            That(side.Plus is null || plus.Count > 0, $"{where}: 'plus' is empty (leave it out).");
            foreach (var indicator in (IEnumerable<string>)[side.IndicatorId, .. plus])
            {
                That(CodeRegex().IsMatch(indicator), $"{where}: '{indicator}' is not an indicator id (lower_snake_case).");
            }

            That(plus.Append(side.IndicatorId).Distinct(StringComparer.Ordinal).Count() == plus.Count + 1, $"{where}: an indicator is listed twice.");
            return new CheckSideDeclaration(side.DatasetId, side.IndicatorId, plus);
        }

        private string Text(LocalisedText text, string where, List<InlineTranslation> translations)
        {
            var english = text.En;
            That(!string.IsNullOrWhiteSpace(english), $"{where} has no English ('en') text.");
            foreach (var (language, value) in text.ByLanguage)
            {
                That(LanguageRegex().IsMatch(language) && (language == LocalisedText.English || languages.Contains(language)),
                    $"{where}: '{language}' is not a catalog language ({string.Join(", ", [LocalisedText.English, .. languages])}).");
                That(!string.IsNullOrWhiteSpace(value), $"{where}: the '{language}' text is empty.");
            }

            foreach (var language in languages)
            {
                That(text.ByLanguage.ContainsKey(language), $"{where} needs its '{language}' text next to the English.");
                translations.Add(new InlineTranslation(language, english, text.ByLanguage[language], $"{path} ({where})"));
            }

            return english;
        }
    }
}
