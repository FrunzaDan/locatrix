using System.Diagnostics;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Localisation;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Core.Pipeline.Steps;

/// <summary>
/// The catalog and its texts (ADR-0029): each country's entry (with the files of every <see cref="ICountryFileStep"/>),
/// the featured indicators, category names, God's Eye scenes (ADR-0043), live layers, and every text in the other
/// languages, over the whole catalog (entries kept from the previous build included). Its own report step; the runner
/// publishes the catalog it leaves in the context.
/// </summary>
public sealed class CatalogTextsStep(IReadOnlyList<ICountryFileStep> countryFiles) : IPipelineStep
{
    public const string StepId = "catalog-texts";

    public string Id => StepId;

    public PipelinePhase Phase => PipelinePhase.CatalogTexts;

    public bool Active => true;

    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) => null;

    public Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var issues = new IssueLog();
        var timer = Stopwatch.StartNew();
        var packs = context.Packs;
        // Each entry carries the ids it was published under before (ADR-0063), kept and carried-over entries too.
        var datasets = context.Datasets.Select(d => d with { FormerIds = CountryPacks.FormerIdsOf(packs, d.CountryCode, d.Id) }).ToList();
        var overlays = context.Overlays.Select(o => o with { FormerIds = CountryPacks.FormerIdsOf(packs, o.CountryCode, o.Id) }).ToList();
        var catalog = new PublishedCatalog(
            PublishedCatalog.CurrentSchemaVersion, context.BuildTime,
            packs.Select(pack => CountryEntry(context, pack, issues)).ToList(),
            ArtifactPublisher.Sources,
            datasets.OrderBy(d => d.Category, StringComparer.Ordinal).ThenBy(d => d.Id, StringComparer.Ordinal).ToList(),
            overlays.Count == 0 ? null : overlays.OrderBy(o => o.Category, StringComparer.Ordinal).ThenBy(o => o.Id, StringComparer.Ordinal).ToList(),
            CountryPacks.Published(CountryPacks.Categories(packs),
                datasets.Select(d => d.Category).Concat(overlays.Select(o => o.Category))));
        // God's Eye scenes (ADR-0043, wave 13 agent S): checked against this catalog, before its texts are translated.
        catalog = catalog with
        {
            Scenes = CatalogScenes.Load(packs, catalog, issues,
                (country, place) => context.Geographies.TryGetValue(country, out var g) && g.Entities.Any(e => e.Id == place)),
            Live = CatalogLive.Published(packs, catalog.Sources, issues),
        };
        try
        {
            catalog = CatalogLocaliser.Localise(catalog, TextTranslations.Embedded, issues);
        }
        catch (Exception ex) when (ex is InvalidDataException or System.Text.Json.JsonException)
        {
            // A broken translation file fails this step only: the catalog is published in English.
            issues.Error(IssueCodes.BuildFailed, ex.Message);
            context.Logger.LogError(ex, "Catalog translations could not be read.");
        }

        context.Catalog = catalog;
        var textCount = CatalogLocaliser.Texts(catalog).Count();
        context.Steps.Add(new BuildStepResult(StepId, "texts",
            issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published,
            context.BuildTime, timer.ElapsedMilliseconds, textCount, issues.HasErrors ? 0 : textCount, issues.Issues));
        return Task.CompletedTask;
    }

    /// <summary>A country's catalog entry: its levels, boundaries, featured indicators, place files and per-country files.</summary>
    private CountryInfo CountryEntry(StepContext context, ICountryPack pack, IssueLog issues)
    {
        var featured = CountryPacks.PublishedFeatured(pack.Featured, context.Datasets, issues);
        var country = pack.CountryInfo(context.Geographies[pack.Code], context.BoundariesOf(pack.Code).ToCountryBoundaries(), featured);
        var withPlaces = country with { Places = context.PlaceFiles[pack.Code] };
        return countryFiles.Aggregate(withPlaces, (entry, step) => step.WithCountryFile(entry, context.Publisher));
    }
}
