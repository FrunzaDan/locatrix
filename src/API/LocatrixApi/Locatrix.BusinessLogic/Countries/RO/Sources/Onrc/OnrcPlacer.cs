using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Onrc;

/// <summary>What happened to a firm's seat: placed on a UAT, or why it is on no UAT.</summary>
public enum OnrcFate
{
    Placed,

    /// <summary>The county cell is blank.</summary>
    NoCounty,

    /// <summary>The county cell names no county.</summary>
    CountyUnmatched,

    /// <summary>The locality cell is blank.</summary>
    NoLocality,

    /// <summary>ONRC writes "***localitatea negasita***" (locality not found) for the seat.</summary>
    LocalityNotFound,

    /// <summary>The locality names more than one UAT of the county.</summary>
    LocalityAmbiguous,

    /// <summary>The locality names no UAT or locality of the county.</summary>
    LocalityUnmatched,
}

/// <summary>Where a seat goes: its fate, the county id (when the county is known) and the UAT id (when placed).</summary>
public sealed record OnrcPlace(OnrcFate Fate, string? CountyId, string? UatId, UatMatchKind? Kind, string? Detail);

/// <summary>
/// Places ONRC seats on UATs (ADR-0077) through the shared matcher (<see cref="UatNameMatcher.Resolve"/>, ADR-0046) with
/// SIRUTA's localities: the county by name, then the UAT part of "Sat Y, Comuna Z" / "Loc. Y, Oraş Z" first, then the
/// village or locality part; "Municipiul X", "Oraş X", "Comuna X", a bare name and "Bucureşti Sectorul N" as written.
/// Each distinct county and locality text is resolved once (15,707 pairs on 2026-12-03). Never another county.
/// </summary>
public sealed partial class OnrcPlacer(GeographyReference geography, UatLocalities? localities)
{
    private readonly Dictionary<(string County, string Locality), OnrcPlace> _cache = [];
    private readonly Dictionary<string, GeoEntity?> _counties = new(StringComparer.Ordinal);

    /// <summary>How many distinct county and locality texts were resolved.</summary>
    public int DistinctTexts => _cache.Count;

    public OnrcPlace Place(string county, string locality)
    {
        ArgumentNullException.ThrowIfNull(county);
        ArgumentNullException.ThrowIfNull(locality);
        if (_cache.TryGetValue((county, locality), out var known))
        {
            return known;
        }

        var place = Resolve(county, locality);
        _cache[(county, locality)] = place;
        return place;
    }

    /// <summary>The names to try for a locality text, the UAT part first. Public for tests.</summary>
    public static IReadOnlyList<string> Candidates(string locality)
    {
        ArgumentNullException.ThrowIfNull(locality);
        var parts = locality.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length <= 1)
        {
            return [.. parts];
        }

        // "Sat Y, Comuna Z": the UAT is the last part; then the village without its "Sat"/"Loc." word.
        var list = new List<string> { parts[^1] };
        list.AddRange(parts[..^1].Select(p => LocalityWordRegex().Replace(p, "").Trim()));
        return [.. list.Where(c => c.Length > 0).Distinct(StringComparer.Ordinal)];
    }

    private OnrcPlace Resolve(string county, string locality)
    {
        if (NameNormalizer.Key(county).Length == 0)
        {
            return new OnrcPlace(OnrcFate.NoCounty, null, null, null, null);
        }

        if (County(county) is not { } countyEntity)
        {
            return new OnrcPlace(OnrcFate.CountyUnmatched, null, null, null, null);
        }

        if (NameNormalizer.Key(locality).Length == 0)
        {
            return new OnrcPlace(OnrcFate.NoLocality, countyEntity.Id, null, null, null);
        }

        if (locality.StartsWith("***", StringComparison.Ordinal))
        {
            return new OnrcPlace(OnrcFate.LocalityNotFound, countyEntity.Id, null, null, null);
        }

        UatMatch? ambiguous = null;
        foreach (var name in Candidates(locality))
        {
            var match = UatNameMatcher.Resolve(geography, countyEntity, name, localities);
            if (match.Uat is not null)
            {
                return new OnrcPlace(OnrcFate.Placed, countyEntity.Id, match.Uat.Id, match.Kind, match.Detail);
            }

            ambiguous ??= match.Kind == UatMatchKind.Ambiguous ? match : null;
        }

        return ambiguous is not null
            ? new OnrcPlace(OnrcFate.LocalityAmbiguous, countyEntity.Id, null, UatMatchKind.Ambiguous, ambiguous.Detail)
            : new OnrcPlace(OnrcFate.LocalityUnmatched, countyEntity.Id, null, UatMatchKind.Unmatched, null);
    }

    private GeoEntity? County(string text)
    {
        if (_counties.TryGetValue(text, out var known))
        {
            return known;
        }

        var match = geography.Matcher.MatchName(GeoLevels.Nuts3, text);
        if (match.Entity is null)
        {
            match = geography.Matcher.MatchName(GeoLevels.Nuts3, NameNormalizer.KeyWithoutPrefix(text));
        }

        _counties[text] = match.Entity;
        return match.Entity;
    }

    /// <summary>"Sat ", "Loc. ", "Localitatea " before a village's or a town's locality's name.</summary>
    [GeneratedRegex(@"^\s*(sat(ul)?|loc\.?|localitatea)\s+", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.NonBacktracking)]
    private static partial Regex LocalityWordRegex();

    /// <summary>Counts as text for the report: "1,234".</summary>
    internal static string N(long n) => n.ToString("N0", CultureInfo.InvariantCulture);
}
