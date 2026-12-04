using System.Text.Json;
using Locatrix.BusinessLogic.Overlays;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Publishing;

/// <summary>
/// The credits every published observations file and overlay GeoJSON carries (ADR-0025, 2026-12-04 amendment): built
/// from the catalog's sources exactly as the web app's JSON download builds them (<c>utils/download-credits.ts</c>:
/// <c>datasetCredit</c>/<c>overlayCredit</c> → <c>credits</c> → <c>jsonCredits</c>), with the English wording of its
/// notes and disclaimer, so a file and its download say the same. Deterministic (no dates): a rebuild without changes
/// writes the same bytes and keeps the version.
/// </summary>
public static class PublishedCredits
{
    /// <summary>The app's name in the notes and the disclaimer (the web app's <c>APP_CONFIG.appName</c> in production).</summary>
    public const string AppName = "Locatrix";

    /// <summary>The web app's <c>dataDisclaimer</c> (<c>core.credits.disclaimer</c>), in English.</summary>
    public static string Disclaimer { get; } =
        $"{AppName} is not affiliated with or endorsed by the data publishers. Data are provided as is by their publishers, without warranty; values computed by {AppName} are marked as such.";

    /// <summary>The credits of a dataset's observations file: its sources, own licence and computed-value notes.</summary>
    /// <param name="levelNames">Level id → its name in the catalog ("County"), for the notes on computed levels.</param>
    /// <param name="issues">Gets a warning for a source id the registry does not have (listed nowhere else).</param>
    public static ArtifactCredits ForDataset(
        DatasetDraft draft, IReadOnlyList<SourceInfo> registry, IReadOnlyDictionary<string, string> levelNames, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(draft);
        ArgumentNullException.ThrowIfNull(levelNames);
        var computed = draft.Indicators.Select(i => ComputedNote(i, levelNames)).OfType<string>().ToList();
        return Build("dataset", draft.Id, draft.Title, draft.Licence, draft.SourceIds, computed, registry, issues);
    }

    /// <summary>The credits of an overlay's GeoJSON (a layer's values are the source's: no computed notes).</summary>
    public static ArtifactCredits ForOverlay(OverlayDraft draft, IReadOnlyList<SourceInfo> registry, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(draft);
        return Build("overlay", draft.Id, draft.Title, draft.Licence, draft.SourceIds, [], registry, issues);
    }

    /// <summary>
    /// The note on an indicator's computed values, as the web app words it (<c>core.credits.computedFormula</c>,
    /// <c>computedSums</c>, <c>computedFromSmaller</c>); null when the source published every value.
    /// </summary>
    public static string? ComputedNote(IndicatorDefinition indicator, IReadOnlyDictionary<string, string> levelNames)
    {
        ArgumentNullException.ThrowIfNull(indicator);
        ArgumentNullException.ThrowIfNull(levelNames);
        if (indicator.Formula is { } formula)
        {
            return $"{indicator.Name}: computed by {AppName}: {formula}";
        }

        if (indicator.DerivedLevels.Count == 0)
        {
            return null;
        }

        var levels = string.Join(", ", indicator.DerivedLevels.Select(l => levelNames.GetValueOrDefault(l, l)));
        return indicator.Aggregation == Aggregation.Sum
            ? $"{indicator.Name}: {levels} values computed by {AppName} as sums of smaller areas"
            : $"{indicator.Name}: {levels} values computed by {AppName} from smaller areas";
    }

    private static ArtifactCredits Build(
        string type, string id, string title, Licence? licence, IReadOnlyList<string> sourceIds, List<string> computed,
        IReadOnlyList<SourceInfo> registry, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(registry);
        ArgumentNullException.ThrowIfNull(issues);
        var known = new List<SourceInfo>();
        foreach (var sourceId in sourceIds)
        {
            if (registry.FirstOrDefault(s => s.Id == sourceId) is { } source)
            {
                known.Add(source);
            }
            else
            {
                issues.Warning(IssueCodes.CreditsSourceUnknown,
                    $"{id} names the source '{sourceId}', which is not in the source registry: its file's credits cannot list it.");
            }
        }

        var sources = known.DistinctBy(s => s.Id, StringComparer.Ordinal).ToList();
        var own = licence is null ? null : Ref(licence);
        return new ArtifactCredits(
            string.Join(" · ", sources.Select(s => s.Attribution).Distinct(StringComparer.Ordinal)),
            own,
            [.. sources.Select(s => new CreditSource(s.Id, s.Name, s.Publisher, s.Url, s.Attribution, s.Licence))],
            [new CreditContent(type, id, title, own, [.. known.Select(s => s.Id)], computed.Count > 0 ? computed : null)],
            Disclaimer);
    }

    private static LicenceRef Ref(Licence licence) => new(licence.Id, licence.Name, licence.Url);

    /// <summary>
    /// Writes the credits as top-level members (attribution, licence, sources, contents, disclaimer, in the download's
    /// order) into an open JSON object.
    /// </summary>
    public static void WriteMembers(Utf8JsonWriter writer, ArtifactCredits credits, JsonSerializerOptions options)
    {
        ArgumentNullException.ThrowIfNull(writer);
        ArgumentNullException.ThrowIfNull(credits);
        writer.WriteString("attribution", credits.Attribution);
        if (credits.Licence is { } licence)
        {
            writer.WritePropertyName("licence");
            JsonSerializer.Serialize(writer, licence, options);
        }

        writer.WritePropertyName("sources");
        JsonSerializer.Serialize(writer, credits.Sources, options);
        writer.WritePropertyName("contents");
        JsonSerializer.Serialize(writer, credits.Contents, options);
        writer.WriteString("disclaimer", credits.Disclaimer);
    }
}

/// <summary>
/// Writes an artifact as one JSON object whose members come in a fixed order: the leading ones (ids, version), the
/// credits, then the data. Null members are left out.
/// </summary>
internal static class ArtifactJson
{
    public static byte[] Write(
        JsonSerializerOptions options,
        IEnumerable<(string Name, object? Value)> head,
        ArtifactCredits credits,
        IEnumerable<(string Name, object? Value)> data)
    {
        using var buffer = new MemoryStream();
        using (var writer = new Utf8JsonWriter(buffer, new JsonWriterOptions { Encoder = options.Encoder }))
        {
            writer.WriteStartObject();
            WriteAll(writer, head, options);
            PublishedCredits.WriteMembers(writer, credits, options);
            WriteAll(writer, data, options);
            writer.WriteEndObject();
        }

        return buffer.ToArray();
    }

    private static void WriteAll(Utf8JsonWriter writer, IEnumerable<(string Name, object? Value)> members, JsonSerializerOptions options)
    {
        foreach (var (name, value) in members)
        {
            if (value is null)
            {
                continue;
            }

            writer.WritePropertyName(name);
            JsonSerializer.Serialize(writer, value, value.GetType(), options);
        }
    }
}
