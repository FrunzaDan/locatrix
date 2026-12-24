using System.Text;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Text;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anofm;

/// <summary>
/// Registered unemployment by county from ANOFM's monthly data.gov.ro packages. Source quirks handled here
/// (all verified): irregular package names, county names instead of codes, damaged diacritics ("CARA?-SEVERIN"),
/// Romanian number format, a "Total" row, missing months.
/// </summary>
public sealed partial class AnofmUnemploymentBuilder : IDatasetBuilder, IRomaniaSpecific
{
    private const string Organization = "agentia-nationala-pentru-ocuparea-fortei-de-munca";

    private static readonly Dictionary<string, int> Months = new(StringComparer.Ordinal)
    {
        ["IANUARIE"] = 1,
        ["FEBRUARIE"] = 2,
        ["MARTIE"] = 3,
        ["APRILIE"] = 4,
        ["MAI"] = 5,
        ["IUNIE"] = 6,
        ["IULIE"] = 7,
        ["AUGUST"] = 8,
        ["SEPTEMBRIE"] = 9,
        ["OCTOMBRIE"] = 10,
        ["NOIEMBRIE"] = 11,
        ["DECEMBRIE"] = 12,
        // Typos observed in package names on data.gov.ro.
        ["SEPEMBRIE"] = 9,
        ["DCEMBRIE"] = 12,
    };

    private static readonly IndicatorDefinition Total = new("unemployed_total", "Registered unemployed", "Registered unemployed persons at the end of the month.", "persons", Aggregation.Sum, 0, [], Direction: IndicatorDirection.LowerIsBetter);
    private static readonly IndicatorDefinition Female = new("unemployed_female", "Registered unemployed — women", "Registered unemployed women.", "persons", Aggregation.Sum, 0, [], Direction: IndicatorDirection.LowerIsBetter);
    private static readonly IndicatorDefinition Male = new("unemployed_male", "Registered unemployed — men", "Registered unemployed men.", "persons", Aggregation.Sum, 0, [], Direction: IndicatorDirection.LowerIsBetter);
    private static readonly IndicatorDefinition WithBenefit = new("unemployed_with_benefit", "Unemployed receiving benefits", "Registered unemployed receiving unemployment benefit (indemnizați).", "persons", Aggregation.Sum, 0, [], Direction: IndicatorDirection.LowerIsBetter);
    private static readonly IndicatorDefinition WithoutBenefit = new("unemployed_without_benefit", "Unemployed without benefits", "Registered unemployed not receiving benefit (neindemnizați).", "persons", Aggregation.Sum, 0, [], Direction: IndicatorDirection.LowerIsBetter);
    private static readonly IndicatorDefinition Rate = new("unemployment_rate", "Registered unemployment rate", "Registered unemployment rate as published by ANOFM (registered unemployed relative to the active civilian population).", "percent", Aggregation.None, 2, [], Direction: IndicatorDirection.LowerIsBetter);
    private static readonly IndicatorDefinition RateFemale = new("unemployment_rate_female", "Registered unemployment rate — women", "Registered unemployed women as a share of the women in the active civilian population, as published by ANOFM.", "percent", Aggregation.None, 2, [], Direction: IndicatorDirection.LowerIsBetter);
    private static readonly IndicatorDefinition RateMale = new("unemployment_rate_male", "Registered unemployment rate — men", "Registered unemployed men as a share of the men in the active civilian population, as published by ANOFM.", "percent", Aggregation.None, 2, [], Direction: IndicatorDirection.LowerIsBetter);

    public string DatasetId => "ro-registered-unemployment";

    /// <summary>The indicators of every build's draft.</summary>
    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Total, Female, Male, WithBenefit, WithoutBenefit, Rate, RateFemale, RateMale];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var packages = await ckan.PackageSearchAsync("somajul inregistrat", $"organization:{Organization}", 500, ct);

        var months = new Dictionary<string, IReadOnlyList<Observation>>(StringComparer.Ordinal);
        var urls = new List<string>();
        var retrievedAt = DateTimeOffset.MinValue;
        var periods = new SortedSet<string>(StringComparer.Ordinal);
        var oglPeriods = new SortedSet<string>(StringComparer.Ordinal);

        foreach (var package in packages.OrderBy(p => p.Name, StringComparer.Ordinal))
        {
            var period = ParsePeriod(package.Title) ?? ParsePeriod(package.Name);
            if (period is null)
            {
                context.Issues.Info(IssueCodes.SourceMissingPeriod, $"Package '{package.Name}' has no month/year in its title; skipped.");
                continue;
            }

            if (!periods.Add(period))
            {
                context.Issues.Warning(IssueCodes.DuplicateObservation, $"More than one package for {period}; '{package.Name}' skipped.");
                continue;
            }

            // The licence differs by package (verified 2026-12-02): CC BY 4.0, or OGL-ROU-1.0 for the older ones.
            var licensed = SourceForLicence(package.LicenseId);
            var oglPackage = licensed == SourceRegistry.AnofmOgl;
            if (licensed is null)
            {
                context.Issues.Warning("source.licence_unsupported",
                    $"Package '{package.Name}' is under licence '{package.LicenseId ?? "none"}', not CC BY 4.0 or OGL-ROU-1.0; skipped until its terms are checked.", period);
                periods.Remove(period);
                continue;
            }

            var resource = package.Resources.FirstOrDefault(r =>
                r.Url.EndsWith("rata.csv", StringComparison.OrdinalIgnoreCase) ||
                NameNormalizer.Key(r.Name).Contains("RATA", StringComparison.Ordinal));
            if (resource is null)
            {
                context.Issues.Warning(IssueCodes.SourceMissingResource, $"No unemployment-rate CSV in '{package.Name}'.", period);
                periods.Remove(period);
                continue;
            }

            var file = await context.Raw.GetAsync(SourceRegistry.Anofm.Id, resource.Url, ct);
            urls.Add(resource.Url);
            if (file.RetrievedAt > retrievedAt)
            {
                retrievedAt = file.RetrievedAt;
            }

            var monthly = new List<Observation>();
            ParseMonth(Decode(file.ReadAllBytes()), period, context, monthly);
            if (monthly.Count == 0)
            {
                periods.Remove(period);
                continue;
            }

            months[period] = monthly;
            if (oglPackage)
            {
                oglPeriods.Add(period);
            }
        }

        // A copied month stays in `periods`: data.gov.ro has a package for it, so it is not listed as missing.
        var copies = new List<(string Period, string Original)>();
        var observations = LeaveOutCopies(months, context.Issues, copies);
        oglPeriods.ExceptWith(copies.Select(c => c.Period));
        ReportMissingMonths(periods, context.Issues);
        var copyNotes = copies.Count == 0
            ? []
            : new[]
            {
                $"Months left out because their file repeats an earlier month's values: {string.Join(", ", copies.Select(c => $"{c.Period} (= {c.Original})"))}.",
            };

        var licenceNotes = oglPeriods.Count == 0
            ? []
            : new[]
            {
                $"Licences differ by package on data.gov.ro: {MonthRanges(oglPeriods)} are under OGL-ROU-1.0 (https://data.gov.ro/pages/licence), the other months under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Commercial use is allowed under both.",
            };

        var draft = new DatasetDraft(
            DatasetId,
            "Registered unemployment by county",
            "Monthly registered unemployment from the National Employment Agency (ANOFM): number of registered unemployed (by sex, benefit status) and registered unemployment rate, by county.",
            Categories.Labour, ["unemployment", "labour market", "monthly", "county"],
            oglPeriods.Count == 0 ? [SourceRegistry.Anofm.Id] : [SourceRegistry.Anofm.Id, SourceRegistry.AnofmOgl.Id], TemporalResolution.Monthly, "Monthly, published about 1–2 months later",
            DraftIndicators,
            urls, retrievedAt, null,
            [
                "The source gives the names of the counties, not their codes. They are matched to the SIRUTA counties by the name in one common spelling, by an alternative name or, where some letters are damaged, by the remaining letters.",
                "The registered unemployment rate (ANOFM) differs from the ILO unemployment rate (Eurostat/INS labour force survey).",
                .. licenceNotes,
                .. copyNotes,
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    public static string? ParsePeriod(string text)
    {
        var key = NameNormalizer.Key(text).Replace("?", "", StringComparison.Ordinal);
        foreach (Match match in PeriodRegex().Matches(key))
        {
            if (Months.TryGetValue(match.Groups["month"].Value, out var month))
            {
                return Periods.Monthly(int.Parse(match.Groups["year"].Value, System.Globalization.CultureInfo.InvariantCulture), month);
            }
        }

        return null;
    }

    /// <summary>Parses one monthly "rata.csv" file into observations. Public for unit tests.</summary>
    public static void ParseMonth(string content, string period, BuildContext context, List<Observation> output)
    {
        // ANOFM publishes two layouts (verified): ';' with Romanian numbers ("5.942", "3,90") and ',' with
        // English numbers ("\"5,320\"", "3.37"). Integer parsing ignores both separators; decimals are only read
        // as decimal-comma when a comma is present, so both layouts parse correctly once the delimiter is right.
        var rows = CsvReader.Parse(content, DetectDelimiter(content)).ToList();
        var headerIndex = rows.FindIndex(r => r.Length > 0 && NameNormalizer.Key(r[0]).StartsWith("JUDET", StringComparison.Ordinal));
        if (headerIndex < 0)
        {
            context.Issues.Warning(IssueCodes.SourceSchemaChanged, "Header row with 'JUDET' not found.", period);
            return;
        }

        var header = rows[headerIndex].Select(NameNormalizer.Key).ToArray();
        var columns = new (IndicatorDefinition Indicator, int Index)[]
        {
            (Total, Find(header, h => h.Contains("TOTAL SOMERI", StringComparison.Ordinal) && !h.Contains("FEMEI", StringComparison.Ordinal) && !h.Contains("BARBATI", StringComparison.Ordinal))),
            (Female, Find(header, h => h.Contains("SOMERI FEMEI", StringComparison.Ordinal))),
            (Male, Find(header, h => h.Contains("SOMERI BARBATI", StringComparison.Ordinal))),
            (WithBenefit, Find(header, h => h.Contains("INDEMNIZATI", StringComparison.Ordinal) && !h.Contains("NEINDEMNIZATI", StringComparison.Ordinal))),
            (WithoutBenefit, Find(header, h => h.Contains("NEINDEMNIZATI", StringComparison.Ordinal))),
            (Rate, Find(header, h => h.Contains("RATA SOMAJULUI", StringComparison.Ordinal) && !h.Contains("FEMININA", StringComparison.Ordinal) && !h.Contains("MASCULINA", StringComparison.Ordinal))),
            (RateFemale, Find(header, h => h.Contains("RATA SOMAJULUI FEMININA", StringComparison.Ordinal))),
            (RateMale, Find(header, h => h.Contains("RATA SOMAJULUI MASCULINA", StringComparison.Ordinal))),
        };

        if (columns[0].Index < 0 || columns[5].Index < 0)
        {
            context.Issues.Warning(IssueCodes.SourceSchemaChanged, $"Required columns not found. Header: {string.Join(" | ", header)}", period);
            return;
        }

        var missingOptional = columns.Where(c => c.Index < 0).Select(c => c.Indicator.Id).ToList();
        if (missingOptional.Count > 0)
        {
            context.Issues.Info(IssueCodes.SourceSchemaChanged, $"Optional columns missing: {string.Join(", ", missingOptional)}", period);
        }

        var countryId = context.Geography.CountryCode;
        var monthly = new List<Observation>();
        double? nationalTotal = null;
        double countySum = 0;
        var seen = new HashSet<string>(StringComparer.Ordinal);

        foreach (var row in rows.Skip(headerIndex + 1))
        {
            if (row.Length == 0 || string.IsNullOrWhiteSpace(row[0]))
            {
                continue;
            }

            context.RowsRead++;
            string geoId;
            if (NameNormalizer.Key(row[0]) == "TOTAL")
            {
                geoId = countryId;
            }
            else
            {
                var match = context.Geography.Matcher.MatchName(GeoLevels.Nuts3, row[0]);
                if (!match.IsMatch)
                {
                    context.ReportUnmatched(match, period);
                    continue;
                }

                if (match.Kind is MatchKind.Wildcard or MatchKind.Alias)
                {
                    context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"'{row[0].Trim()}' matched to {match.Entity!.Name} ({match.Kind}).", period);
                }

                geoId = match.Entity!.Id;
            }

            if (!seen.Add(geoId))
            {
                context.Issues.Warning(IssueCodes.DuplicateObservation, $"Duplicate row for {geoId}.", period);
                continue;
            }

            foreach (var (indicator, index) in columns)
            {
                if (index < 0 || index >= row.Length)
                {
                    continue;
                }

                var isRate = indicator.Unit == "percent";
                double value;
                if (isRate)
                {
                    if (!RomanianNumber.TryParseDecimal(row[index], out value) || value is < 0 or > 100)
                    {
                        context.Issues.Warning(IssueCodes.ValueInvalid, $"Invalid rate '{row[index].Trim()}' for {geoId}/{indicator.Id}.", period);
                        continue;
                    }
                }
                else
                {
                    if (!RomanianNumber.TryParseInteger(row[index], out var count) || count < 0)
                    {
                        context.Issues.Warning(IssueCodes.ValueInvalid, $"Invalid count '{row[index].Trim()}' for {geoId}/{indicator.Id}.", period);
                        continue;
                    }

                    value = count;
                }

                monthly.Add(new Observation(indicator.Id, geoId, period, value));
                if (indicator == Total)
                {
                    if (geoId == countryId)
                    {
                        nationalTotal = value;
                    }
                    else
                    {
                        countySum += value;
                    }
                }
            }
        }

        if (nationalTotal is { } total && total > 0 && Math.Abs(countySum - total) / total > 0.01)
        {
            context.Issues.Warning(IssueCodes.ValueOutOfRange,
                $"Sum of county totals ({countySum:N0}) differs from the national total ({total:N0}) by more than 1%.", period);
        }

        output.AddRange(RejectRepeatedCountyRates(monthly, countryId, period, context.Issues));
    }

    /// <summary>
    /// Some ANOFM files (verified: 2019-02 to 2019-11) repeat the national rate on every county row. Identical rates
    /// across all counties cannot be genuine, so the county values of that rate are dropped (counts are kept) and
    /// the month is reported, rather than publishing the national rate as each county's rate.
    /// </summary>
    public static IEnumerable<Observation> RejectRepeatedCountyRates(
        IReadOnlyList<Observation> monthly, string countryId, string period, IssueLog issues)
    {
        var rejected = new HashSet<string>(StringComparer.Ordinal);
        foreach (var rate in new[] { Rate, RateFemale, RateMale })
        {
            var countyValues = monthly.Where(o => o.IndicatorId == rate.Id && o.GeoId != countryId).Select(o => o.Value).ToList();
            if (countyValues.Count >= 3 && countyValues.Distinct().Count() == 1)
            {
                rejected.Add(rate.Id);
                issues.Warning(IssueCodes.ValueOutOfRange,
                    $"All {countyValues.Count} counties report the same {rate.Id} ({countyValues[0]}); county values dropped, national value kept.", period);
            }
        }

        return monthly.Where(o => !(rejected.Contains(o.IndicatorId) && o.GeoId != countryId));
    }

    /// <summary>
    /// Leaves out a month whose values are exactly an earlier month's (verified: data.gov.ro's May 2020 file holds the
    /// bytes of April 2020's, and November 2025's those of October 2025's): a republished file, not that month's count.
    /// Each copy is reported as a warning naming both months and added to <paramref name="copies"/>. Mirrors
    /// <c>AncpiCadastreBuilder.LeaveOutCopies</c>.
    /// </summary>
    public static List<Observation> LeaveOutCopies(
        IReadOnlyDictionary<string, IReadOnlyList<Observation>> months, IssueLog issues, List<(string Period, string Original)> copies)
    {
        var seen = new Dictionary<string, string>(StringComparer.Ordinal);
        var kept = new List<Observation>();
        foreach (var (period, monthly) in months.OrderBy(m => m.Key, StringComparer.Ordinal))
        {
            var fingerprint = Fingerprint(monthly);
            if (seen.TryGetValue(fingerprint, out var original))
            {
                issues.Warning(IssueCodes.DuplicateObservation,
                    $"The file for {period} holds exactly the values of {original}'s file ({monthly.Count} values); {period} is left out.", period);
                copies.Add((period, original));
                continue;
            }

            seen[fingerprint] = period;
            kept.AddRange(monthly);
        }

        return kept;
    }

    /// <summary>A month's values without its period: indicator, place and value of every row, in a fixed order.</summary>
    private static string Fingerprint(IEnumerable<Observation> monthly) => string.Join('\n', monthly
        .Select(o => $"{o.IndicatorId}|{o.GeoId}|{o.Value.ToString("R", System.Globalization.CultureInfo.InvariantCulture)}")
        .Order(StringComparer.Ordinal));

    /// <summary>Files are UTF-8 in recent months but Windows-1250 in some older ones.</summary>
    public static string Decode(byte[] bytes)
    {
        try
        {
            return new UTF8Encoding(false, throwOnInvalidBytes: true).GetString(bytes).TrimStart('﻿');
        }
        catch (DecoderFallbackException)
        {
            return Encoding.GetEncoding(1250).GetString(bytes);
        }
    }

    /// <summary>
    /// The catalog source whose licence a package's CKAN licence id stands for: CC BY 4.0 → <see cref="SourceRegistry.Anofm"/>,
    /// OGL-ROU-1.0 (<c>uk-ogl</c>) → <see cref="SourceRegistry.AnofmOgl"/>; anything else (e.g. <c>notspecified</c>) → null.
    /// </summary>
    public static SourceInfo? SourceForLicence(string? ckanLicenceId) => ckanLicenceId switch
    {
        SourceRegistry.CkanCcBy40 => SourceRegistry.Anofm,
        SourceRegistry.CkanOglRou10 => SourceRegistry.AnofmOgl,
        _ => null,
    };

    /// <summary>Monthly periods as runs of consecutive months: "2018-08, 2019-01 – 2019-04, 2019-06".</summary>
    public static string MonthRanges(IEnumerable<string> periods)
    {
        var months = periods
            .Select(p => DateOnly.ParseExact(p + "-01", "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture))
            .Distinct().Order().ToList();
        var runs = new List<string>();
        for (var i = 0; i < months.Count;)
        {
            var j = i;
            while (j + 1 < months.Count && months[j + 1] == months[j].AddMonths(1))
            {
                j++;
            }

            var first = Periods.Monthly(months[i].Year, months[i].Month);
            runs.Add(j == i ? first : $"{first} – {Periods.Monthly(months[j].Year, months[j].Month)}");
            i = j + 1;
        }

        return string.Join(", ", runs);
    }

    private static void ReportMissingMonths(SortedSet<string> periods, IssueLog issues)
    {
        if (periods.Count < 2)
        {
            return;
        }

        var first = DateOnly.ParseExact(periods.Min! + "-01", "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
        var last = DateOnly.ParseExact(periods.Max! + "-01", "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
        var missing = new List<string>();
        for (var d = first; d <= last; d = d.AddMonths(1))
        {
            var p = Periods.Monthly(d.Year, d.Month);
            if (!periods.Contains(p))
            {
                missing.Add(p);
            }
        }

        if (missing.Count > 0)
        {
            issues.Info(IssueCodes.SourceMissingPeriod, $"{missing.Count} month(s) not published on data.gov.ro: {string.Join(", ", missing)}");
        }
    }

    public static char DetectDelimiter(string content)
    {
        var headerLine = content.Split('\n').FirstOrDefault(l => l.Contains("JUDET", StringComparison.OrdinalIgnoreCase)) ?? content;
        return headerLine.Count(c => c == ';') >= headerLine.Count(c => c == ',') ? ';' : ',';
    }

    private static int Find(string[] header, Func<string, bool> predicate) => Array.FindIndex(header, h => predicate(h));

    [GeneratedRegex(@"(?<month>[A-Z]+) ?(?<year>20\d{2})")]
    private static partial Regex PeriodRegex();
}
