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
/// category names, God's Eye scenes (ADR-0043), live layers, every text in the other languages and the plural forms of
/// the count units (<see cref="UnitFormTable"/>), over the whole catalog (entries kept from the previous build
/// included). Its own report step; the runner publishes the catalog it leaves in the context.
/// </summary>
public sealed class CatalogTextsStep(IReadOnlyList<ICountryFileStep> countryFiles) : IPipelineStep
{
    public const string StepId = "catalog-texts";

    public string Id => StepId;

    public PipelinePhase Phase => PipelinePhase.CatalogTexts;

    public bool Active => true;


    /// <summary>The code hash its fingerprint records: runs on every build.</summary>

    public string? CodeHash => null;

    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) => null;

    public Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var issues = new IssueLog();
        var timer = Stopwatch.StartNew();
        var packs = context.Packs;
        // Each entry carries the ids it was published under before (ADR-0063), kept and carried-over entries too.
        var datasets = context.Datasets.Select(d => d with { FormerIds = CountryPacks.FormerIdsOf(packs, d.CountryCode, d.Id) }).ToList();
        // Related lists (ADR-0084) checked over the whole catalog: a link to a list that is not published is dropped.
        datasets = [.. RelatedItemsCheck.Apply(datasets, issues)];
        var overlays = context.Overlays.Select(o => o with { FormerIds = CountryPacks.FormerIdsOf(packs, o.CountryCode, o.Id) }).ToList();
        var catalog = new PublishedCatalog(
            PublishedCatalog.CurrentSchemaVersion, context.BuildTime,
            packs.Select(pack => CountryEntry(context, pack)).ToList(),
            [.. ArtifactPublisher.Sources.Select(s => context.SourceImages.TryGetValue(s.Id, out var images) ? s with { Icon = images.Icon, Logo = images.Logo, LogoLight = images.LogoLight ? true : null } : s)],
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

        try
        {
            // How counts are written with their unit in each language ("1 unit", "26 de unități"); without the table the
            // units are written as their catalog text, as before.
            catalog = UnitFormTable.Embedded.Apply(catalog, TextTranslations.Embedded, issues);
        }
        catch (Exception ex) when (ex is InvalidDataException or System.Text.Json.JsonException or KeyNotFoundException)
        {
            issues.Error(IssueCodes.BuildFailed, $"{UnitFormTable.FileName}: {ex.Message}");
            context.Logger.LogError(ex, "Unit plural forms could not be read.");
        }

        context.Catalog = catalog;
        var textCount = CatalogLocaliser.Texts(catalog).Count();
        context.Steps.Add(new BuildStepResult(StepId, "texts",
            issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published,
            context.BuildTime, timer.ElapsedMilliseconds, textCount, issues.HasErrors ? 0 : textCount, issues.Issues));
        return Task.CompletedTask;
    }

    /// <summary>
    /// A country's catalog entry: its levels, boundaries, place files and per-country files (the headline indicators are
    /// in its content file, ADR-0065).
    /// </summary>
    private CountryInfo CountryEntry(StepContext context, ICountryPack pack)
    {
        var country = pack.CountryInfo(context.Geographies[pack.Code], context.BoundariesOf(pack.Code).ToCountryBoundaries());
        var withPlaces = country with { Places = context.PlaceFiles[pack.Code] };
        return countryFiles.Aggregate(withPlaces, (entry, step) => step.WithCountryFile(entry, context.Publisher));
    }
}
