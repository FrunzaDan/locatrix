using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anpis;

/// <summary>The months read from the <c>vmg</c> package: monthly observations per county and country, and what was left out.</summary>
/// <param name="Observations">Monthly values per column (indicator ids are the columns' monthly ids, <see cref="VmgSeries.MonthlyId"/>).</param>
/// <param name="Months">The months whose file was read.</param>
/// <param name="Columns">Each column → the months whose file has it.</param>
/// <param name="Urls">The files read.</param>
public sealed record VmgMonths(
    IReadOnlyList<Observation> Observations, IReadOnlySet<string> Months, IReadOnlyDictionary<VmgColumn, SortedSet<string>> Columns,
    IReadOnlyList<string> Urls, DateTimeOffset RetrievedAt, string? SourceUpdatedAt);

/// <summary>
/// Reads every monthly file of ANPIS's VMG package and turns the county rows into observations: counties matched by name
/// (unmatched rows reported with their months and sums), a month that repeats an earlier month's data left out, the
/// national value the sum of all counties (checked against ANPIS's TOTAL row where there is one; the average amount
/// only from that row).
/// </summary>
public static partial class VmgSeries
{
    /// <summary>The data.gov.ro package (ANPIS, "Raport privind ajutorul social - Venitul Minim Garantat").</summary>
    public const string Package = "vmg";

    public const string SourceId = "anpis-vmg";

    /// <summary>Columns that add up over counties.</summary>
    public static readonly IReadOnlyList<VmgColumn> Additive = [VmgColumn.Paid, VmgColumn.Suspended, VmgColumn.AmountPaid, VmgColumn.OtherPayments];

    /// <summary>The monthly indicator id of a published column (the population column is not published).</summary>
    public static string MonthlyId(VmgColumn column) => column switch
    {
        VmgColumn.Paid => "vmg_beneficiaries_paid",
        VmgColumn.Suspended => "vmg_beneficiaries_suspended",
        VmgColumn.AmountPaid => "vmg_amount_paid",
        VmgColumn.AverageAmount => "vmg_average_amount",
        VmgColumn.OtherPayments => "vmg_other_payments",
        _ => throw new ArgumentOutOfRangeException(nameof(column), column, "Not published."),
    };

    /// <summary>The month a resource's name gives ("Statistica beneficiari ajutor social 04/2019" → 2019-04), or null.</summary>
    public static string? PeriodOf(string? resourceName)
    {
        var match = PeriodRegex().Match(resourceName ?? "");
        return match.Success && int.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture) is var month and >= 1 and <= 12
            ? Periods.Monthly(int.Parse(match.Groups[2].Value, CultureInfo.InvariantCulture), month)
            : null;
    }

    /// <summary>Downloads (through the raw cache) and reads every month. Problems go to <paramref name="issues"/>.</summary>
    public static async Task<VmgMonths> LoadAsync(BuildContext context, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(Package, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanOglRou10);

        var files = new List<(string Period, string Content)>();
        var urls = new List<string>();
        var retrievedAt = DateTimeOffset.MinValue;
        foreach (var resource in package.Resources)
        {
            if (PeriodOf(resource.Name) is not { } period)
            {
                issues.Warning(IssueCodes.SourceMissingPeriod, $"No month in the resource name '{resource.Name}'; not read.", resource.Url);
                continue;
            }

            var file = await context.Raw.GetAsync(SourceId, resource.Url, ct);
            retrievedAt = file.RetrievedAt > retrievedAt ? file.RetrievedAt : retrievedAt;
            urls.Add(resource.Url);
            files.Add((period, VmgReport.Decode(file.ReadAllBytes())));
        }

        var problems = new List<VmgProblem>();
        var (observations, months, columns, rowsRead) = Assemble(files, context.Geography, problems);
        context.RowsRead += rowsRead;
        foreach (var problem in problems)
        {
            if (problem.Warning)
            {
                issues.Warning(problem.Code, problem.Message, SourceId);
            }
            else
            {
                issues.Info(problem.Code, problem.Message, SourceId);
            }
        }

        return new VmgMonths(observations, months, columns, urls.Take(20).ToList(), retrievedAt, package.MetadataModified);
    }

    /// <summary>The monthly observations of the files given (period, decoded text). Public for tests.</summary>
    public static (List<Observation> Observations, SortedSet<string> Months, Dictionary<VmgColumn, SortedSet<string>> Columns, int RowsRead) Assemble(
        IReadOnlyList<(string Period, string Content)> files, GeographyReference geography, List<VmgProblem> problems)
    {
        ArgumentNullException.ThrowIfNull(files);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(problems);
        var observations = new List<Observation>();
        var months = new SortedSet<string>(StringComparer.Ordinal);
        var columns = new Dictionary<VmgColumn, SortedSet<string>>();
        var seen = new Dictionary<string, string>(StringComparer.Ordinal); // data lines → first month
        var unmatched = new Dictionary<string, (SortedSet<string> Months, double Paid, double Amount)>(StringComparer.Ordinal);
        var fuzzy = new SortedSet<string>(StringComparer.Ordinal);
        var counties = geography.AtLevel(GeoLevels.Nuts3).Count();
        var rowsRead = 0;

        foreach (var (period, content) in files.OrderBy(f => f.Period, StringComparer.Ordinal))
        {
            if (!months.Add(period))
            {
                problems.Add(new(IssueCodes.DuplicateObservation, $"{period}: a second file for the month; not read."));
                continue;
            }

            var lines = VmgReport.DataLines(content);
            if (lines.Length > 0 && seen.TryGetValue(lines, out var first))
            {
                problems.Add(new(IssueCodes.DuplicateObservation,
                    $"{period}: the file repeats the data of {first} line for line (the same file published twice); the month is left out."));
                months.Remove(period);
                continue;
            }

            seen.TryAdd(lines, period);
            if (VmgReport.Read(content, period, problems) is not { } month)
            {
                months.Remove(period);
                continue;
            }

            foreach (var column in month.Columns.Where(c => c != VmgColumn.Population))
            {
                if (!columns.TryGetValue(column, out var set))
                {
                    columns[column] = set = new SortedSet<string>(StringComparer.Ordinal);
                }

                set.Add(period);
            }

            var byCounty = new Dictionary<string, VmgRow>(StringComparer.Ordinal);
            foreach (var row in month.Rows)
            {
                rowsRead++;
                var match = geography.Matcher.MatchName(GeoLevels.Nuts3, row.Name);
                if (!match.IsMatch)
                {
                    var (set, paid, amount) = unmatched.GetValueOrDefault(row.Name, (new SortedSet<string>(StringComparer.Ordinal), 0, 0));
                    set.Add(period);
                    unmatched[row.Name] = (set, paid + row.Values.GetValueOrDefault(VmgColumn.Paid), amount + row.Values.GetValueOrDefault(VmgColumn.AmountPaid));
                    continue;
                }

                if (match.Kind is MatchKind.Alias or MatchKind.Wildcard)
                {
                    fuzzy.Add($"'{row.Name}' → {match.Entity!.Name} ({match.Kind})");
                }

                if (!byCounty.TryAdd(match.Entity!.Id, row))
                {
                    problems.Add(new(IssueCodes.DuplicateObservation, $"{period}: two rows for {match.Entity.Id} ('{row.Name}'); the second is left out."));
                }
            }

            foreach (var (geoId, row) in byCounty)
            {
                observations.AddRange(row.Values.Where(v => v.Key != VmgColumn.Population).Select(v => new Observation(MonthlyId(v.Key), geoId, period, v.Value)));
            }

            observations.AddRange(National(month, byCounty, counties, geography.CountryCode, problems));
        }

        foreach (var (name, (set, paid, amount)) in unmatched)
        {
            problems.Add(new(IssueCodes.GeoUnmatched,
                $"'{name}' matches no county: {set.Count} months ({string.Join(", ", set)}) left out, {paid.ToString("N0", CultureInfo.InvariantCulture)} beneficiaries paid and {amount.ToString("N0", CultureInfo.InvariantCulture)} lei in all."));
        }

        if (fuzzy.Count > 0)
        {
            problems.Add(new(IssueCodes.GeoFuzzyMatch, $"County names matched by alias or wildcard: {string.Join("; ", fuzzy)}.", Warning: false));
        }

        return (observations, months, columns, rowsRead);
    }

    /// <summary>
    /// The month's national values: the sum of every county for the additive columns (none when a county is missing),
    /// compared with ANPIS's TOTAL row where the file has one; the average amount only from that row.
    /// </summary>
    private static IEnumerable<Observation> National(VmgMonth month, Dictionary<string, VmgRow> byCounty, int counties, string countryId, List<VmgProblem> problems)
    {
        foreach (var column in Additive.Where(month.Columns.Contains))
        {
            var values = byCounty.Values.Where(r => r.Values.ContainsKey(column)).Select(r => r.Values[column]).ToList();
            if (values.Count != counties)
            {
                problems.Add(new(IssueCodes.SourceMissingPeriod,
                    $"{month.Period}: {values.Count} of {counties} counties have {column}; no national value.", Warning: false));
                continue;
            }

            var sum = values.Sum();
            if (month.Total?.Values.TryGetValue(column, out var total) == true && Math.Abs(total - sum) > 0.5)
            {
                problems.Add(new(IssueCodes.ValueOutOfRange,
                    $"{month.Period}: ANPIS's TOTAL for {column} ({total.ToString("N0", CultureInfo.InvariantCulture)}) is not the sum of the counties ({sum.ToString("N0", CultureInfo.InvariantCulture)}); the sum is published."));
            }

            yield return new Observation(MonthlyId(column), countryId, month.Period, sum);
        }

        if (month.Total?.Values.TryGetValue(VmgColumn.AverageAmount, out var average) == true)
        {
            yield return new Observation(MonthlyId(VmgColumn.AverageAmount), countryId, month.Period, average);
        }
    }

    [GeneratedRegex(@"\b(\d{2})/(\d{4})\b")]
    private static partial Regex PeriodRegex();
}
