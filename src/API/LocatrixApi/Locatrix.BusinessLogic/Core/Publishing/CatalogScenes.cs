using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Localisation;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// The God's Eye scenes of the catalog (ADR-0043): each pack's <see cref="ICountryPack.ScenesFile"/>, read strictly,
/// every dataset, indicator, overlay, place and period checked against the catalog being written, and its level and
/// compared period against what God's Eye opens; a scene with a bad id or one God's Eye would show otherwise is left out
/// and reported as an error naming it.
/// </summary>
public static class CatalogScenes
{
    /// <summary>
    /// Issue code of a scene left out (a file that cannot be read, an id the catalog does not have, or a level or compared
    /// period God's Eye would not show).
    /// </summary>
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

    /// <summary>Every id or period of the scene that the catalog does not have, and what God's Eye would show otherwise, in words.</summary>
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

        foreach (var problem in GodsEyeProblems(view, country, catalog))
        {
            yield return problem;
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

    /// <summary>
    /// What God's Eye would not show as the scene says: the scene link carries the fill, its period and the
    /// compared indicator's key, never the level or the compared period (<c>features/gods-eye/scenes/scene-url.ts</c>), so both must be the
    /// ones God's Eye arrives at by itself (<c>gods-eye.component.ts</c>: <c>openScene</c>, <c>zoomFillLevel</c>,
    /// <c>comparePeriod</c>). Periods are read from the catalog's dataset periods (the web reads them per level from the
    /// observations; the catalog has them per dataset only).
    /// </summary>
    private static IEnumerable<string> GodsEyeProblems(SceneView view, CountryInfo country, PublishedCatalog catalog)
    {
        var fill = Dataset(catalog, view.Fill.DatasetId);
        if (fill is not null && country.Levels.Any(l => l.Id == view.Level))
        {
            var opened = OpenedLevels(view, fill, country);
            if (!opened.Contains(view.Level))
            {
                var names = opened.Count == 0 ? "none" : string.Join(" or ", opened.Select(l => $"'{l}'"));
                yield return view.Place is null
                    ? $"level '{view.Level}' is not the level God's Eye opens this scene at ({names}): it frames the coarse boundary level from afar and the fine one zoomed in, at the levels the fill's dataset has"
                    : $"level '{view.Level}' is not a level God's Eye can open this scene at ({names}): it frames the place, so the zoom follows the place's extent";
            }
        }

        // A period the dataset does not have is reported by IndicatorProblems.
        if (view.Compare is { Period: { } period } compare && Dataset(catalog, compare.DatasetId) is { } compared
            && compared.Periods.Contains(period))
        {
            var latest = compared.Periods.Max(StringComparer.Ordinal)!;
            if (view.Fill.Period is { } fillPeriod)
            {
                var shown = compared.Periods.Contains(fillPeriod) ? fillPeriod : latest;
                if (shown != period)
                {
                    yield return $"compare period '{period}' is not the period God's Eye shows ('{shown}'): it shows the compared indicator at the fill's period when its dataset has it, else at its latest";
                }
            }
            else if (compared.Periods.Count > 1)
            {
                yield return $"compare period '{period}' is not fixed: God's Eye shows the compared indicator at the period the fill shows (the reader's last choice or the latest, as the fill names none) when its dataset has it, else at its latest; give the fill a period";
            }
        }
    }

    /// <summary>
    /// The levels God's Eye can fill when it opens <paramref name="view"/>: the boundary levels in catalog order make the
    /// drill-down pair (the last two) and the levels above it (<c>shared/map/map-levels.ts</c>). A scene framed by a box opens
    /// zoomed in exactly when its level is the fine one (<c>openScene</c>'s zoom bounds around <c>DETAIL_ZOOM</c>), so it
    /// has one level; a scene framed on a place zooms to the place's extent, so either, or the place's own level above
    /// the pair when the dataset has it.
    /// </summary>
    private static IReadOnlyList<string> OpenedLevels(SceneView view, DatasetInfo fill, CountryInfo country)
    {
        var boundaries = country.Levels.Where(l => l.HasBoundaries).Select(l => l.Id).ToList();
        var (coarse, fine, extra) = boundaries.Count < 2
            ? (boundaries.FirstOrDefault(), (string?)null, (IReadOnlyList<string>)[])
            : (boundaries[^2], boundaries[^1], boundaries.GetRange(0, boundaries.Count - 2));
        string? Filled(bool detailed)
        {
            bool Has(string? level) => level is not null && fill.GeoLevels.Contains(level);
            if (!Has(coarse) && !Has(fine))
            {
                return extra.FirstOrDefault(Has) ?? coarse;
            }

            return (detailed && Has(fine)) || !Has(coarse) ? fine : coarse;
        }

        if (view.Place is null)
        {
            return Filled(fine is not null && view.Level == fine) is { } level ? [level] : [];
        }

        IEnumerable<string?> levels = [Filled(false), Filled(fine is not null)];
        if (extra.Contains(view.Level) && fill.GeoLevels.Contains(view.Level))
        {
            levels = levels.Append(view.Level);
        }

        return [.. levels.OfType<string>().Distinct(StringComparer.Ordinal)];
    }

    private static DatasetInfo? Dataset(PublishedCatalog catalog, string id) => catalog.Datasets.FirstOrDefault(d => d.Id == id);
}
