using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mf;

/// <summary>
/// The statements per CAEN Rev.2 section (A–U, <see cref="CaenSections"/>): filers, average employees and net turnover
/// per UAT, county and the country, 2008–2024, by the main activity each firm wrote in its statement. 2025 is left out:
/// its statements mix CAEN Rev.2 and Rev.3 codes and a code alone does not say its revision (reported). A UAT without a
/// filer of a section has no value for it (counties and the country have every section). No direction; ranked.
/// </summary>
public sealed class MfStatementsCaenBuilder(IComputeCache? cache = null) : IDatasetBuilder, IRomaniaSpecific, IDeclaresChecks
{
    public const string Id = "ro-mf-statements-caen";

    /// <summary>The last year whose codes are CAEN Rev.2 only.</summary>
    public const int LastRev2Year = 2024;

    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    public static readonly IReadOnlyList<IndicatorDefinition> Indicators =
        [.. MfTexts.Sections.Select(s => new IndicatorDefinition(s.Id, s.Name, s.Description, s.Unit, Aggregation.Sum, 0, CountyAndCountry))];

    public string DatasetId => Id;

    public IReadOnlyCollection<string> IndicatorIds => [.. Indicators.Select(i => i.Id)];

    public DatasetChecks Checks
    {
        get
        {
            var counts = MfTexts.Sections.Where(s => s.Part != "turnover").Select(s => s.Id).ToList();
            var all = Indicators.Select(i => i.Id).ToList();
            return new DatasetChecks(
                Id,
                [],
                [new RangeCheck(counts, 0, null, null, IssueSeverity.Error)],
                [new CoverageCheck(GeoLevels.Nuts3, 42, all, null, IssueSeverity.Error), new CoverageCheck(GeoLevels.Country, 1, all, null, IssueSeverity.Error)],
                [],
                Indicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal));
        }
    }

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var input = await MfStatementsSource.LoadAsync(context, cache, Id, ct);
        var observations = new List<Observation>();
        var counties = context.Geography.AtLevel(GeoLevels.Nuts3).Select(c => c.Id).Append(context.Geography.CountryCode).ToList();
        foreach (var year in input.Reduction.Years)
        {
            var period = year.Year.ToString(CultureInfo.InvariantCulture);
            if (year.Year > LastRev2Year)
            {
                context.Issues.Info(IssueCodes.SourceMissingPeriod,
                    $"{year.Year}: left out of the CAEN sections; the statements mix CAEN Rev.2 and Rev.3 codes (Rev.3 in force from 2025) and a four-digit code alone does not say its revision.", period);
                continue;
            }

            context.Issues.Info("mf.no_section", string.Create(CultureInfo.InvariantCulture,
                $"{year.Year}: {year.NoSection:N0} of {year.Filers:N0} filers have a CAEN code in no CAEN Rev.2 section (empty, 0 or an unknown division); they count in no section."), period);
            context.RowsRead += (int)Math.Min(int.MaxValue - context.RowsRead, year.Filers);
            observations.AddRange(Observe(year, counties));
        }

        var draft = new DatasetDraft(
            Id,
            "Firms' financial statements per place by CAEN section (Ministry of Finance)",
            "Firms filing annual financial statements, their average employees and net turnover per municipality (UAT), county and the country, by the CAEN Rev.2 section of their main activity, 2008–2024, by the firm's seat. Counts and sums only.",
            Categories.Economy, ["economy", "firms", "financial statements", "CAEN", "sectors", "uat"],
            [MfModule.StatementsSourceId, MfModule.StatementsOglSourceId, MfModule.AnafSourceId], TemporalResolution.Annual,
            "Yearly (MF publishes a year's statements about six months after it ends, and updates them a year later)",
            Indicators, input.Urls, input.RetrievedAt, input.Updated, MfNotes.Sections);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// One year's observations: each section of every place with a filer of it; every section of
    /// <paramref name="complete"/> (counties and the country; 0 when none). Public for tests.
    /// </summary>
    public static IEnumerable<Observation> Observe(MfYear year, IReadOnlyList<string> complete)
    {
        ArgumentNullException.ThrowIfNull(year);
        ArgumentNullException.ThrowIfNull(complete);
        var period = year.Year.ToString(CultureInfo.InvariantCulture);
        var full = complete.ToHashSet(StringComparer.Ordinal);
        foreach (var place in year.Sections.Keys.Concat(complete).Distinct(StringComparer.Ordinal))
        {
            var values = year.Sections.GetValueOrDefault(place);
            for (var s = 0; s < CaenSections.Letters.Count; s++)
            {
                var filers = values?[s * 3] ?? 0;
                if (filers == 0 && !full.Contains(place))
                {
                    continue;
                }

                var parts = MfTexts.Sections.Skip(s * 3).Take(3).ToList();
                for (var p = 0; p < 3; p++)
                {
                    yield return new Observation(parts[p].Id, place, period, values?[(s * 3) + p] ?? 0);
                }
            }
        }
    }
}
