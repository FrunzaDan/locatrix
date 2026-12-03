using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Text;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Geography;

public enum MatchKind
{
    Exact,
    Alias,
    Wildcard,
    Ambiguous,
    Unmatched,
}

public sealed record GeoMatch(MatchKind Kind, GeoEntity? Entity, string Input)
{
    public bool IsMatch => Entity is not null;
}

/// <summary>
/// Resolves external geographic references to canonical entities (ADR-0003). Order: exact id/code,
/// normalized name within level (and optional parent), alias table, single-character wildcard for
/// encoding-damaged names ('?'). Anything else is Unmatched/Ambiguous and must be reported by the caller.
/// </summary>
public sealed class GeoMatcher
{
    private readonly Dictionary<string, GeoEntity> _byId;
    private readonly Dictionary<string, GeoEntity> _bySiruta;
    private readonly Dictionary<(string Level, string Key), List<GeoEntity>> _byName = [];
    private readonly IReadOnlyDictionary<(string Level, string Key), string> _aliases;

    public GeoMatcher(IEnumerable<GeoEntity> entities, IReadOnlyDictionary<(string Level, string Key), string>? aliases = null)
    {
        var list = entities.ToList();
        _byId = list.ToDictionary(e => e.Id, StringComparer.Ordinal);
        _bySiruta = list.Where(e => e.Codes.Siruta is not null && e.Level != GeoLevels.Nuts3)
            .ToDictionary(e => e.Codes.Siruta!, StringComparer.Ordinal);
        foreach (var e in list)
        {
            var key = (e.Level, NameNormalizer.KeyWithoutPrefix(e.Name));
            if (!_byName.TryGetValue(key, out var bucket))
            {
                _byName[key] = bucket = [];
            }

            bucket.Add(e);
        }

        _aliases = aliases ?? new Dictionary<(string, string), string>();
    }

    public IReadOnlyCollection<GeoEntity> Entities => _byId.Values;

    public GeoEntity? ById(string id) => _byId.GetValueOrDefault(id);

    /// <summary>Finds a UAT/locality by its SIRUTA code.</summary>
    public GeoEntity? BySiruta(string siruta) => _bySiruta.GetValueOrDefault(siruta);

    public GeoMatch MatchName(string level, string rawName, string? parentId = null)
    {
        var key = NameNormalizer.KeyWithoutPrefix(rawName);
        if (key.Length == 0)
        {
            return new GeoMatch(MatchKind.Unmatched, null, rawName);
        }

        var direct = Resolve(level, key, parentId);
        if (direct.Count == 1)
        {
            return new GeoMatch(MatchKind.Exact, direct[0], rawName);
        }

        if (direct.Count > 1)
        {
            return new GeoMatch(MatchKind.Ambiguous, null, rawName);
        }

        if (_aliases.TryGetValue((level, key), out var target))
        {
            var aliased = target.Contains('_', StringComparison.Ordinal) || _byId.ContainsKey(target)
                ? ById(target)
                : Resolve(level, target, parentId).SingleOrDefault();
            if (aliased is not null)
            {
                return new GeoMatch(MatchKind.Alias, aliased, rawName);
            }
        }

        if (key.Contains('?', StringComparison.Ordinal))
        {
            var pattern = new Regex("^" + Regex.Escape(key).Replace("\\?", ".", StringComparison.Ordinal) + "$",
                RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(100));
            var candidates = _byName
                .Where(kv => kv.Key.Level == level && pattern.IsMatch(kv.Key.Key))
                .SelectMany(kv => kv.Value)
                .Where(e => parentId is null || e.ParentId == parentId)
                .ToList();
            if (candidates.Count == 1)
            {
                return new GeoMatch(MatchKind.Wildcard, candidates[0], rawName);
            }

            if (candidates.Count > 1)
            {
                return new GeoMatch(MatchKind.Ambiguous, null, rawName);
            }
        }

        return new GeoMatch(MatchKind.Unmatched, null, rawName);
    }

    private List<GeoEntity> Resolve(string level, string key, string? parentId)
    {
        if (!_byName.TryGetValue((level, key), out var bucket))
        {
            return [];
        }

        return parentId is null ? bucket : bucket.Where(e => e.ParentId == parentId).ToList();
    }
}

/// <summary>Known irregular spellings in Romanian sources. Keys are normalized (<see cref="NameNormalizer.KeyWithoutPrefix"/>).</summary>
public static class RomanianGeoAliases
{
    public static IReadOnlyDictionary<(string Level, string Key), string> Create() =>
        new Dictionary<(string, string), string>
        {
            // ANOFM: "MUN. BUC." → Bucharest
            [(GeoLevels.Nuts3, "BUC")] = "BUCURESTI",
            [(GeoLevels.Nuts3, "BUCURESTI SECTOARE")] = "BUCURESTI",
            // ANOFM 2018–2022: "SATU M." → Satu Mare
            [(GeoLevels.Nuts3, "SATU M")] = "SATU MARE",
            // DRPCIV vehicle fleet 2015–2025: spellings from before the 1993 "â" reform.
            [(GeoLevels.Nuts3, "DIMBOVITA")] = "DAMBOVITA",
            [(GeoLevels.Nuts3, "VILCEA")] = "VALCEA",
            // CNAS health insurance houses: "BISTRITA", "CARAS".
            [(GeoLevels.Nuts3, "BISTRITA")] = "BISTRITA NASAUD",
            [(GeoLevels.Nuts3, "CARAS")] = "CARAS SEVERIN",
            // Ministry of Health hospital table: "Bistriţa-N.", "Caraş-S.", "M.Bucureşti".
            [(GeoLevels.Nuts3, "BISTRITA N")] = "BISTRITA NASAUD",
            [(GeoLevels.Nuts3, "CARAS S")] = "CARAS SEVERIN",
            [(GeoLevels.Nuts3, "M BUCURESTI")] = "BUCURESTI",
            // DRPCIV's 2022 fleet workbook titles Bihor's sheet with its registration code.
            [(GeoLevels.Nuts3, "BH")] = "BIHOR",
            // Ministry of Health's lists of units with beds (2015, 2018) misspell Teleorman.
            [(GeoLevels.Nuts3, "TELEROMAN")] = "TELEORMAN",
            // Ministry of Health yearbook tables 103–110: "Caraş-Sev.".
            [(GeoLevels.Nuts3, "CARAS SEV")] = "CARAS SEVERIN",
        };
}
