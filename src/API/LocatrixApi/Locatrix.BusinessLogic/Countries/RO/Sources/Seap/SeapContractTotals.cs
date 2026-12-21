using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Seap;

/// <summary>
/// SEAP contracts summed per place and calendar year of the contract date (ADR-0046). A contract is counted once: rows
/// of one file with the same authority CUI, award notice, contract number, kind, date and value are one contract (a row
/// per winner of a consortium), and a later quarter's file that gives the same contract again (a republished notice)
/// replaces it, with its value if it was revised. Contracts on their own and
/// contracts under a framework agreement are counted; framework agreements themselves (a ceiling, not a contract) and
/// concessions are left out and reported. An authority is placed through the MF list (<see cref="PublicEntityDirectory"/>):
/// its town hall and the institutions it funds on the UAT, county councils and their institutions on the county; national
/// and other bodies, CUIs missing from the list and seats that match no UAT are reported with their sums.
/// Counting and placing (<c>SeapContractTotals.Reduce.cs</c>) is kept in the disk cache; this file is what every build
/// computes from it.
/// </summary>
public sealed partial class SeapContractTotals(PublicEntityDirectory directory)
{
    /// <summary>
    /// The observations for <paramref name="years"/>: per UAT the contract value and count of its town hall, of the
    /// institutions the town hall funds and their total; per county the sums of its UATs and its county council's own;
    /// the country the sums of the counties. A UAT or county whose town hall or council is in the MF list but signed no
    /// contract in a year gets 0 ("none recorded").
    /// </summary>
    public List<Observation> Observations(IReadOnlyList<int> years, GeographyReference geography)
    {
        ArgumentNullException.ThrowIfNull(years);
        ArgumentNullException.ThrowIfNull(geography);
        PlaceAll();
        var uats = directory.Entities.Where(e => e.Role == PublicEntityRole.TownHall && e.Uat is not null).Select(e => e.Uat!.Id)
            .Concat(_placed.Keys.Where(k => k.Part != CountyCouncil).Select(k => k.Geo)).Distinct(StringComparer.Ordinal)
            .Order(StringComparer.Ordinal).ToList();
        var councils = directory.Entities.Where(e => e.Role == PublicEntityRole.CountyCouncil && e.County is not null).Select(e => e.County!.Id)
            .Concat(_placed.Keys.Where(k => k.Part == CountyCouncil).Select(k => k.Geo)).Distinct(StringComparer.Ordinal)
            .Order(StringComparer.Ordinal).ToList();
        var observations = new List<Observation>();
        foreach (var year in years)
        {
            var period = year.ToString(CultureInfo.InvariantCulture);
            var counties = new SortedDictionary<string, double[]>(StringComparer.Ordinal);
            foreach (var uat in uats)
            {
                var hall = _placed.GetValueOrDefault((uat, TownHall, year));
                var inst = _placed.GetValueOrDefault((uat, Institutions, year));
                double[] values = [hall.Value + inst.Value, hall.Count + inst.Count, hall.Value, hall.Count, inst.Value, inst.Count];
                AddAll(observations, uat, period, values);
                var county = geography.Matcher.ById(uat)?.ParentId;
                if (county is not null)
                {
                    var sum = counties.TryGetValue(county, out var s) ? s : counties[county] = new double[6];
                    for (var i = 0; i < 6; i++)
                    {
                        sum[i] += values[i];
                    }
                }
            }

            var country = new double[6];
            foreach (var (county, values) in counties)
            {
                AddAll(observations, county, period, values);
                for (var i = 0; i < 6; i++)
                {
                    country[i] += values[i];
                }
            }

            AddAll(observations, geography.CountryCode, period, country);
            double councilValue = 0, councilCount = 0;
            foreach (var county in councils)
            {
                var c = _placed.GetValueOrDefault((county, CountyCouncil, year));
                observations.Add(new Observation(SeapContractsBuilder.CountyCouncilValue.Id, county, period, c.Value));
                observations.Add(new Observation(SeapContractsBuilder.CountyCouncilCount.Id, county, period, c.Count));
                councilValue += c.Value;
                councilCount += c.Count;
            }

            observations.Add(new Observation(SeapContractsBuilder.CountyCouncilValue.Id, geography.CountryCode, period, councilValue));
            observations.Add(new Observation(SeapContractsBuilder.CountyCouncilCount.Id, geography.CountryCode, period, councilCount));
        }

        return observations;
    }

    /// <summary>
    /// Writes the reconciliation: per year, the contracts counted and where their lei went (placed + reported = all), the
    /// share of lei placed on a place, the rows left out, the duplicates, the largest authorities missing from the MF list
    /// and single contracts above <see cref="LargeContract"/> lei.
    /// </summary>
    public void Report(IssueLog issues, IReadOnlyList<int> years, string context)
    {
        ArgumentNullException.ThrowIfNull(issues);
        ArgumentNullException.ThrowIfNull(years);
        PlaceAll();
        static string Lei(double v) => v.ToString("N0", CultureInfo.InvariantCulture);
        issues.Info("seap.rows",
            string.Create(CultureInfo.InvariantCulture, $"{Rows:N0} contract rows read; {DuplicatesInFile:N0} repeat a contract of the same file (one row per winner of a consortium, or a notice listed twice) and {DuplicatesAcrossFiles:N0} contracts are given again by a later quarter's file (a notice republished; {Revised:N0} of them with another value, the later one kept): each contract is counted once."),
            context);
        foreach (var (reason, (value, count)) in _leftOut.OrderByDescending(p => p.Value.Value))
        {
            issues.Info("seap.left_out", string.Create(CultureInfo.InvariantCulture, $"Left out: {count:N0} rows that are a {reason}, {Lei(value)} lei."), context);
        }

        foreach (var (year, (value, count)) in _byYear)
        {
            var parts = Buckets.Select(b => (b, _byBucket.GetValueOrDefault((year, b)))).Where(p => p.Item2.Count > 0)
                .Select(p => string.Create(CultureInfo.InvariantCulture, $"{p.b} {p.Item2.Count:N0} ({Lei(p.Item2.Value)} lei)"));
            var placed = new[] { TownHall, Institutions, CountyCouncil }.Sum(b => _byBucket.GetValueOrDefault((year, b)).Value);
            var placedCount = new[] { TownHall, Institutions, CountyCouncil }.Sum(b => _byBucket.GetValueOrDefault((year, b)).Count);
            var published = years.Contains(year) ? "published" : "not published (the year's files are not all out, or it is before 2022: earlier contracts are only those whose notice came out from 2022)";
            issues.Info("seap.year", string.Create(CultureInfo.InvariantCulture,
                $"{year}: {count:N0} contracts, {Lei(value)} lei; placed on a place {placedCount:N0} contracts ({(count == 0 ? 0 : 100.0 * placedCount / count):0.0} %), {Lei(placed)} lei ({(value == 0 ? 0 : 100 * placed / value):0.0} % of the lei); by role: {string.Join("; ", parts)}. {published}."),
                year.ToString(CultureInfo.InvariantCulture));
        }

        var top = _notInList.OrderByDescending(p => p.Value.Value).Take(10)
            .Select(p => string.Create(CultureInfo.InvariantCulture, $"{p.Value.Name} (CUI {p.Key}, {p.Value.Count:N0} contracts, {Lei(p.Value.Value)} lei)"));
        issues.Info("seap.not_in_list", string.Create(CultureInfo.InvariantCulture,
            $"{_notInList.Count:N0} contracting authorities are not in the MF list of public entities (state companies, autonomous administrations, utilities); their contracts are on no place. The largest: {string.Join("; ", top)}."), context);
        if (_large.Count > 0)
        {
            issues.Warning(IssueCodes.ValueOutOfRange, $"{_large.Count} single contracts above {Lei(LargeContract)} lei, kept as the file gives them (check the source): {string.Join("; ", _large.Take(20))}.", context);
        }
    }

    private static void AddAll(List<Observation> observations, string geo, string period, double[] values)
    {
        var ids = SeapContractsBuilder.UatIndicatorIds;
        for (var i = 0; i < ids.Count; i++)
        {
            observations.Add(new Observation(ids[i], geo, period, values[i]));
        }
    }
}
