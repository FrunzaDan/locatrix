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
/// per UAT, county and the country, 2008–2025, by the main activity each firm wrote in its statement. From 2025 the
/// statements mix CAEN Rev.2 and Rev.3 codes: a code counts in the CAEN Rev.2 section INS's correspondence table makes
/// it mean whichever revision it is (<see cref="CaenRev3"/>); codes that could mean two sections, or none, count in no
/// section and are reported per code with their filers, employees and turnover (never spread). The first such year's
/// values carry the series-break flag <see cref="BreakFlag"/>. A UAT without a filer of a section has no value for it
/// (counties and the country have every section). No direction; ranked.
/// </summary>
public sealed class MfStatementsCaenBuilder(IComputeCache? cache = null) : IDatasetBuilder, IRomaniaSpecific, IDeclaresChecks
{
    public const string Id = "ro-mf-statements-caen";

    /// <summary>The source id of INS's CAEN Rev.2 → Rev.3 correspondence table.</summary>
    public const string CaenSourceId = "ins-caen";

    /// <summary>The flag on every value of the first year whose codes mix CAEN Rev.2 and Rev.3 (a break in series).</summary>
    public const string BreakFlag = "caen_rev3";

    /// <summary>The flag's label (Romanian in Core/Localisation/ro/mf-firms.json).</summary>
    public const string BreakLabel = "break in series: the statements mix CAEN Rev.2 and Rev.3 codes, placed in CAEN Rev.2 sections through INS's correspondence table; firms whose code could mean two sections count in none";

    /// <summary>How many left-out codes the report lists by name (the most filers first; the rest are summed).</summary>
    public const int LeftOutListed = 40;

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
            var mixed = year.Year >= CaenRev3.FirstMixedYear;
            if (mixed)
            {
                foreach (var line in MixedReport(year, context.Geography.CountryCode))
                {
                    context.Issues.Info("mf.caen_rev3", line, period);
                }
            }
            else
            {
                context.Issues.Info("mf.no_section", string.Create(CultureInfo.InvariantCulture,
                    $"{year.Year}: {year.NoSection:N0} of {year.Filers:N0} filers have a CAEN code in no CAEN Rev.2 section (empty, 0 or an unknown division); they count in no section."), period);
            }

            context.RowsRead += (int)Math.Min(int.MaxValue - context.RowsRead, year.Filers);
            observations.AddRange(Observe(year, counties, year.Year == CaenRev3.FirstMixedYear ? BreakFlag : null));
        }

        var draft = new DatasetDraft(
            Id,
            "Firms' financial statements per place by CAEN section (Ministry of Finance)",
            "Number of firms filing annual financial statements, the sum of their average numbers of employees and the sum of their net turnover, per municipality (UAT), county and the country, by the CAEN Rev.2 section of their main activity, 2008–2025, by the firm's seat. Counts and sums only.",
            Categories.Economy, ["economy", "firms", "financial statements", "CAEN", "sectors", "uat"],
            [MfModule.StatementsSourceId, MfModule.StatementsOglSourceId, MfModule.AnafSourceId, CaenSourceId], TemporalResolution.Annual,
            "Yearly (MF publishes a year's statements about six months after it ends, and updates them a year later)",
            Indicators, [.. input.Urls, CaenRev3.TableUrl], input.RetrievedAt, input.Updated, MfNotes.Sections,
            FlagLabels: new Dictionary<string, string>(StringComparer.Ordinal) { [BreakFlag] = BreakLabel },
            SeriesBreakFlags: [BreakFlag]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// What a year whose codes mix CAEN Rev.2 and Rev.3 placed: filers, employees and net turnover in a section against
    /// the year's total (the country's values), and every code left out with the sections it can mean, its filers,
    /// employees and turnover (the <see cref="LeftOutListed"/> with most filers by name, the rest summed). Public for tests.
    /// </summary>
    public static IReadOnlyList<string> MixedReport(MfYear year, string country)
    {
        ArgumentNullException.ThrowIfNull(year);
        var total = year.Places.GetValueOrDefault(country);
        var placed = year.Sections.GetValueOrDefault(country);
        double Sum(int part) => placed is null ? 0 : Enumerable.Range(0, CaenSections.Letters.Count).Sum(s => placed[(s * 3) + part]);
        var totalEmployees = total?[MfYear.Slots + (int)MfMeasure.Employees] ?? 0;
        var totalTurnover = total?[MfYear.Slots + (int)MfMeasure.NetTurnover] ?? 0;
        var left = year.SectionLeftOut.Select(p => (Key: p.Key, Values: p.Value)).OrderByDescending(p => p.Values[0]).ThenBy(p => p.Key, StringComparer.Ordinal).ToList();
        var ambiguous = left.Where(p => p.Key.Split(' ')[1].Length > 1).ToList();
        static string Pct(double part, double whole) => whole == 0 ? "–" : (100 * part / whole).ToString("0.0", CultureInfo.InvariantCulture) + " %";
        var lines = new List<string>
        {
            string.Create(CultureInfo.InvariantCulture,
                $"{year.Year}: the statements mix CAEN Rev.2 and Rev.3 codes; each code read both ways through INS's correspondence table CAEN Rev.2 - CAEN Rev.3 ({CaenRev3.TableUrl}) counts in a section only when every reading names the same CAEN Rev.2 section. In a section: {Sum(0):N0} of {year.Filers:N0} filers ({Pct(Sum(0), year.Filers)}), {Sum(1):N0} of {totalEmployees:N0} employees ({Pct(Sum(1), totalEmployees)}), {Sum(2):N0} of {totalTurnover:N0} lei net turnover ({Pct(Sum(2), totalTurnover)}). In no section: {year.NoSection:N0} filers, of which {ambiguous.Sum(p => p.Values[0]):N0} with a code that can mean two or more sections ({ambiguous.Sum(p => p.Values[1]):N0} employees, {ambiguous.Sum(p => p.Values[2]):N0} lei)."),
        };
        if (left.Count > 0)
        {
            var named = left.Take(LeftOutListed).Select(p =>
            {
                var parts = p.Key.Split(' ');
                var meaning = parts[1].Length > 1 ? $"sections {string.Join('/', parts[1].ToCharArray())}" : "no section";
                return string.Create(CultureInfo.InvariantCulture, $"{(parts[0].Length == 0 ? "(empty)" : parts[0])} ({meaning}): {p.Values[0]:N0} filers, {p.Values[1]:N0} employees, {p.Values[2]:N0} lei");
            });
            var rest = left.Skip(LeftOutListed).ToList();
            lines.Add(string.Create(CultureInfo.InvariantCulture,
                $"{year.Year}: codes counted in no CAEN Rev.2 section, most filers first: {string.Join("; ", named)}{(rest.Count > 0 ? $"; {rest.Count:N0} more codes: {rest.Sum(p => p.Values[0]):N0} filers, {rest.Sum(p => p.Values[1]):N0} employees, {rest.Sum(p => p.Values[2]):N0} lei" : "")}."));
        }

        return lines;
    }

    /// <summary>
    /// One year's observations: each section of every place with a filer of it; every section of
    /// <paramref name="complete"/> (counties and the country; 0 when none), each carrying <paramref name="flag"/>. Public for tests.
    /// </summary>
    public static IEnumerable<Observation> Observe(MfYear year, IReadOnlyList<string> complete, string? flag = null)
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
                    yield return new Observation(parts[p].Id, place, period, values?[(s * 3) + p] ?? 0, flag);
                }
            }
        }
    }
}
