using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Places;

namespace Locatrix.BusinessLogic.Products.Places;

/// <summary>
/// The credits of a place file (ADR-0037), built like the web app's JSON download of several datasets
/// (<c>core/data/download-credits.ts</c>: one <c>datasetCredit</c> per dataset, limited to the indicators and the level in the
/// file, → <c>credits</c> → <c>jsonCredits</c>) with <see cref="PublishedCredits"/>' English wording: each source once,
/// every required attribution once, the file's own licence when its datasets have one and only one, and the disclaimer. The
/// entry of each dataset is in the shared contents (<see cref="PlaceContents"/>), once for every place.
/// </summary>
public static class PlaceCredits
{
    /// <summary>
    /// One dataset's shared credits entry, with every computed-value note a place can need: a formula's for every level,
    /// a derived level's worded for that level alone. A place takes the notes of its indicators at its level.
    /// </summary>
    /// <param name="issues">Gets a warning for a source id the registry does not have (listed nowhere else).</param>
    public static PlaceContent Entry(
        DatasetInfo dataset, IReadOnlyList<SourceInfo> registry, IReadOnlyDictionary<string, string> levelNames, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(dataset);
        ArgumentNullException.ThrowIfNull(registry);
        ArgumentNullException.ThrowIfNull(issues);
        var notes = new List<PlaceContentNote>();
        foreach (var indicator in dataset.Indicators)
        {
            var levels = indicator.Formula is null ? indicator.DerivedLevels.Distinct(StringComparer.Ordinal).ToList<string?>() : [null];
            foreach (var level in levels)
            {
                var atLevel = level is null ? indicator : indicator with { DerivedLevels = [level] };
                if (PublishedCredits.ComputedNote(atLevel, levelNames) is { } note)
                {
                    notes.Add(new PlaceContentNote(indicator.Id, level, note));
                }
            }
        }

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

        return new PlaceContent("dataset", dataset.Id, dataset.Version, dataset.Title, dataset.Licence is { } l ? Ref(l) : null, sources,
            notes.Count > 0 ? notes : null);
    }

    /// <summary>A file's credits from its datasets' entries, in their order; the entries themselves are in the shared contents.</summary>
    public static (string Attribution, LicenceRef? Licence, IReadOnlyList<CreditSource> Sources, string Disclaimer) Of(
        IReadOnlyList<PlaceContent> contents, IReadOnlyDictionary<string, SourceInfo> registry)
    {
        ArgumentNullException.ThrowIfNull(contents);
        ArgumentNullException.ThrowIfNull(registry);
        var sources = contents.SelectMany(c => c.Sources).Distinct(StringComparer.Ordinal).Select(id => registry[id]).ToList();
        var own = contents.Select(c => c.Licence).OfType<LicenceRef>().DistinctBy(l => l.Id, StringComparer.Ordinal).ToList();
        return (
            string.Join(" · ", sources.Select(s => s.Attribution).Distinct(StringComparer.Ordinal)),
            own.Count == 1 ? own[0] : null,
            [.. sources.Select(s => new CreditSource(s.Id, s.Name, s.Publisher, s.Url, s.Attribution, s.Licence))],
            PublishedCredits.Disclaimer);
    }

    private static LicenceRef Ref(Licence licence) => new(licence.Id, licence.Name, licence.Url);
}
