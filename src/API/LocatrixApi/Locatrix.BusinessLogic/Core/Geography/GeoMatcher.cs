using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Core.Geography;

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
    private readonly Dictionary<string, GeoEntity> _byLocalCode;
    private readonly Dictionary<(string Scheme, string Value), List<GeoEntity>> _byCode = [];
    private readonly Dictionary<(string Level, string Key), List<GeoEntity>> _byName = [];
    private readonly IReadOnlyDictionary<(string Level, string Key), string> _aliases;

    /// <param name="localCodeScheme">The scheme of the country's national local code (the pack's); null: none.</param>
    public GeoMatcher(
        IEnumerable<GeoEntity> entities, IReadOnlyDictionary<(string Level, string Key), string>? aliases = null, string? localCodeScheme = null)
    {
        var list = entities.ToList();
        _byId = list.ToDictionary(e => e.Id, StringComparer.Ordinal);
        foreach (var e in list)
        {
            foreach (var code in e.Codes)
            {
                if (!_byCode.TryGetValue((code.Scheme, code.Value), out var sharing))
                {
                    _byCode[(code.Scheme, code.Value)] = sharing = [];
                }

                sharing.Add(e);
            }
        }

        // A county's local code is not a municipality's or a locality's: counties are found by name or NUTS code.
        _byLocalCode = localCodeScheme is null
            ? new Dictionary<string, GeoEntity>(StringComparer.Ordinal)
            : list.Where(e => e.Level != GeoLevels.Nuts3 && e.Codes.Code(localCodeScheme) is not null)
                .ToDictionary(e => e.Codes.Code(localCodeScheme)!, StringComparer.Ordinal);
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

    /// <summary>
    /// Finds a municipality or locality by its national local code (the pack's local scheme, ADR-0063); null when the
    /// code is unknown or the matcher has no local scheme.
    /// </summary>
    public GeoEntity? ByLocalCode(string localCode) => _byLocalCode.GetValueOrDefault(localCode);

    /// <summary>
    /// The places at <paramref name="level"/> whose code in <paramref name="scheme"/> is <paramref name="value"/>
    /// (ordinal; ADR-0063). A code can be shared: a municipality carries its county's NUTS code and county number.
    /// </summary>
    public IReadOnlyList<GeoEntity> ByCode(string scheme, string value, string level) =>
        _byCode.TryGetValue((scheme, value), out var sharing) ? [.. sharing.Where(e => e.Level == level)] : [];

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
            var candidates = _byName
                .Where(kv => kv.Key.Level == level && WildcardEquals(key, kv.Key.Key))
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

    /// <summary>
    /// Whether <paramref name="candidate"/> equals <paramref name="pattern"/> where each '?' of the pattern stands for any
    /// one character (ordinal). A plain comparison, not a regex: a regex match timeout measures wall time and fired on a
    /// CPU-starved machine (parallel builds).
    /// </summary>
    private static bool WildcardEquals(string pattern, string candidate)
    {
        if (pattern.Length != candidate.Length)
        {
            return false;
        }

        for (var i = 0; i < pattern.Length; i++)
        {
            if (pattern[i] != '?' && pattern[i] != candidate[i])
            {
                return false;
            }
        }

        return true;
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
