using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Sources.Tabular;

/// <summary>
/// Finds the place of a <c>table</c> row from its place cell (and parent cell) by the spec's scheme. A row whose place is
/// not found is reported here (geo.unmatched or geo.ambiguous) and its values are left out by the caller.
/// </summary>
public sealed class TablePlaces
{
    private readonly TableGeoSpecFile _geo;
    private readonly BuildContext _context;
    private readonly Dictionary<string, GeoEntity> _labels;
    private readonly string? _parentLevel;

    public TablePlaces(TableGeoSpecFile geo, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(geo);
        ArgumentNullException.ThrowIfNull(context);
        _geo = geo;
        _context = context;
        _labels = new Dictionary<string, GeoEntity>(StringComparer.Ordinal);
        foreach (var (label, id) in geo.Places ?? new Dictionary<string, string>())
        {
            _labels[NameNormalizer.Key(label)] = context.Geography.Matcher.ById(id.Trim())
                ?? throw new InvalidDataException($"'places' maps '{label}' to '{id}', which is no place of the geography.");
        }

        var child = context.Geography.AtLevel(geo.Level).FirstOrDefault(e => e.ParentId is not null);
        _parentLevel = child is null ? null : context.Geography.Matcher.ById(child.ParentId!)?.Level;
    }

    /// <summary>
    /// The place of one row, or null (reported). <paramref name="parent"/> is the parent cell (scheme name with a parent
    /// column), <paramref name="period"/> the context of the report's line.
    /// </summary>
    public GeoEntity? Find(string cell, string? parent, string period)
    {
        var text = cell.Trim();
        if (_labels.TryGetValue(NameNormalizer.Key(text), out var labelled))
        {
            return labelled;
        }

        if (_geo.Scheme == "name")
        {
            return ByName(text, parent, period);
        }

        var geography = _context.Geography;
        var found = _geo.Scheme switch
        {
            "local-code" => geography.MunicipalityOf(text),
            "nuts" => geography.Matcher.ByCode(GeoCodeSchemes.Nuts, text, _geo.Level) is [var byNuts, ..] ? byNuts : null,
            "county-code" => geography.Matcher.ByCode(GeoCodeSchemes.CountyCode, text, GeoLevels.Nuts3) is [var county, ..] ? county : null,
            _ => geography.Matcher.ById(text),
        };
        if (found is null || found.Level != _geo.Level)
        {
            _context.Issues.Warning(IssueCodes.GeoUnmatched, $"'{text}' is no {_geo.Scheme} of a place at level {_geo.Level}; the row's values are left out.", period);
            return null;
        }

        return found;
    }

    private GeoEntity? ByName(string name, string? parent, string period)
    {
        string? parentId = null;
        if (_geo.ParentColumn is not null)
        {
            var parentMatch = _parentLevel is null ? null : _context.Geography.Matcher.MatchName(_parentLevel, parent ?? "");
            if (parentMatch is not { IsMatch: true })
            {
                _context.Issues.Warning(IssueCodes.GeoUnmatched, $"'{name}': its parent '{parent}' matches no place; the row's values are left out.", period);
                return null;
            }

            Fuzzy(parentMatch, period);
            parentId = parentMatch.Entity!.Id;
        }

        var match = _context.Geography.Matcher.MatchName(_geo.Level, name, parentId);
        if (!match.IsMatch)
        {
            _context.ReportUnmatched(match, period);
            return null;
        }

        Fuzzy(match, period);
        return match.Entity;
    }

    private void Fuzzy(GeoMatch match, string period)
    {
        if (match.Kind is MatchKind.Alias or MatchKind.Wildcard)
        {
            _context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"'{match.Input.Trim()}' matched {match.Entity!.Id} ({match.Entity.Name}) by {match.Kind.ToString().ToLowerInvariant()}.", period);
        }
    }
}
