using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.Domain.Content;

namespace Locatrix.BusinessLogic.Products.Content;

// The shapes of a country's content files (ADR-0063), read strictly like the spec files (ADR-0031): an unknown member, a
// missing required member or a null where none is allowed fails the file. dashboard.schema.json, correlations.schema.json
// and groups.schema.json (this folder) describe the same shapes for people and editors; ContentFilesTests keeps them in
// step. The dashboard's entries are the published records themselves; an example is kept with its texts in every language
// ({en, ro}) and published once per language as Domain's CorrelationExample and GroupsExample (ADR-0065).

/// <summary><c>Countries/&lt;CC&gt;/Content/dashboard.json</c>: the dashboard and the words of the levels.</summary>
public sealed record DashboardContentFile(
    IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>> LevelPlurals,
    IReadOnlyList<ContentKpi> Kpis,
    IReadOnlyList<ContentRanking> Rankings,
    string? Collation = null,
    IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>? CoverageLabels = null,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary><c>Countries/&lt;CC&gt;/Content/correlations.json</c>: the correlation tabs' examples, in gallery order.</summary>
public sealed record CorrelationsContentFile(
    IReadOnlyList<CorrelationEntry> Correlations,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary><c>Countries/&lt;CC&gt;/Content/groups.json</c>: the Groups tab's examples, in order.</summary>
public sealed record GroupsContentFile(
    IReadOnlyList<GroupsEntry> Groups,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>
/// A correlation example as editors keep it: <see cref="CorrelationExample"/> with each text in every catalog language
/// (<c>{"en": …, "ro": …}</c>); <see cref="In"/> gives the published example of one language.
/// </summary>
public sealed record CorrelationEntry(
    string Id,
    IReadOnlyDictionary<string, string> Title,
    IReadOnlyDictionary<string, string> Question,
    ContentAxis X,
    ContentAxis Y,
    string Level,
    IReadOnlyDictionary<string, string> LookFor,
    string? Theme = null,
    ContentAxis? Z = null,
    string? YFrom = null,
    string? Line = null,
    IReadOnlyList<IReadOnlyDictionary<string, string>>? Caveats = null)
{
    /// <summary>The published example in <paramref name="language"/> (the checks made sure every text has it).</summary>
    public CorrelationExample In(string language) => new(
        Id, Title[language], Question[language], X, Y, Level, LookFor[language], Theme, Z, YFrom, Line,
        Caveats is null ? null : [.. Caveats.Select(c => c[language])]);
}

/// <summary>A Groups example as editors keep it: <see cref="GroupsExample"/> with each text in every catalog language.</summary>
public sealed record GroupsEntry(
    string Id,
    IReadOnlyDictionary<string, string> Title,
    IReadOnlyDictionary<string, string> Question,
    ContentAxis Indicator,
    string Level,
    string By,
    IReadOnlyDictionary<string, string> LookFor,
    ContentAxis? ByIndicator = null,
    bool? PerInhabitant = null,
    bool? Within = null,
    IReadOnlyList<IReadOnlyDictionary<string, string>>? Caveats = null)
{
    /// <summary>The published example in <paramref name="language"/>.</summary>
    public GroupsExample In(string language) => new(
        Id, Title[language], Question[language], Indicator, Level, By, LookFor[language], ByIndicator, PerInhabitant, Within,
        Caveats is null ? null : [.. Caveats.Select(c => c[language])]);
}

/// <summary>One content file as embedded: the pack's country code, the file's path and its JSON.</summary>
public sealed record ContentFileText(string CountryCode, string Path, string Json);

/// <summary>Reads the content files of the packs (ADR-0063): embedded, strict, a problem named with the file.</summary>
public static class ContentFiles
{
    /// <summary>The dashboard file's name in a pack's content folder.</summary>
    public const string Dashboard = "dashboard.json";

    /// <summary>The correlation examples file's name.</summary>
    public const string Correlations = "correlations.json";

    /// <summary>The Groups examples file's name.</summary>
    public const string Groups = "groups.json";

    private const string ResourcePrefix = "Locatrix.BusinessLogic.";

    private static readonly JsonSerializerOptions Strict = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = false,
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
        RespectNullableAnnotations = true,
        RespectRequiredConstructorParameters = true,
        AllowDuplicateProperties = false,
        ReadCommentHandling = JsonCommentHandling.Disallow,
        AllowTrailingCommas = false,
    };

    /// <summary>
    /// The content files of every pack that has a content folder (<see cref="ICountryPack.ContentFolder"/>), as embedded
    /// (Locatrix.BusinessLogic.csproj), in pack order and then dashboard, correlations, groups. A file a pack does not have
    /// is simply absent: that part of its content is not published.
    /// </summary>
    public static IReadOnlyList<ContentFileText> EmbeddedFiles(IEnumerable<ICountryPack> packs)
    {
        ArgumentNullException.ThrowIfNull(packs);
        var assembly = typeof(ContentFiles).Assembly;
        var resources = assembly.GetManifestResourceNames()
            .Where(n => n.StartsWith(ResourcePrefix, StringComparison.Ordinal))
            .ToDictionary(n => n[ResourcePrefix.Length..].Replace('\\', '/'), n => n, StringComparer.Ordinal);
        var files = new List<ContentFileText>();
        foreach (var pack in packs)
        {
            if (pack.ContentFolder is not { } folder)
            {
                continue;
            }

            foreach (var name in new[] { Dashboard, Correlations, Groups })
            {
                if (resources.TryGetValue($"{folder}/{name}", out var resource))
                {
                    files.Add(new ContentFileText(pack.Code, $"{folder}/{name}", Read(assembly, resource)));
                }
            }
        }

        return files;
    }

    /// <summary>What the content is made from (ADR-0038): every file's path and text.</summary>
    public static string Hash(IEnumerable<ContentFileText> files)
    {
        ArgumentNullException.ThrowIfNull(files);
        var text = new StringBuilder();
        foreach (var file in files)
        {
            text.Append(file.Path).Append('\n').Append(file.Json).Append('\n');
        }

        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text.ToString())));
    }

    /// <summary>Reads one file strictly; throws an <see cref="InvalidDataException"/> naming the file and the problem.</summary>
    public static T Read<T>(ContentFileText file)
        where T : class
    {
        ArgumentNullException.ThrowIfNull(file);
        try
        {
            return JsonSerializer.Deserialize<T>(file.Json, Strict) ?? throw Problem(file.Path, "the file is empty.");
        }
        catch (JsonException ex)
        {
            throw Problem(file.Path, ex.Message);
        }
    }

    /// <summary>A content file that cannot be used, naming the file and the problem.</summary>
    public static InvalidDataException Problem(string path, string problem) => new($"Content file {path}: {problem}");

    /// <summary>The file's name in its folder ("dashboard.json").</summary>
    public static string NameOf(ContentFileText file)
    {
        ArgumentNullException.ThrowIfNull(file);
        return file.Path[(file.Path.LastIndexOf('/') + 1)..];
    }

    private static string Read(Assembly assembly, string name)
    {
        using var stream = assembly.GetManifestResourceStream(name) ?? throw new InvalidOperationException($"Embedded content file {name} is missing.");
        using var reader = new StreamReader(stream, Encoding.UTF8);
        return reader.ReadToEnd();
    }
}
