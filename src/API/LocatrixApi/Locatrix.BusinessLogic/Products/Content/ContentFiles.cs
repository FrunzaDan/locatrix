using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.Domain.Content;

namespace Locatrix.BusinessLogic.Products.Content;

// The shapes of a country's content files (ADR-0063), read strictly like the spec files (ADR-0031): an unknown member, a
// missing required member or a null where none is allowed fails the file. dashboard.schema.json, correlations.schema.json,
// groups.schema.json, gaps.schema.json, clusters.schema.json, standouts.schema.json and relations.schema.json (this folder) describe the same shapes for people and editors; ContentStepTests
// keeps them in step. The dashboard's entries are the published records themselves; an example is kept with its texts in
// every language ({en, ro}) and published once per language as Domain's CorrelationExample, GroupsExample and GapsExample
// (ADR-0065; the Gaps list is an additive optional member of contract v4, ADR-0070).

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
    IReadOnlyList<IReadOnlyDictionary<string, string>>? Caveats = null,
    string? XFrom = null)
{
    /// <summary>The published example in <paramref name="language"/> (the checks made sure every text has it).</summary>
    public CorrelationExample In(string language) => new(
        Id, Title[language], Question[language], X, Y, Level, LookFor[language], Theme, Z, YFrom, Line,
        Caveats is null ? null : [.. Caveats.Select(c => c[language])], XFrom);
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

/// <summary><c>Countries/&lt;CC&gt;/Content/gaps.json</c>: the Gaps tab's examples, in order (wave 21, ADR-0070).</summary>
public sealed record GapsContentFile(
    IReadOnlyList<GapsEntry> Gaps,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>A Gaps example as editors keep it: <see cref="GapsExample"/> with each text in every catalog language.</summary>
public sealed record GapsEntry(
    string Id,
    IReadOnlyDictionary<string, string> Title,
    IReadOnlyDictionary<string, string> Question,
    ContentIndicator Indicator,
    string Level,
    IReadOnlyDictionary<string, string> LookFor,
    string? Theme = null,
    string? Measure = null,
    string? Period = null,
    bool? CatchUp = null,
    string? From = null,
    string? Change = null,
    IReadOnlyList<IReadOnlyDictionary<string, string>>? Caveats = null)
{
    /// <summary>The published example in <paramref name="language"/>.</summary>
    public GapsExample In(string language) => new(
        Id, Title[language], Question[language], Indicator, Level, LookFor[language], Theme, Measure, Period, CatchUp, From, Change,
        Caveats is null ? null : [.. Caveats.Select(c => c[language])]);
}

/// <summary><c>Countries/&lt;CC&gt;/Content/clusters.json</c>: the Neighbours tab's examples, in order (ADR-0145).</summary>
public sealed record ClustersContentFile(
    IReadOnlyList<ClustersEntry> Clusters,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>A Neighbours example as editors keep it: <see cref="ClustersExample"/> with each text in every catalog language.</summary>
public sealed record ClustersEntry(
    string Id,
    IReadOnlyDictionary<string, string> Title,
    IReadOnlyDictionary<string, string> Question,
    ContentIndicator Indicator,
    string Level,
    IReadOnlyDictionary<string, string> LookFor,
    string? Theme = null,
    string? Period = null,
    IReadOnlyList<IReadOnlyDictionary<string, string>>? Caveats = null)
{
    /// <summary>The published example in <paramref name="language"/>.</summary>
    public ClustersExample In(string language) => new(
        Id, Title[language], Question[language], Indicator, Level, LookFor[language], Theme, Period,
        Caveats is null ? null : [.. Caveats.Select(c => c[language])]);
}

/// <summary><c>Countries/&lt;CC&gt;/Content/standouts.json</c>: the Stand-outs tab's examples, in order (ADR-0145).</summary>
public sealed record StandoutsContentFile(
    IReadOnlyList<StandoutsEntry> Standouts,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>A Stand-outs example as editors keep it: <see cref="StandoutsExample"/> with each text in every catalog language.</summary>
public sealed record StandoutsEntry(
    string Id,
    IReadOnlyDictionary<string, string> Title,
    IReadOnlyDictionary<string, string> Question,
    ContentIndicator Indicator,
    string Level,
    IReadOnlyDictionary<string, string> LookFor,
    string? Theme = null,
    string? Direction = null,
    IReadOnlyList<IReadOnlyDictionary<string, string>>? Caveats = null)
{
    /// <summary>The published example in <paramref name="language"/>.</summary>
    public StandoutsExample In(string language) => new(
        Id, Title[language], Question[language], Indicator, Level, LookFor[language], Theme, Direction,
        Caveats is null ? null : [.. Caveats.Select(c => c[language])]);
}

/// <summary><c>Countries/&lt;CC&gt;/Content/relations.json</c>: the Relations tab's examples, in order (ADR-0145).</summary>
public sealed record RelationsContentFile(
    IReadOnlyList<RelationsEntry> Relations,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>A Relations example as editors keep it: <see cref="RelationsExample"/> with each text in every catalog language.</summary>
public sealed record RelationsEntry(
    string Id,
    IReadOnlyDictionary<string, string> Title,
    IReadOnlyDictionary<string, string> Question,
    string Mode,
    string Level,
    ContentIndicator Indicator,
    IReadOnlyDictionary<string, string> LookFor,
    IReadOnlyList<ContentIndicator>? Others = null,
    IReadOnlyList<string>? Categories = null,
    string? Theme = null,
    IReadOnlyList<IReadOnlyDictionary<string, string>>? Caveats = null)
{
    /// <summary>The published example in <paramref name="language"/>.</summary>
    public RelationsExample In(string language) => new(
        Id, Title[language], Question[language], Mode, Level, Indicator, LookFor[language], Others, Categories, Theme,
        Caveats is null ? null : [.. Caveats.Select(c => c[language])]);
}

/// <summary><c>Countries/&lt;CC&gt;/Content/distances.json</c>: the Distance tab's examples, in order (ADR-0146).</summary>
public sealed record DistancesContentFile(
    IReadOnlyList<DistancesEntry> Distances,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>A Distance example as editors keep it: <see cref="DistancesExample"/> with each text in every catalog language.</summary>
public sealed record DistancesEntry(
    string Id,
    IReadOnlyDictionary<string, string> Title,
    IReadOnlyDictionary<string, string> Question,
    ContentIndicator Indicator,
    IReadOnlyDictionary<string, string> LookFor,
    string? Theme = null,
    string? Period = null,
    string? From = null,
    string? Show = null,
    IReadOnlyList<IReadOnlyDictionary<string, string>>? Caveats = null)
{
    /// <summary>The published example in <paramref name="language"/>.</summary>
    public DistancesExample In(string language) => new(
        Id, Title[language], Question[language], Indicator, LookFor[language], Theme, Period, From, Show,
        Caveats is null ? null : [.. Caveats.Select(c => c[language])]);
}

/// <summary><c>Countries/&lt;CC&gt;/Content/events.json</c>: the country's key events, marked on every time chart (ADR-0093).</summary>
public sealed record EventsContentFile(
    IReadOnlyList<ContentEvent> Events,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>
/// <c>Countries/&lt;CC&gt;/Content/views/&lt;id&gt;.json</c>: the figures and words of one written view (ADR-0104); the file's name
/// is the view's id.
/// </summary>
public sealed record ViewContentFile(
    IReadOnlyList<ContentFigure> Figures,
    IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>? Texts = null,
    [property: JsonPropertyName("$schema")] string? Schema = null);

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

    /// <summary>The Gaps examples file's name (wave 21).</summary>
    public const string Gaps = "gaps.json";

    /// <summary>The Neighbours examples file's name (ADR-0145).</summary>
    public const string Clusters = "clusters.json";

    /// <summary>The Stand-outs examples file's name (ADR-0145).</summary>
    public const string Standouts = "standouts.json";

    /// <summary>The Relations examples file's name (ADR-0145).</summary>
    public const string Relations = "relations.json";

    /// <summary>The Distance examples file's name (ADR-0146).</summary>
    public const string Distances = "distances.json";

    /// <summary>The key events file's name (ADR-0093).</summary>
    public const string Events = "events.json";

    /// <summary>The subfolder of the written views' files (ADR-0104).</summary>
    public const string ViewsFolder = "views";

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
    /// (Locatrix.BusinessLogic.csproj), in pack order and then dashboard, correlations, groups, gaps, clusters, standouts, relations, distances, events; then every pack's views. A file a pack does not have
    /// is simply absent: that part of its content is not published.
    /// </summary>
    public static IReadOnlyList<ContentFileText> EmbeddedFiles(IEnumerable<ICountryPack> packs) =>
        [.. EmbeddedFiles(packs, [Dashboard, Correlations, Groups, Gaps, Clusters, Standouts, Relations, Distances, Events]), .. EmbeddedViews(packs)];

    /// <summary>The named files of every pack's content folder, in pack order and then the names' order (the knowledge step reads its own).</summary>
    public static IReadOnlyList<ContentFileText> EmbeddedFiles(IEnumerable<ICountryPack> packs, IReadOnlyList<string> names)
    {
        ArgumentNullException.ThrowIfNull(packs);
        ArgumentNullException.ThrowIfNull(names);
        var assembly = typeof(ContentFiles).Assembly;
        var resources = Resources(assembly);
        var files = new List<ContentFileText>();
        foreach (var pack in packs)
        {
            if (pack.ContentFolder is not { } folder)
            {
                continue;
            }

            foreach (var name in names)
            {
                if (resources.TryGetValue($"{folder}/{name}", out var resource))
                {
                    files.Add(new ContentFileText(pack.Code, $"{folder}/{name}", Read(assembly, resource)));
                }
            }
        }

        return files;
    }

    /// <summary>The written views' files of every pack (ADR-0104), in pack order and then by id.</summary>
    private static IEnumerable<ContentFileText> EmbeddedViews(IEnumerable<ICountryPack> packs)
    {
        var assembly = typeof(ContentFiles).Assembly;
        var resources = Resources(assembly);
        return packs.Where(p => p.ContentFolder is not null).SelectMany(pack => resources
            .Where(r => r.Key.StartsWith($"{pack.ContentFolder}/{ViewsFolder}/", StringComparison.Ordinal))
            .OrderBy(r => r.Key, StringComparer.Ordinal)
            .Select(r => new ContentFileText(pack.Code, r.Key, Read(assembly, r.Value))));
    }

    /// <summary>The id of the view a file holds: its name without the extension; null when it is no view's file.</summary>
    public static string? ViewIdOf(ContentFileText file)
    {
        ArgumentNullException.ThrowIfNull(file);
        var parts = file.Path.Split('/');
        return parts.Length > 1 && parts[^2] == ViewsFolder ? parts[^1].Replace(".json", "", StringComparison.Ordinal) : null;
    }

    private static Dictionary<string, string> Resources(Assembly assembly) =>
        assembly.GetManifestResourceNames()
            .Where(n => n.StartsWith(ResourcePrefix, StringComparison.Ordinal))
            .ToDictionary(n => n[ResourcePrefix.Length..].Replace('\\', '/'), n => n, StringComparer.Ordinal);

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
