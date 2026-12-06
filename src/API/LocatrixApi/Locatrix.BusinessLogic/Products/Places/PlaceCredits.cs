using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.Places;

/// <summary>
/// The credits of a place file (ADR-0037), built like the web app's JSON download of several datasets
/// (<c>core/data/download-credits.ts</c>: one <c>datasetCredit</c> per dataset, limited to the indicators and the level in the
/// file, → <c>credits</c> → <c>jsonCredits</c>) with <see cref="PublishedCredits"/>' English wording: each source once,
/// every required attribution once, one content entry per dataset, the file's own licence when its datasets have one and
/// only one, and the disclaimer.
/// </summary>
public static class PlaceCredits
{
    /// <summary>
    /// One dataset's content entry for a file of one level holding some of its indicators: the computed-value notes of
    /// those indicators that apply to the level (a formula, or the level among the indicator's derived levels).
    /// </summary>
    /// <param name="issues">Gets a warning for a source id the registry does not have (listed nowhere else).</param>
    public static CreditContent Content(
        DatasetInfo dataset, IEnumerable<IndicatorDefinition> indicators, string level, IReadOnlyList<SourceInfo> registry,
        IReadOnlyDictionary<string, string> levelNames, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(dataset);
        ArgumentNullException.ThrowIfNull(registry);
        ArgumentNullException.ThrowIfNull(issues);
        var computed = indicators
            .Select(i => PublishedCredits.ComputedNote(i with { DerivedLevels = [.. i.DerivedLevels.Where(l => l == level)] }, levelNames))
            .OfType<string>()
            .ToList();
        var sources = new List<string>();
        foreach (var sourceId in dataset.SourceIds.Distinct(StringComparer.Ordinal))
        {
            if (registry.Any(s => s.Id == sourceId))
            {
                sources.Add(sourceId);
            }
            else
            {
                issues.Warning(IssueCodes.CreditsSourceUnknown,
                    $"{dataset.Id} names the source '{sourceId}', which is not in the source registry: the place files' credits cannot list it.");
            }
        }

        return new CreditContent("dataset", dataset.Id, dataset.Title, dataset.Licence is { } l ? Ref(l) : null, sources,
            computed.Count > 0 ? computed : null);
    }

    /// <summary>The file's credits from its content entries, in their order.</summary>
    public static ArtifactCredits Of(IReadOnlyList<CreditContent> contents, IReadOnlyDictionary<string, SourceInfo> registry)
    {
        ArgumentNullException.ThrowIfNull(contents);
        ArgumentNullException.ThrowIfNull(registry);
        var sources = contents.SelectMany(c => c.Sources).Distinct(StringComparer.Ordinal).Select(id => registry[id]).ToList();
        var own = contents.Select(c => c.Licence).OfType<LicenceRef>().DistinctBy(l => l.Id, StringComparer.Ordinal).ToList();
        return new ArtifactCredits(
            string.Join(" · ", sources.Select(s => s.Attribution).Distinct(StringComparer.Ordinal)),
            own.Count == 1 ? own[0] : null,
            [.. sources.Select(s => new CreditSource(s.Id, s.Name, s.Publisher, s.Url, s.Attribution, s.Licence))],
            contents,
            PublishedCredits.Disclaimer);
    }

    private static LicenceRef Ref(Licence licence) => new(licence.Id, licence.Name, licence.Url);
}
