using Locatrix.BusinessLogic.Countries;
using Locatrix.BusinessLogic.Localisation;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Publishing;

/// <summary>
/// The God's Eye scenes of the catalog (ADR-0043): each pack's <see cref="ICountryPack.ScenesFile"/>, read strictly,
/// every dataset, indicator, overlay, place and period checked against the catalog being written; a scene with a bad id
/// is left out and reported as an error naming it.
/// </summary>
public static class CatalogScenes
{
    /// <summary>Issue code of a scene left out (a file that cannot be read, or an id the catalog does not have).</summary>
    public const string SceneInvalid = "scene.invalid";

    /// <summary>The scenes to publish, or null when there are none.</summary>
    /// <param name="placeExists">Whether a place id exists in a country (country code, place id); null: places are not checked.</param>
    public static IReadOnlyList<SceneInfo>? Load(
        IEnumerable<ICountryPack> packs, PublishedCatalog catalog, IssueLog issues, Func<string, string, bool>? placeExists = null)
    {
        ArgumentNullException.ThrowIfNull(packs);
        ArgumentNullException.ThrowIfNull(catalog);
        ArgumentNullException.ThrowIfNull(issues);
        var embedded = SceneFiles.EmbeddedFiles().ToDictionary(f => f.Path, f => f.Json, StringComparer.Ordinal);
        var files = new List<(string Path, string Json)>();
        foreach (var pack in packs)
        {
            if (pack.ScenesFile is not { } path)
            {
                continue;
            }

            if (embedded.TryGetValue(path, out var json))
            {
                files.Add((path, json));
            }
            else
            {
                issues.Error(SceneInvalid, $"Scenes {path}: the file of country {pack.Code} is not built into the pipeline; no scene of it is published.");
            }
        }

        return Load(files, catalog, issues, TextTranslations.EmbeddedLanguages, placeExists);
    }

    /// <summary>
    /// The scenes of <paramref name="files"/> (path, JSON) that pass every check against <paramref name="catalog"/>, in
    /// file order; null when none. A file that cannot be read and every scene with an unknown id are errors.
    /// </summary>
    public static IReadOnlyList<SceneInfo>? Load(
        IEnumerable<(string Path, string Json)> files, PublishedCatalog catalog, IssueLog issues,
        IReadOnlyCollection<string> languages, Func<string, string, bool>? placeExists = null)
    {
        ArgumentNullException.ThrowIfNull(files);
        ArgumentNullException.ThrowIfNull(catalog);
        ArgumentNullException.ThrowIfNull(issues);
        ArgumentNullException.ThrowIfNull(languages);
        var published = new List<SceneInfo>();
        foreach (var (path, json) in files)
        {
            LoadedScenes loaded;
            try
            {
                loaded = SceneFiles.Load(path, json, languages);
            }
            catch (InvalidDataException ex)
            {
                issues.Error(SceneInvalid, $"{ex.Message} No scene of this file is published.");
                continue;
            }

            foreach (var scene in loaded.Scenes)
            {
                var problems = Problems(scene, catalog, placeExists).ToList();
                if (problems.Count == 0)
                {
                    published.Add(scene);
                    continue;
                }

                issues.Error(SceneInvalid, $"Scene '{scene.Id}' ({path}) is left out: {string.Join("; ", problems)}.");
            }
        }

        return published.Count == 0 ? null : published;
    }

    /// <summary>Every id or period of the scene that the catalog does not have, in words.</summary>
    public static IEnumerable<string> Problems(SceneInfo scene, PublishedCatalog catalog, Func<string, string, bool>? placeExists = null)
    {
        ArgumentNullException.ThrowIfNull(scene);
        ArgumentNullException.ThrowIfNull(catalog);
        var country = catalog.Countries.FirstOrDefault(c => c.Code == scene.CountryCode);
        if (country is null)
        {
            yield return $"country '{scene.CountryCode}' is not in the catalog";
            yield break;
        }

        var levels = country.Levels.Select(l => l.Id).ToHashSet(StringComparer.Ordinal);
        var view = scene.View;
        if (!levels.Contains(view.Level))
        {
            yield return $"level '{view.Level}' is not a level of {country.Code}";
        }

        foreach (var problem in IndicatorProblems("fill", view.Fill, view.Level, scene.CountryCode, catalog))
        {
            yield return problem;
        }

        if (view.Compare is { } compare)
        {
            foreach (var problem in IndicatorProblems("compare", compare, view.Level, scene.CountryCode, catalog))
            {
                yield return problem;
            }
        }

        if (view.From is { } from && Dataset(catalog, view.Fill.DatasetId) is { } fillDataset && !fillDataset.Periods.Contains(from))
        {
            yield return $"'from' period '{from}' is not a period of dataset '{fillDataset.Id}'";
        }

        foreach (var overlayId in view.Overlays ?? [])
        {
            var overlay = catalog.Overlays?.FirstOrDefault(o => o.Id == overlayId);
            if (overlay is null || overlay.CountryCode != scene.CountryCode)
            {
                yield return $"overlay '{overlayId}' is not in the catalog for {scene.CountryCode}";
            }
            else if (view.Measures?.FirstOrDefault(m => m.OverlayId == overlayId) is { } measure
                && !(overlay.Style.Measures ?? []).Contains(measure.Property))
            {
                yield return $"overlay '{overlayId}' has no measure '{measure.Property}'";
            }
        }

        if (view.Place is { } place && placeExists is not null && !placeExists(scene.CountryCode, place))
        {
            yield return $"place '{place}' is not a place of {scene.CountryCode}";
        }

        if (scene.Scatter is { } scatter)
        {
            if (!levels.Contains(scatter.Level))
            {
                yield return $"scatter level '{scatter.Level}' is not a level of {country.Code}";
            }

            foreach (var problem in IndicatorProblems("scatter x", scatter.X, scatter.Level, scene.CountryCode, catalog)
                .Concat(IndicatorProblems("scatter y", scatter.Y, scatter.Level, scene.CountryCode, catalog)))
            {
                yield return problem;
            }
        }
    }

    private static IEnumerable<string> IndicatorProblems(string role, SceneIndicator indicator, string level, string countryCode, PublishedCatalog catalog)
    {
        var dataset = Dataset(catalog, indicator.DatasetId);
        if (dataset is null || dataset.CountryCode != countryCode)
        {
            yield return $"{role} dataset '{indicator.DatasetId}' is not in the catalog for {countryCode}";
            yield break;
        }

        if (dataset.Indicators.All(i => i.Id != indicator.IndicatorId))
        {
            yield return $"{role} indicator '{indicator.IndicatorId}' is not an indicator of dataset '{dataset.Id}'";
        }

        if (!dataset.GeoLevels.Contains(level))
        {
            yield return $"{role} dataset '{dataset.Id}' is not published at level '{level}'";
        }

        if (indicator.Period is { } period && !dataset.Periods.Contains(period))
        {
            yield return $"{role} period '{period}' is not a period of dataset '{dataset.Id}'";
        }
    }

    private static DatasetInfo? Dataset(PublishedCatalog catalog, string id) => catalog.Datasets.FirstOrDefault(d => d.Id == id);
}
