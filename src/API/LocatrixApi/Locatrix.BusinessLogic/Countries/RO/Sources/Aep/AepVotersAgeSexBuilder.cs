using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;

/// <summary>
/// Voters by age group and sex per UAT for one election type (ADR-0048, plan question 15; sensitivity civic, no
/// direction, never ranked): the ten counts AEP's presence files give per polling station (men and women in five age
/// groups, <see cref="AepElections.AgeSexBands"/>), their total and each group's share of it. Only those aggregate columns
/// are read: never the files' columns per single year of age, and the files hold no person's row. These are voters, not
/// turnout: the files count no registered voters by age or sex. Placement and reporting as <see cref="AepTurnoutBuilder"/>.
/// </summary>
public sealed class AepVotersAgeSexBuilder(string type) : IDatasetBuilder, IRomaniaSpecific
{
    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    private readonly IReadOnlyList<AepElectionFile> _files = AepElections.AgeSex[type];

    public string DatasetId => $"ro-voters-age-sex-{type}";

    public IReadOnlyCollection<string> IndicatorIds => [.. Indicators(type, _files).Select(i => i.Id)];

    /// <summary>
    /// Per round ("r1_", "r2_"; none for elections without rounds): the total, the ten groups (parts of the total, drawn as
    /// one full bar) and the ten shares.
    /// </summary>
    public static IReadOnlyList<IndicatorDefinition> Indicators(string type, IReadOnlyList<AepElectionFile> files)
    {
        ArgumentNullException.ThrowIfNull(files);
        var name = AepElections.TypeName(type);
        var list = new List<IndicatorDefinition>();
        foreach (var round in files.Select(f => f.Round).Distinct(StringComparer.Ordinal))
        {
            var prefix = round.Length > 0 ? round + "_" : "";
            var what = round switch
            {
                "r1" => $"{name}, first round",
                "r2" => $"{name}, second round",
                _ => name,
            };
            var total = prefix + "voters";
            list.Add(new IndicatorDefinition(total, $"Voters by age group and sex, {what}",
                $"Voters counted by age group and sex at the polling stations in the place ({what}): the sum of AEP's ten groups (men and women aged 18–24, 25–34, 35–44, 45–64, 65 and over); county and national values are sums of the UATs.",
                "voters", Aggregation.Sum, 0, CountyAndCountry) with
            { Sensitivity = IndicatorSensitivity.Civic });
            foreach (var band in AepElections.AgeSexBands)
            {
                var group = Group(band.Sex, band.Ages);
                list.Add(new IndicatorDefinition(prefix + band.Id, $"Voters, {group}, {what}",
                    $"Voters who were {group} at the polling stations in the place ({what}), as AEP's presence files count them; county and national values are sums of the UATs.",
                    "voters", Aggregation.Sum, 0, CountyAndCountry) with
                { Sensitivity = IndicatorSensitivity.Civic, PartOf = total });
            }

            foreach (var band in AepElections.AgeSexBands)
            {
                var group = Group(band.Sex, band.Ages);
                list.Add(new IndicatorDefinition(prefix + band.Id + "_share", $"Share of the voters, {group}, {what}",
                    $"The voters who were {group} as a share of the place's voters counted by age group and sex ({what}). Not a turnout: AEP gives no registered voters by age group or sex.",
                    "%", Aggregation.None, 2, [], "Voters of the group ÷ voters of every group × 100, from the sums of the place's polling stations (computed by Locatrix).")
                    with
                { Sensitivity = IndicatorSensitivity.Civic });
            }
        }

        return list;
    }

    /// <summary>"men aged 18–24", "women aged 65 and over".</summary>
    public static string Group(string sex, string ages) => $"{sex} aged {ages}";

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var localities = await UatLocalities.LoadAsync(context.Raw, context.Geography, ct);
        var observations = new List<Observation>();
        var urls = new List<string>();
        var retrieved = DateTimeOffset.MinValue;
        var notes = new List<string>
        {
            "Voters by age group and sex as AEP's presence files count them at each polling station (the electronic check-in of voters, SIMPV), in the five age groups and two sexes the files give. The files' counts per single year of age are not read or published.",
            "These are voters, not turnout: AEP gives no count of registered voters by age group or sex per polling station, so no turnout per age group is computed.",
            "Each place's values are sums of its polling stations, matched to the UAT by SIRUTA code (a village's code to its UAT; Bucharest's sectors to Bucharest); the total is the sum of the ten groups and each group's share is its count ÷ the total × 100 (computed by Locatrix); county and national values are sums of the UATs.",
            "Stations abroad and postal votes belong to no UAT: they are not in any value here, and the build report gives their counts.",
            "Civic data: shown in full, in neutral colours, never ranked or called better or worse (ADR-0048).",
        };
        foreach (var file in _files)
        {
            var label = $"{file.Name} ({file.Year}), age groups and sex";
            var layout = file.Layout with { Parts = [.. AepElections.AgeSexBands.Select(b => b.Column)] };
            var raw = await context.Raw.GetAsync(file.SourceId, file.File, ct);
            urls.Add(file.File);
            retrieved = raw.RetrievedAt > retrieved ? raw.RetrievedAt : retrieved;
            var stations = AepTurnout.ReadStations(AepTurnout.Rows(raw.OpenRead, xls: false), layout, context.Issues, label);
            context.RowsRead += stations.Count;
            CheckGroupsAddUp(stations, context.Issues, label);
            var result = AepTurnout.AddUp(stations, context, label, localities);
            var prefix = file.Round.Length > 0 ? file.Round + "_" : "";
            observations.AddRange(Observations(result, prefix, file.Year, context));
            notes.Add($"{file.Year}: {file.Name}, election day {file.Date}.");
            await AepTurnoutBuilder.CompareWithAepAsync(context, file, result, ct);
        }

        notes.Add($"{string.Join(", ", _files.Select(f => f.Year).Distinct(StringComparer.Ordinal))}: the files come from AEP's site prezenta.roaep.ro, which states no licence (recorded as \"licence not stated\").");
        var name = AepElections.TypeName(type);
        var draft = new DatasetDraft(
            DatasetId,
            $"Voters by age group and sex per municipality: {name} (AEP)",
            $"Voters per age group and sex, and each group's share of the voters, per municipality, town and commune for every {name} with a presence file from AEP ({string.Join(", ", _files.Select(f => f.Year).Distinct(StringComparer.Ordinal))}).",
            Categories.Civic, ["elections", "voters", "age", "sex", type, "uat"],
            [.. _files.Select(f => f.SourceId).Distinct(StringComparer.Ordinal)], TemporalResolution.Annual, "After each election",
            Indicators(type, _files), urls, retrieved, null, notes);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// Reports the stations whose ten groups do not add up to the voters the file gives them (column LT), with counts and
    /// sums; the values are the groups as published. Public for tests.
    /// </summary>
    public static void CheckGroupsAddUp(IReadOnlyList<AepStation> stations, IssueLog issues, string label)
    {
        ArgumentNullException.ThrowIfNull(stations);
        ArgumentNullException.ThrowIfNull(issues);
        var differ = stations.Where(s => s.Parts is { } p && Math.Abs(p.Sum() - s.Voters) > 0.5).ToList();
        var groups = stations.Sum(s => s.Parts?.Sum() ?? 0);
        var voters = stations.Sum(s => s.Voters);
        var message = string.Create(CultureInfo.InvariantCulture,
            $"{label}: the ten age and sex groups add up to {groups:N0} voters, the file's voters (LT) to {voters:N0}; {differ.Count:N0} of {stations.Count:N0} stations differ");
        if (differ.Count == 0)
        {
            issues.Info("source.age_sex_total", message + ".", label);
        }
        else
        {
            issues.Warning("source.age_sex_total", message + string.Create(CultureInfo.InvariantCulture,
                $" (groups {differ.Sum(s => s.Parts!.Sum()):N0}, LT {differ.Sum(s => s.Voters):N0}); the groups are published as the file gives them."), label);
        }
    }

    /// <summary>
    /// The total, the ten groups and their shares per UAT, county (sums of its UATs) and country (sum of every county, only
    /// when every county has stations). Public for tests.
    /// </summary>
    public static List<Observation> Observations(AepTurnoutResult result, string prefix, string period, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(result);
        ArgumentNullException.ThrowIfNull(context);
        var bands = AepElections.AgeSexBands;
        var observations = new List<Observation>();
        var byCounty = new Dictionary<string, double[]>(StringComparer.Ordinal);
        void Add(string geo, double[] parts)
        {
            var total = parts.Sum();
            observations.Add(new Observation(prefix + "voters", geo, period, total));
            for (var i = 0; i < bands.Count; i++)
            {
                observations.Add(new Observation(prefix + bands[i].Id, geo, period, parts[i]));
            }

            if (total <= 0)
            {
                return;
            }

            for (var i = 0; i < bands.Count; i++)
            {
                observations.Add(new Observation(prefix + bands[i].Id + "_share", geo, period, Math.Round(parts[i] / total * 100, 2)));
            }
        }

        foreach (var (uat, parts) in result.PartsByUat.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            Add(uat, parts);
            var county = context.Geography.Matcher.ById(uat)!.ParentId!;
            var sums = byCounty.TryGetValue(county, out var s) ? s : byCounty[county] = new double[parts.Length];
            for (var i = 0; i < parts.Length; i++)
            {
                sums[i] += parts[i];
            }
        }

        foreach (var (county, parts) in byCounty.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            Add(county, parts);
        }

        var withUats = context.Geography.AtLevel(GeoLevels.Lau).Select(u => u.ParentId).ToHashSet(StringComparer.Ordinal);
        var missing = context.Geography.AtLevel(GeoLevels.Nuts3).Count(c => withUats.Contains(c.Id) && !byCounty.ContainsKey(c.Id));
        if (missing == 0 && byCounty.Count > 0)
        {
            Add(context.Geography.CountryCode, [.. Enumerable.Range(0, bands.Count).Select(i => byCounty.Values.Sum(p => p[i]))]);
        }
        else
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"{period}: the file has no polling station in {missing} counties; the national value is not given.", period);
        }

        return observations;
    }
}
