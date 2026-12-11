using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Sources;

/// <summary>
/// Reads the data sources from their <c>&lt;id&gt;.source.json</c> files (ADR-0060), strictly and once, at start-up: a file
/// that is not valid stops the program with a message naming it. A source of any country is in
/// <c>Sources/&lt;Provider&gt;/</c>; a country's own publishers are in <c>Countries/&lt;CC&gt;/Sources/&lt;Provider&gt;/</c>.
/// </summary>
public static partial class SourceFiles
{
    private const string ResourcePrefix = "Locatrix.BusinessLogic.";

    private static readonly Lazy<IReadOnlyList<SourceInfo>> LazyEmbedded = new(() => Load(EmbeddedFiles()));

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

    private static readonly string[] KnownCommercialUse = [CommercialUse.Allowed, CommercialUse.NotAllowed, CommercialUse.Unconfirmed];

    /// <summary>Every embedded source, ordered by id.</summary>
    public static IReadOnlyList<SourceInfo> Embedded => LazyEmbedded.Value;

    /// <summary>The embedded source files: (path from the project folder, e.g. "Sources/Eurostat/eurostat.source.json", JSON).</summary>
    public static IReadOnlyList<(string Path, string Json)> EmbeddedFiles()
    {
        var assembly = typeof(SourceFiles).Assembly;
        return
        [
            .. assembly.GetManifestResourceNames()
                .Where(n => n.StartsWith(ResourcePrefix, StringComparison.Ordinal) && n.EndsWith(".source.json", StringComparison.Ordinal))
                .Select(n => (Path: n[ResourcePrefix.Length..].Replace('\\', '/'), Name: n))
                .OrderBy(f => f.Path, StringComparer.Ordinal)
                .Select(f => (f.Path, Read(assembly, f.Name))),
        ];
    }

    /// <summary>Checks the files given as (path, JSON) and returns their sources ordered by id (the order the catalog lists them in); the first problem throws, naming its file.</summary>
    public static IReadOnlyList<SourceInfo> Load(IEnumerable<(string Path, string Json)> files)
    {
        ArgumentNullException.ThrowIfNull(files);
        var sources = new List<SourceInfo>();
        var pathOfId = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (path, json) in files.OrderBy(f => f.Path, StringComparer.Ordinal))
        {
            var file = Parse(path, json);
            Check(path, file);
            if (!pathOfId.TryAdd(file.Id, path))
            {
                throw Problem(path, $"the id \"{file.Id}\" is already used by {pathOfId[file.Id]}.");
            }

            var licence = file.Licence;
            sources.Add(new SourceInfo(
                file.Id, file.Name, file.Publisher, file.Url, new Licence(licence.Id, licence.Name, licence.Url, licence.CommercialUse), file.Attribution,
                LogoHint: file.Logo?.ToHint()));
        }

        return [.. sources.OrderBy(s => s.Id, StringComparer.Ordinal)];
    }

    private static SourceFile Parse(string path, string json)
    {
        try
        {
            return JsonSerializer.Deserialize<SourceFile>(json, Strict) ?? throw Problem(path, "the file is empty.");
        }
        catch (JsonException ex)
        {
            throw Problem(path, ex.Message);
        }
    }

    private static void Check(string path, SourceFile file)
    {
        var name = Path.GetFileName(path);
        Require(IdPattern().IsMatch(file.Id), path, $"the id \"{file.Id}\" must be lower-case words joined by hyphens.");
        Require(name == file.Id + ".source.json", path, $"the file must be named {file.Id}.source.json.");
        Text(path, "name", file.Name);
        Text(path, "publisher", file.Publisher);
        Text(path, "attribution", file.Attribution);
        Https(path, "url", file.Url);
        Text(path, "licence.id", file.Licence.Id);
        Text(path, "licence.name", file.Licence.Name);
        Https(path, "licence.url", file.Licence.Url);
        Require(
            KnownCommercialUse.Contains(file.Licence.CommercialUse, StringComparer.Ordinal), path,
            $"licence.commercialUse \"{file.Licence.CommercialUse}\" must be one of {string.Join(", ", KnownCommercialUse)}.");
        Require(
            file.Checked is null || DatePattern().IsMatch(file.Checked), path, $"checked \"{file.Checked}\" must be a date, yyyy-MM-dd.");
        Require(file.Research is null || file.Research.Trim().Length > 0, path, "research must not be empty; leave it out.");
        if (file.Logo?.Problem() is { } logoProblem)
        {
            throw Problem(path, logoProblem);
        }
    }

    private static void Text(string path, string member, string value) =>
        Require(value.Trim().Length > 0, path, $"{member} must not be empty.");

    private static void Https(string path, string member, string value) =>
        Require(
            Uri.TryCreate(value, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps, path,
            $"{member} \"{value}\" must be an https URL.");

    private static void Require(bool condition, string path, string problem)
    {
        if (!condition)
        {
            throw Problem(path, problem);
        }
    }

    private static InvalidDataException Problem(string path, string problem) => new($"Source file {path}: {problem}");

    private static string Read(Assembly assembly, string name)
    {
        using var stream = assembly.GetManifestResourceStream(name) ?? throw new InvalidOperationException($"Embedded source file {name} is missing.");
        using var reader = new StreamReader(stream, Encoding.UTF8);
        return reader.ReadToEnd();
    }

    [GeneratedRegex("^[a-z0-9]+(-[a-z0-9]+)*$")]
    private static partial Regex IdPattern();

    [GeneratedRegex(@"^\d{4}-\d{2}-\d{2}$")]
    private static partial Regex DatePattern();
}
