using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// The checks an overlay's style hints, tiles and time pass before it is published (ADR-0013, ADR-0016, ADR-0045). A
/// failure throws, so the overlay fails and its previous version stays.
/// </summary>
public static class OverlayStyleChecks
{
    /// <summary>
    /// Style hints must name declared properties: numbers for size and measures (the web app relies on it). Value
    /// bands belong to numbers, rise strictly, use known ratings and end with one open band. A group is never blank.
    /// </summary>
    public static void Validate(OverlayDraft draft)
    {
        ArgumentNullException.ThrowIfNull(draft);
        ValidateBands(draft);
        if (draft.Properties.FirstOrDefault(p => p.Group is not null && string.IsNullOrWhiteSpace(p.Group)) is { } blank)
        {
            throw new InvalidDataException($"Overlay {draft.Id}: the group of '{blank.Id}' is blank.");
        }

        var kinds = draft.Properties.ToDictionary(p => p.Id, p => p.Kind, StringComparer.Ordinal);
        void Require(string? id, string role, string? kind)
        {
            if (id is null)
            {
                return;
            }

            if (!kinds.TryGetValue(id, out var actual) || (kind is not null && actual != kind))
            {
                throw new InvalidDataException(
                    $"Overlay {draft.Id}: style {role} '{id}' is not a declared {kind ?? "property"}.");
            }
        }

        ValidateTiles(draft);
        ValidateCategories(draft);
        ValidateIcons(draft);
        Require(draft.Style.ColorBy, "colorBy", null);
        Require(draft.Style.SizeBy, "sizeBy", OverlayPropertyKind.Number);
        // Overlays by year (ADR-0045): a declared date property at a known resolution.
        if (draft.Time is { } time)
        {
            if (!OverlayTimeResolution.All.Contains(time.Resolution))
            {
                throw new InvalidDataException($"Overlay {draft.Id}: time resolution '{time.Resolution}' must be one of {string.Join(", ", OverlayTimeResolution.All)}.");
            }

            Require(time.Property, "time property", OverlayPropertyKind.Date);
        }

        foreach (var measure in draft.Style.Measures ?? [])
        {
            Require(measure, "measure", OverlayPropertyKind.Number);
        }
    }

    private static void ValidateBands(OverlayDraft draft)
    {
        foreach (var property in draft.Properties.Where(p => p.Bands is not null))
        {
            var bands = property.Bands!;
            var bounds = bands.Take(bands.Count - 1).Select(b => b.UpTo).ToList();
            if (property.Kind != OverlayPropertyKind.Number
                || bands.Count < 2
                || bands[^1].UpTo is not null
                || bounds.Any(b => b is null || !double.IsFinite(b.Value))
                || bounds.Zip(bounds.Skip(1)).Any(pair => pair.Second <= pair.First)
                || bands.Any(b => !BandRating.All.Contains(b.Rating) || string.IsNullOrWhiteSpace(b.Label)))
            {
                throw new InvalidDataException(
                    $"Overlay {draft.Id}: the bands of '{property.Id}' must be on a number, rise strictly, use the ratings {string.Join("/", BandRating.All)} and end with one open band.");
            }
        }
    }

    private static void ValidateTiles(OverlayDraft draft)
    {
        if (draft.Tiles is not { } spec)
        {
            return;
        }

        if (spec.MinZoom < 0 || spec.MaxZoom > 16 || spec.MaxZoom < spec.MinZoom)
        {
            throw new InvalidDataException($"Overlay {draft.Id}: tile zooms {spec.MinZoom}–{spec.MaxZoom} must lie within 0–16 and rise.");
        }

        // The web app classes a measure from every feature's value, which a tiled overlay never downloads.
        if (draft.Style.Measures is { Count: > 0 })
        {
            throw new InvalidDataException($"Overlay {draft.Id}: a tiled overlay cannot declare measures (ADR-0016).");
        }
    }

    /// <summary>An icon is a Material Symbols name, on the layer or a category.</summary>
    private static void ValidateIcons(OverlayDraft draft)
    {
        var icons = (draft.Style.Categories ?? []).Select(c => (Of: $"category '{c.Value}'", c.Icon)).Prepend((Of: "the layer", draft.Style.Icon));
        foreach (var (of, icon) in icons)
        {
            if (icon is not null && !OverlayIcon.IsName(icon))
            {
                throw new InvalidDataException($"Overlay {draft.Id}: the icon '{icon}' of {of} is no Material Symbols name ({OverlayIcon.Pattern}).");
            }
        }
    }

    private static void ValidateCategories(OverlayDraft draft)
    {
        // Severity ranks categories from less to more severe (1–3), for every category or none.
        var categories = draft.Style.Categories ?? [];
        if (categories.Any(c => c.Severity is not null)
            && (categories.Any(c => c.Severity is not (>= 1 and <= 3)) || draft.Style.ColorBy is null))
        {
            throw new InvalidDataException($"Overlay {draft.Id}: category severities must be 1–3 on every category of a colorBy property.");
        }

        // A rating says better or worse by a cited standard (-2 to 2), for every category or none, and is the only ranking.
        if (categories.Any(c => c.Rating is not null)
            && (categories.Any(c => c.Rating is not (>= -2 and <= 2) || c.Severity is not null)
                || draft.Style.ColorBy is null || draft.Style.Ordered is not null || draft.Style.Hue is not null))
        {
            throw new InvalidDataException($"Overlay {draft.Id}: category ratings must be -2 to 2 on every category of a colorBy property, without severities, ordered classes or a hue.");
        }

        // Ordered classes are neutral (no severity) and need categories to order.
        if (draft.Style.Ordered is not null
            && (draft.Style.Ordered != true || draft.Style.ColorBy is null || categories.Count == 0 || categories.Any(c => c.Severity is not null)))
        {
            throw new InvalidDataException($"Overlay {draft.Id}: ordered must be true, on the categories of a colorBy property, without severities.");
        }

        // A hue is for neutral categories or a single colour: never over a severity ranking or ordered classes.
        if (draft.Style.Hue is { } hue
            && (!OverlayHue.All.Contains(hue) || draft.Style.Ordered is not null || categories.Any(c => c.Severity is not null)))
        {
            throw new InvalidDataException($"Overlay {draft.Id}: hue '{hue}' must be one of {string.Join(", ", OverlayHue.All)}, without ordered classes or severities.");
        }
    }
}
