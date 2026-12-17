using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;

/// <summary>Where one row's money went: a UAT, a county council, or nowhere (reported).</summary>
public sealed record MdlpaPlace(GeoEntity? Uat, GeoEntity? Council);

/// <summary>Rows and lei of one file (or list): placed on UATs, on county councils, reported, and repeated rows.</summary>
public sealed class MdlpaTally
{
    public int Rows { get; set; }

    public double Lei { get; set; }

    public int UatRows { get; set; }

    public double UatLei { get; set; }

    public int CouncilRows { get; set; }

    public double CouncilLei { get; set; }

    public int ReportedRows { get; set; }

    public double ReportedLei { get; set; }

    public int DuplicateRows { get; set; }

    public double DuplicateLei { get; set; }

    /// <summary>Adds another tally's rows and lei to this one.</summary>
    public void Add(MdlpaTally other)
    {
        ArgumentNullException.ThrowIfNull(other);
        Rows += other.Rows;
        Lei += other.Lei;
        UatRows += other.UatRows;
        UatLei += other.UatLei;
        CouncilRows += other.CouncilRows;
        CouncilLei += other.CouncilLei;
        ReportedRows += other.ReportedRows;
        ReportedLei += other.ReportedLei;
        DuplicateRows += other.DuplicateRows;
        DuplicateLei += other.DuplicateLei;
    }

    /// <summary>"N rows, X lei: A lei to n UATs' rows, B lei to county councils, C lei reported, D lei repeated".</summary>
    public string Describe() => string.Create(CultureInfo.InvariantCulture,
        $"{Rows:N0} rows, {Lei:N2} lei: {UatLei:N2} lei on UATs ({UatRows:N0} rows), {CouncilLei:N2} lei to county councils ({CouncilRows:N0} rows), {ReportedLei:N2} lei on no place ({ReportedRows:N0} rows){(DuplicateRows > 0 ? $", {DuplicateLei:N2} lei in {DuplicateRows:N0} rows repeated from an earlier file (counted once)" : "")}");
}

/// <summary>One payment file's tally: the year and month the file is for, its name, its rows and lei.</summary>
public sealed record MdlpaFileTally(int Year, int Month, string Name, MdlpaTally Tally);

/// <summary>
/// Places the rows of MDLPA's programme files (ADR-0046): a UAT through <see cref="UatNameMatcher"/> (by name inside the
/// row's county; Bucharest's sectors to the municipality), a county council to its county, anything else (associations,
/// partnerships, unmatched names) reported with its rows and lei, never spread. Sums values per indicator, place and
/// period, and gives the observations: UATs, their county and national sums, and county councils with their national sum.
/// </summary>
public sealed class MdlpaLedger(BuildContext context, UatLocalities? localities = null)
{
    private readonly Dictionary<(string Indicator, string Geo, string Period), double> _values = [];
    private readonly Dictionary<(string County, string Key), GeoEntity?> _matches = [];
    private readonly Dictionary<(string County, string Name, string Why), (int Rows, double Lei)> _unplaced = [];
    private readonly HashSet<(string County, string Name)> _councilsByName = [];
    private GeoEntity? _bucharest;
    private bool _bucharestLooked;

    /// <summary>
    /// The place of one row: a county council (by the list's type or the name) to its county; an association or
    /// partnership to no place; else the UAT the name matches in the county.
    /// </summary>
    public MdlpaPlace Place(GeoEntity county, string name, string? type = null)
    {
        ArgumentNullException.ThrowIfNull(county);
        return MdlpaFiles.Classify(name, type) switch
        {
            MdlpaBeneficiaryKind.CountyCouncil => new MdlpaPlace(null, county),
            MdlpaBeneficiaryKind.Other => new MdlpaPlace(null, null),
            _ => MatchUat(county, name) is { } uat ? new MdlpaPlace(uat, null) : CouncilByCountyName(county, name),
        };
    }

    /// <summary>
    /// The place of a payment whose file names no county: the UAT only if exactly one UAT in the country has the name
    /// (reported); a county council, an association, a bare county name or a name several UATs share stays on no place.
    /// </summary>
    public MdlpaPlace PlaceWithoutCounty(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        switch (MdlpaFiles.Classify(name))
        {
            case MdlpaBeneficiaryKind.Other:
                return new MdlpaPlace(null, null);
            case MdlpaBeneficiaryKind.CountyCouncil:
                // "CJ BACAU": the council of the county the name gives.
                var rest = MdlpaFiles.CountyLabel(NameNormalizer.Key(name).Replace("CONSILIUL JUDETEAN", "", StringComparison.Ordinal)
                    .Replace("C J ", "", StringComparison.Ordinal).Replace("CJ ", "", StringComparison.Ordinal));
                return context.Geography.Matcher.MatchName(GeoLevels.Nuts3, rest) is { Kind: MatchKind.Exact, Entity: { } council }
                    ? new MdlpaPlace(null, council)
                    : new MdlpaPlace(null, null);
        }

        var cacheKey = ("", name.Trim());
        if (!_matches.TryGetValue(cacheKey, out var found))
        {
            foreach (var candidate in MdlpaFiles.NameCandidates(name))
            {
                // A bare county name ("SIBIU") may be the county council or the county seat: never guessed.
                if (NameNormalizer.Key(candidate) == NameNormalizer.KeyWithoutPrefix(candidate)
                    && context.Geography.Matcher.MatchName(GeoLevels.Nuts3, candidate).Kind == MatchKind.Exact)
                {
                    break;
                }

                var match = context.Geography.Matcher.MatchName(GeoLevels.Lau, candidate);
                if (match.Kind == MatchKind.Exact && match.Entity is { } entity)
                {
                    var county = context.Geography.Matcher.ById(entity.ParentId!)!;
                    context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"'{name}' (file names no county) matched {entity.Id} ({entity.Name}, {county.Name}): the only UAT with the name.", entity.Id);
                    found = entity;
                    break;
                }
            }

            _matches[cacheKey] = found;
        }

        return new MdlpaPlace(found, null);
    }

    /// <summary>
    /// A payment list's beneficiary that matches no UAT but is the county's own name ("Vrancea", "Maramureş") or the county
    /// glued to "CJ" ("CJBistriţa-Năsăud", "JCJ Buzău") is the county council (reported); anything else stays on no place.
    /// </summary>
    private MdlpaPlace CouncilByCountyName(GeoEntity county, string name)
    {
        var key = NameNormalizer.Key(name);
        foreach (var prefix in new[] { "JCJ ", "CJ ", "CJ" })
        {
            if (key.StartsWith(prefix, StringComparison.Ordinal))
            {
                key = key[prefix.Length..];
                break;
            }
        }

        if (key == NameNormalizer.KeyWithoutPrefix(county.Name))
        {
            if (_councilsByName.Add((county.Id, name.Trim())))
            {
                context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"'{name}' ({county.Name}) matches no UAT and names the county: read as its county council (reported once).", county.Id);
            }

            return new MdlpaPlace(null, county);
        }

        return new MdlpaPlace(null, null);
    }

    /// <summary>Adds one row's lei (and objectives) to its place and to the tally; a row on no place is kept for the report.</summary>
    public void Add(MdlpaPlace place, GeoEntity? county, string name, string? type, string period, MdlpaTally tally, (string Uat, string Council) indicators, double value,
        (string Uat, string Council)? countIndicators = null)
    {
        ArgumentNullException.ThrowIfNull(place);
        ArgumentNullException.ThrowIfNull(tally);
        tally.Rows++;
        tally.Lei += value;
        if (place.Uat is { } uat)
        {
            Plus(indicators.Uat, uat.Id, period, value);
            if (countIndicators is { } c)
            {
                Plus(c.Uat, uat.Id, period, 1);
            }

            tally.UatRows++;
            tally.UatLei += value;
        }
        else if (place.Council is { } council)
        {
            Plus(indicators.Council, council.Id, period, value);
            if (countIndicators is { } c)
            {
                Plus(c.Council, council.Id, period, 1);
            }

            tally.CouncilRows++;
            tally.CouncilLei += value;
        }
        else
        {
            var why = MdlpaFiles.Classify(name, type) == MdlpaBeneficiaryKind.Other ? "an association or partnership, not one UAT" : "matches no UAT of the county";
            var key = (county?.Name ?? "no county named", name.Trim(), county is null && why.StartsWith("matches", StringComparison.Ordinal) ? "names no county, and its name is no UAT's alone (or a bare county name)" : why);
            var (rows, lei) = _unplaced.GetValueOrDefault(key);
            _unplaced[key] = (rows + 1, lei + value);
            tally.ReportedRows++;
            tally.ReportedLei += value;
        }
    }

    /// <summary>Reports each beneficiary placed nowhere once, with its rows and lei (largest first).</summary>
    public void ReportUnplaced(string what)
    {
        foreach (var ((county, name, why), (rows, lei)) in _unplaced.OrderByDescending(p => p.Value.Lei))
        {
            context.Issues.Warning(why.StartsWith("an association", StringComparison.Ordinal) ? "source.money_not_one_uat" : IssueCodes.GeoUnmatched,
                string.Create(CultureInfo.InvariantCulture, $"{what}: '{name}' ({county}) {why}; {lei:N2} lei in {rows:N0} rows are on no place."), county);
        }
    }

    /// <summary>
    /// Observations of a UAT indicator (UATs, county sums of the UATs, the national sum) and of its county-council indicator
    /// (counties, the national sum).
    /// </summary>
    public IEnumerable<Observation> Observations(string uatIndicator, string councilIndicator)
    {
        var country = context.Geography.CountryCode;
        foreach (var group in _values.Where(v => v.Key.Indicator == uatIndicator).GroupBy(v => v.Key.Period).OrderBy(g => g.Key, StringComparer.Ordinal))
        {
            var counties = new SortedDictionary<string, double>(StringComparer.Ordinal);
            foreach (var ((_, geo, period), value) in group.OrderBy(v => v.Key.Geo, StringComparer.Ordinal))
            {
                yield return new Observation(uatIndicator, geo, period, Math.Round(value, 2));
                var parent = context.Geography.Matcher.ById(geo)!.ParentId!;
                counties[parent] = counties.GetValueOrDefault(parent) + value;
            }

            foreach (var (county, value) in counties)
            {
                yield return new Observation(uatIndicator, county, group.Key, Math.Round(value, 2));
            }

            yield return new Observation(uatIndicator, country, group.Key, Math.Round(counties.Values.Sum(), 2));
        }

        foreach (var group in _values.Where(v => v.Key.Indicator == councilIndicator).GroupBy(v => v.Key.Period).OrderBy(g => g.Key, StringComparer.Ordinal))
        {
            foreach (var ((_, geo, period), value) in group.OrderBy(v => v.Key.Geo, StringComparer.Ordinal))
            {
                yield return new Observation(councilIndicator, geo, period, Math.Round(value, 2));
            }

            yield return new Observation(councilIndicator, country, group.Key, Math.Round(group.Sum(v => v.Value), 2));
        }
    }

    private void Plus(string indicator, string geo, string period, double value) =>
        _values[(indicator, geo, period)] = _values.GetValueOrDefault((indicator, geo, period)) + value;

    /// <summary>
    /// The one route from an MDLPA name to a UAT (ADR-0046): Bucharest's sectors to the municipality, then the shared
    /// village-aware <see cref="UatNameMatcher.Resolve"/> on each name candidate ("CL X" → "X", a former name in brackets);
    /// its source aliases hold the names MDLPA writes differently; then a listed misspelling of the county
    /// (<see cref="MdlpaPaymentSpellings"/>, info <c>geo.spelling</c>). Non-exact matches are reported once per name and county.
    /// </summary>
    private GeoEntity? MatchUat(GeoEntity county, string label)
    {
        // Keyed on the label as written: "Rimnicelu" and "RÎMNICELU" share a normalised key but not a match.
        var cacheKey = (county.Id, label.Trim());
        if (_matches.TryGetValue(cacheKey, out var cached))
        {
            return cached;
        }

        GeoEntity? found = null;
        if (MdlpaFiles.Sector(label) is { } sector)
        {
            found = Bucharest();
            if (found is not null)
            {
                context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"'{label}' is Bucharest's sector {sector}: added to {found.Id} ({found.Name}).", county.Id);
            }
        }

        var candidates = MdlpaFiles.NameCandidates(label);
        foreach (var name in candidates)
        {
            if (found is not null)
            {
                break;
            }

            var match = UatNameMatcher.Resolve(context.Geography, county, name, localities);
            if (match.Uat is null)
            {
                continue;
            }

            if (match.Kind != UatMatchKind.Exact || !ReferenceEquals(name, candidates[0]))
            {
                context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"'{label}' ({county.Name}) matched {match.Uat.Id} ({match.Uat.Name}) as '{name}' ({match.Kind.ToString().ToLowerInvariant()}{(match.Detail is null ? "" : ": " + match.Detail)}).", county.Id);
            }

            found = match.Uat;
        }

        // A listed misspelling (MdlpaPaymentSpellings): only when nothing else matched, only in the target UAT's county.
        foreach (var name in found is null ? candidates : [])
        {
            if (MdlpaPaymentSpellings.Find(context.Geography, county, name) is { } spelt)
            {
                context.Issues.Info("geo.spelling", $"'{label}' ({county.Name}) is {spelt.Uat.Id} ({spelt.Uat.Name}): {spelt.Spelling.Reason}.", county.Id);
                found = spelt.Uat;
                break;
            }
        }

        _matches[cacheKey] = found;
        return found;
    }

    private GeoEntity? Bucharest()
    {
        if (!_bucharestLooked)
        {
            _bucharestLooked = true;
            _bucharest = context.Geography.AtLevel(GeoLevels.Lau).FirstOrDefault(u => NameNormalizer.KeyWithoutPrefix(u.Name) == "BUCURESTI");
        }

        return _bucharest;
    }
}
