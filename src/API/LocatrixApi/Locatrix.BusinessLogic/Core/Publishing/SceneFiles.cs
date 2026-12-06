using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Localisation;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

// The shape of a country's scenes file (ADR-0043), read strictly like the spec files (ADR-0031): an unknown member, a
// missing required member or a null where none is allowed fails the load. scenes.schema.json describes the same shapes
// for people and editors; SceneFilesTests keeps the two in step. The view and the scatter are the catalog's own records.

/// <summary><c>Countries/&lt;CC&gt;/scenes.json</c>: the country's God's Eye scenes, in the order the panel lists them.</summary>
public sealed record SceneFile(
    IReadOnlyList<SceneSpecFile> Scenes,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>
/// One scene: texts in English and every catalog language side by side, a structured view and an optional scatter.
/// An overlay of <see cref="SceneView.Overlays"/> may be coloured by one of its measures (<see cref="SceneView.Measures"/>).
/// </summary>
public sealed record SceneSpecFile(
    string Id,
    LocalisedText Title,
    LocalisedText Question,
    LocalisedText LookFor,
    IReadOnlyList<LocalisedText> Caveats,
    SceneView View,
    SceneScatter? Scatter = null);

/// <summary>A country's scenes as read: English scenes (not yet checked against a catalog) and their translations.</summary>
public sealed record LoadedScenes(IReadOnlyList<SceneInfo> Scenes, IReadOnlyList<InlineTranslation> Translations);

/// <summary>
/// Reads the scenes files (ADR-0043) strictly. A file that cannot be used throws an <see cref="InvalidDataException"/>
/// whose message starts with "Scenes &lt;file&gt;:"; whether its ids exist is checked later, against the catalog being
/// written (<see cref="CatalogScenes"/>).
/// </summary>
public static partial class SceneFiles
{
    private const string ResourcePrefix = "Locatrix.BusinessLogic.";

    /// <summary>The value views a scene may name (<c>values=</c> of the web app's URL; ADR-0030).</summary>
    public static readonly IReadOnlyList<string> ValueViews = ["published", "change", "diff", "capita", "km2"];

    /// <summary>The value views that compare with an earlier period (<see cref="SceneView.From"/>).</summary>
    public static readonly IReadOnlyList<string> FromViews = ["change", "diff"];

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

    private static readonly Lazy<IReadOnlyList<InlineTranslation>> LazyTranslations = new(EmbeddedTranslationsOrNone);

    /// <summary>The embedded scenes files: (path from the project folder, e.g. "Countries/RO/scenes.json", JSON).</summary>
    public static IReadOnlyList<(string Path, string Json)> EmbeddedFiles()
    {
        var assembly = typeof(SceneFiles).Assembly;
        return
        [
            .. assembly.GetManifestResourceNames()
                .Where(n => n.StartsWith(ResourcePrefix, StringComparison.Ordinal))
                .Select(n => (Path: n[ResourcePrefix.Length..].Replace('\\', '/'), Name: n))
                .Where(f => PathRegex().IsMatch(f.Path))
                .OrderBy(f => f.Path, StringComparer.Ordinal)
                .Select(f => (f.Path, Read(assembly, f.Name))),
        ];
    }

    /// <summary>
    /// The embedded scenes' texts in the other languages, for the <c>catalog-texts</c> step (ADR-0029); none when a
    /// file cannot be read (<see cref="CatalogScenes"/> reports that, and publishes no scene from it).
    /// </summary>
    public static IReadOnlyList<InlineTranslation> EmbeddedTranslations => LazyTranslations.Value;

    private static List<InlineTranslation> EmbeddedTranslationsOrNone()
    {
        var translations = new List<InlineTranslation>();
        foreach (var (path, json) in EmbeddedFiles())
        {
            try
            {
                translations.AddRange(Load(path, json, TextTranslations.EmbeddedLanguages).Translations);
            }
            catch (InvalidDataException)
            {
                // Reported by CatalogScenes.Load on the catalog-texts step.
            }
        }

        return translations;
    }

    private static string Read(Assembly assembly, string name)
    {
        using var stream = assembly.GetManifestResourceStream(name) ?? throw new InvalidOperationException($"Embedded scenes file {name} is missing.");
        using var reader = new StreamReader(stream, Encoding.UTF8);
        return reader.ReadToEnd();
    }

    /// <summary>A scenes file that cannot be used, naming the file and the problem.</summary>
    public static InvalidDataException Problem(string file, string problem) => new($"Scenes {file}: {problem}");

    /// <summary>
    /// Reads one scenes file at <c>Countries/&lt;CC&gt;/scenes.json</c>. <paramref name="languages"/> are the catalog's
    /// other languages: every text needs each of them. Checks the shape only (ids, texts, value view, camera), not
    /// whether the datasets exist.
    /// </summary>
    public static LoadedScenes Load(string path, string json, IReadOnlyCollection<string> languages)
    {
        ArgumentNullException.ThrowIfNull(path);
        ArgumentNullException.ThrowIfNull(json);
        ArgumentNullException.ThrowIfNull(languages);
        var match = PathRegex().Match(path);
        if (!match.Success)
        {
            throw Problem(path, "a scenes file must be at Countries/<CC>/scenes.json.");
        }

        var countryCode = match.Groups["cc"].Value;
        SceneFile file;
        try
        {
            file = JsonSerializer.Deserialize<SceneFile>(json, Strict) ?? throw Problem(path, "the file is empty.");
        }
        catch (JsonException ex)
        {
            throw Problem(path, ex.Message);
        }

        var translations = new List<InlineTranslation>();
        var scenes = new List<SceneInfo>();
        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var scene in file.Scenes)
        {
            var where = $"scene '{scene.Id}'";
            That(path, IdRegex().IsMatch(scene.Id), $"scene id '{scene.Id}' must be lower-case words joined by '-'.");
            That(path, ids.Add(scene.Id), $"scene id '{scene.Id}' is listed twice.");
            That(path, scene.Caveats.Count > 0, $"{where} has no caveats; name the period of every layer.");
            CheckView(path, where, scene.View);
            if (scene.Scatter is { } scatter)
            {
                CheckIndicator(path, $"{where} scatter x", scatter.X);
                CheckIndicator(path, $"{where} scatter y", scatter.Y);
                That(path, !string.IsNullOrWhiteSpace(scatter.Level), $"{where} scatter has no level.");
            }

            string Text(LocalisedText text, string field) => TextOf(path, $"{where} {field}", text, languages, translations);
            scenes.Add(new SceneInfo(
                scene.Id, countryCode, Text(scene.Title, "title"), Text(scene.Question, "question"), Text(scene.LookFor, "lookFor"),
                [.. scene.Caveats.Select((c, i) => Text(c, $"caveats[{i}]"))],
                scene.View, scene.Scatter));
        }

        foreach (var text in translations.GroupBy(t => (t.Language, t.English)).Where(g => g.Select(t => t.Translation).Distinct(StringComparer.Ordinal).Count() > 1))
        {
            throw Problem(path, $"\"{text.Key.English}\" has two '{text.Key.Language}' texts; one English text has one translation.");
        }

        return new LoadedScenes(scenes, translations);
    }

    private static void CheckView(string path, string where, SceneView view)
    {
        That(path, !string.IsNullOrWhiteSpace(view.Level), $"{where} has no level.");
        CheckIndicator(path, $"{where} fill", view.Fill);
        if (view.Compare is { } compare)
        {
            CheckIndicator(path, $"{where} compare", compare);
        }

        var overlays = view.Overlays ?? [];
        That(path, view.Overlays is null || overlays.Count > 0, $"{where} 'overlays' is empty; leave it out.");
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var overlay in overlays)
        {
            That(path, overlay.Length > 0 && !overlay.Contains(':', StringComparison.Ordinal),
                $"{where} overlay '{overlay}' must be an overlay id (a measure goes in 'measures').");
            That(path, seen.Add(overlay), $"{where} overlay '{overlay}' is listed twice.");
        }

        var measures = view.Measures ?? [];
        That(path, view.Measures is null || measures.Count > 0, $"{where} 'measures' is empty; leave it out.");
        var measured = new HashSet<string>(StringComparer.Ordinal);
        foreach (var measure in measures)
        {
            That(path, !string.IsNullOrWhiteSpace(measure.Property), $"{where} measure of '{measure.OverlayId}' has no property.");
            That(path, seen.Contains(measure.OverlayId),
                $"{where} measure '{measure.Property}' colours overlay '{measure.OverlayId}', which is not in 'overlays'.");
            That(path, measured.Add(measure.OverlayId), $"{where} overlay '{measure.OverlayId}' has two measures; one colours it.");
        }

        That(path, view.Values is null || ValueViews.Contains(view.Values),
            $"{where} 'values' must be one of {string.Join(", ", ValueViews)}.");
        That(path, (view.From is not null) == (view.Values is not null && FromViews.Contains(view.Values)),
            $"{where} 'from' goes with the value views {string.Join(" and ", FromViews)} only, and they need it.");
        That(path, view.Place is null || view.Bbox is null, $"{where} frames a place or a bbox, not both.");
        if (view.Bbox is { } bbox)
        {
            That(path, bbox.Length == 4 && bbox[0] is >= -180 and <= 180 && bbox[2] is >= -180 and <= 180
                && bbox[1] is >= -90 and <= 90 && bbox[3] is >= -90 and <= 90 && bbox[0] < bbox[2] && bbox[1] < bbox[3],
                $"{where} 'bbox' must be [west, south, east, north] in degrees, west < east and south < north.");
        }
    }

    private static void CheckIndicator(string path, string where, SceneIndicator indicator) =>
        That(path, !string.IsNullOrWhiteSpace(indicator.DatasetId) && !string.IsNullOrWhiteSpace(indicator.IndicatorId)
            && (indicator.Period is null || !string.IsNullOrWhiteSpace(indicator.Period)),
            $"{where} needs a datasetId and an indicatorId (and a period that is not empty, or none).");

    private static string TextOf(
        string path, string where, LocalisedText text, IReadOnlyCollection<string> languages, List<InlineTranslation> translations)
    {
        var english = text.En;
        That(path, !string.IsNullOrWhiteSpace(english), $"{where} has no English ('en') text.");
        foreach (var (language, value) in text.ByLanguage)
        {
            That(path, language == LocalisedText.English || languages.Contains(language),
                $"{where}: '{language}' is not a catalog language ({string.Join(", ", [LocalisedText.English, .. languages])}).");
            That(path, !string.IsNullOrWhiteSpace(value), $"{where}: the '{language}' text is empty.");
        }

        foreach (var language in languages)
        {
            That(path, text.ByLanguage.ContainsKey(language), $"{where} needs its '{language}' text next to the English.");
            translations.Add(new InlineTranslation(language, english, text.ByLanguage[language], $"{path} ({where})"));
        }

        return english;
    }

    private static void That(string path, bool condition, string problem)
    {
        if (!condition)
        {
            throw Problem(path, problem);
        }
    }

    [GeneratedRegex("^Countries/(?<cc>[A-Z]{2})/scenes\\.json$")]
    private static partial Regex PathRegex();

    [GeneratedRegex("^[a-z][a-z0-9]*(-[a-z0-9]+)*$")]
    private static partial Regex IdRegex();
}
