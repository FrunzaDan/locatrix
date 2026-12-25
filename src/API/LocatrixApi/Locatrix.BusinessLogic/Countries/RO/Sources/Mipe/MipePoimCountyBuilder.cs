using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Items;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mipe;

/// <summary>
/// The Large Infrastructure Operational Programme 2014–2020 (POIM) per county (owner Q1, wave 16, assumed): MIPE's POIM list
/// (package <c>proiecte-contractate</c>, OGL-ROU-1.0, the latest cut-off file, as <see cref="MipeProjectsBuilder"/> picks it)
/// has no locality column, only "Regiune" and "Județ" ("Region", "County" in its English header row). The county is the
/// project's: national companies based in Bucharest are listed in the county of the work (CNAIR's Timișoara–Lugoj motorway
/// in Timiș, its Sebeș–Turda motorway as "Alba, Cluj"); the beneficiary's seat is not in the list. A project whose county
/// cell names one county is counted in that county; projects in several counties, in a development region or national
/// ("RO") are reported with their counts and sums, never spread. County values + reported = the programme's total (an
/// error otherwise). Published at county and country level only, so municipality pages show it as their county's.
/// </summary>
public sealed class MipePoimCountyBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public const string Programme = "POIM";

    private static readonly IReadOnlyList<string> CountryOnly = [GeoLevels.Country];

    public static readonly IndicatorDefinition Projects = new(
        "eu_poim_projects", "Large-infrastructure EU projects carried out in the county (POIM 2014–2020, contracted)",
        "Number of projects of the Large Infrastructure Operational Programme 2014–2020 (POIM) in the Ministry's list of contracted projects whose county column names this county alone, at the list's cut-off date. The county is where the project is carried out (the list's \"Județ\", next to its development region), not the beneficiary's seat; the list names no locality, so a municipality, town or commune is shown its county's value. Projects in several counties, in a development region or national are on no county; the national value is the sum of the counties.",
        "projects", Aggregation.Sum, 0, CountryOnly);

    public static readonly IndicatorDefinition Funds = new IndicatorDefinition(
        "eu_poim_funds", "EU funds in large-infrastructure projects carried out in the county (POIM, lei)",
        "EU funds (the \"Fonduri UE\" part of the eligible value) of the POIM 2014–2020 contracted projects whose county column names this county alone (the county where the project is carried out, not the beneficiary's seat), in nominal lei, at the list's cut-off date. A contract value signed over several years, not a payment and not budget execution, and only the EU part: the national contribution signed for the same projects is not in it; the national value is the sum of the counties.",
        "lei", Aggregation.Sum, 0, CountryOnly) with
    { MoneyBasis = IndicatorMoneyBasis.Contracted };

    public static readonly IndicatorDefinition Paid = new IndicatorDefinition(
        "eu_poim_paid", "Paid to beneficiaries of large-infrastructure projects carried out in the county, EU and national money (POIM, lei)",
        "Payments made to the beneficiaries of the POIM 2014–2020 contracted projects whose county column names this county alone (the county where the project is carried out, not the beneficiary's seat), cumulative from each project's start to the list's cut-off date, in nominal lei (the EU funds and the national contribution paid, as the list gives them). The contracted figure beside it holds only the EU part, so payments can be higher than it. The national value is the sum of the counties.",
        "lei", Aggregation.Sum, 0, CountryOnly) with
    { MoneyBasis = IndicatorMoneyBasis.Paid };

    public string DatasetId => "ro-eu-projects-poim-county";

    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Projects, Funds, Paid];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(MipeProjectsBuilder.PackageName, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanOglRou10);
        // The package's unused resources are reported by ro-eu-projects, which reads the same package.
        var chosen = MipeProjectsBuilder.ChooseFiles(package.Resources, new IssueLog());
        if (!chosen.TryGetValue(Programme, out var pick))
        {
            throw new InvalidDataException($"The package {MipeProjectsBuilder.PackageName} has no {Programme} list.");
        }

        var raw = await context.Raw.GetAsync(SourceRegistry.MipeProjects.Id, pick.Url, ct);
        var sheet = MipeProjectsBuilder.ReadWorkbook(Programme, raw.ReadAllBytes(), context.Issues);
        if (sheet.Header is { } header && header != pick.CutOff.Text)
        {
            context.Issues.Warning(IssueCodes.ValueOutOfRange, $"{Programme}: the resource is named for the cut-off {pick.CutOff.Text} but the file says '{header}'; the file name's date is used.", pick.Url);
        }

        context.RowsRead += sheet.Rows.Count;
        var file = new MipeProjectsBuilder.ProgrammeFile(Programme, pick.CutOff, pick.Url, sheet);
        MipeProjectsBuilder.ReportPaidAboveContract(file, context.Issues);
        var items = new List<ItemEntry>();
        var observations = Place(file, context, items);
        var draft = new DatasetDraft(
            DatasetId,
            "EU large-infrastructure projects (POIM 2014–2020) per county where they are carried out (MIPE)",
            "Projects of the Large Infrastructure Operational Programme 2014–2020 (POIM: transport, environment, energy) from the Ministry of European Investments and Projects' list of contracted projects: number of projects, EU funds contracted and payments made to beneficiaries up to the list's cut-off date, per county where the project is carried out, with the national total computed by Clar. The list names no locality, so this is a county value.",
            Categories.PublicMoney, ["EU funds", "projects", "POIM", "county"],
            [SourceRegistry.MipeProjects.Id], TemporalResolution.Snapshot, "Quarterly (MIPE adds a cut-off file per programme)",
            DraftIndicators, [pick.Url], raw.RetrievedAt, package.MetadataModified?[..10],
            [
                $"One snapshot, the POIM list of {pick.CutOff.Text} (the latest cut-off file; the lists are cumulative, so older files are not used).",
                "The county is the list's \"Județ\" (\"County\") column, given next to the project's development region: the county where the project is carried out. National companies based in Bucharest are listed in the county of the work (a motorway in Timiș is Timiș's); the beneficiary's seat is not in the list. The list names no locality, so a municipality's page shows its county's value, never a share of it.",
                "Projects in several counties (a motorway through two counties), in a development region and national projects are on no county; the update report lists their counts and sums, and counties plus those add up to the programme's total. The national value is the sum of the counties, so it leaves them out.",
                "Money, nominal lei: EU funds are the contract value of the EU part (what was signed for the project, over several years); payments are what the beneficiaries had received by the cut-off. They do not count the same money: contracted is the EU part only, paid is the EU funds and the national contribution together, so in many places paid is higher than contracted. The two are never added; neither is budget execution of the county, and a project's money says nothing about need or about wrongdoing. Some projects have payments above the EU and national money contracted for them. For almost all of them the difference fits the beneficiary's own contribution: the list puts that share there when it is contracted and under the national contribution when it is paid. That is why this dataset has no contracted total to compare with the payments.",
                "Counts and money, neither better nor worse.",
            ]);

        return new DatasetBuildOutput(draft, observations, items);
    }

    private sealed class Sum
    {
        public int Projects { get; set; }

        public double Funds { get; set; }

        public double Paid { get; set; }

        public Dictionary<string, int> Samples { get; } = new(StringComparer.Ordinal);

        public void Add(MipeProjectsBuilder.ProjectRow row, string? sample = null)
        {
            Projects++;
            Funds += row.EuFunds;
            Paid += row.Paid;
            if (sample is not null)
            {
                Samples[sample] = Samples.GetValueOrDefault(sample) + 1;
            }
        }

        public string Describe() => string.Create(CultureInfo.InvariantCulture, $"{Projects:N0} projects, {Funds:N0} lei EU funds, {Paid:N0} lei paid");
    }

    /// <summary>
    /// Counts the list's projects (each SMIS code once) per county and gives the observations of the three indicators per
    /// county and for the country (the counties' sum). Every project lands in one fate; the report line gives each with its
    /// counts and sums, and an error is logged when counties + reported differ from the list's total. With
    /// <paramref name="items"/>, adds the project count's records (ADR-0083) at each county: one per project, named by its
    /// title unless that names a beneficiary (<see cref="MipeProjectsBuilder.Item"/>). Public for tests.
    /// </summary>
    public static List<Observation> Place(MipeProjectsBuilder.ProgrammeFile file, BuildContext context, List<ItemEntry>? items = null)
    {
        ArgumentNullException.ThrowIfNull(file);
        ArgumentNullException.ThrowIfNull(context);
        var perCounty = new Dictionary<string, Sum>(StringComparer.Ordinal);
        var records = new SortedDictionary<string, List<CountedItem>>(StringComparer.Ordinal);
        var fates = new Dictionary<MipeProjectsBuilder.Fate, Sum>();
        var all = new Sum();
        var repeated = new Sum();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var row in file.Sheet.Rows)
        {
            if (!seen.Add(row.Smis))
            {
                repeated.Add(row);
                continue;
            }

            all.Add(row);
            var (fate, county, sample) = MipeProjectsBuilder.ClassifyCounty(context.Geography, row.County);
            (fates.TryGetValue(fate, out var sum) ? sum : fates[fate] = new Sum()).Add(row, sample);
            if (county is not null)
            {
                (perCounty.TryGetValue(county.Id, out var c) ? c : perCounty[county.Id] = new Sum()).Add(row);
                if (items is not null)
                {
                    if (!records.TryGetValue(county.Id, out var list))
                    {
                        records[county.Id] = list = [];
                    }

                    list.Add(MipeProjectsBuilder.Item(Programme, row, county));
                }
            }
        }

        var period = file.CutOff.Period;
        var observations = new List<Observation>();
        foreach (var (id, sum) in perCounty.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            observations.Add(new Observation(Projects.Id, id, period, sum.Projects));
            observations.Add(new Observation(Funds.Id, id, period, sum.Funds));
            observations.Add(new Observation(Paid.Id, id, period, sum.Paid));
        }

        var country = context.Geography.CountryCode;
        observations.Add(new Observation(Projects.Id, country, period, perCounty.Values.Sum(v => v.Projects)));
        observations.Add(new Observation(Funds.Id, country, period, perCounty.Values.Sum(v => v.Funds)));
        observations.Add(new Observation(Paid.Id, country, period, perCounty.Values.Sum(v => v.Paid)));
        Report(file, perCounty.Count, fates, all, repeated, context.Issues);
        items?.AddRange(records.Select(r => new ItemEntry(Projects.Id, r.Key, period, r.Value)));
        return observations;
    }

    private static void Report(MipeProjectsBuilder.ProgrammeFile file, int counties, Dictionary<MipeProjectsBuilder.Fate, Sum> fates, Sum all, Sum repeated, IssueLog issues)
    {
        var placed = fates.GetValueOrDefault(MipeProjectsBuilder.Fate.Placed) ?? new Sum();
        var reported = fates.Where(f => f.Key != MipeProjectsBuilder.Fate.Placed).OrderBy(f => f.Key).ToList();
        var reportedSum = new Sum
        {
            Projects = reported.Sum(r => r.Value.Projects),
            Funds = reported.Sum(r => r.Value.Funds),
            Paid = reported.Sum(r => r.Value.Paid),
        };
        var parts = reported.Select(r => $"{Describe(r.Key)}: {r.Value.Describe()}");
        issues.Info("eu_projects.poim_county",
            string.Create(CultureInfo.InvariantCulture, $"{Programme} (cut-off {file.CutOff.Text}): {all.Describe()} in all; in one county {placed.Describe()} ({counties} counties); on no county {reportedSum.Describe()}")
            + (reported.Count > 0 ? $" ({string.Join("; ", parts)})" : "")
            + (repeated.Projects > 0 ? $"; {repeated.Projects} repeated SMIS codes left out ({repeated.Funds.ToString("N0", CultureInfo.InvariantCulture)} lei EU funds)" : "") + ".",
            file.Url);
        if (placed.Projects + reportedSum.Projects != all.Projects || Math.Abs(placed.Funds + reportedSum.Funds - all.Funds) > 0.5 || Math.Abs(placed.Paid + reportedSum.Paid - all.Paid) > 0.5)
        {
            issues.Error(IssueCodes.ValueOutOfRange, $"{Programme}: the counties' and the reported projects do not add up to the list's total.", file.Url);
        }

        foreach (var (fate, sum) in reported)
        {
            var samples = sum.Samples.OrderByDescending(s => s.Value).ThenBy(s => s.Key, StringComparer.Ordinal).Take(12).Select(s => $"{s.Key} x{s.Value}");
            issues.Warning(fate == MipeProjectsBuilder.Fate.CountyUnmatched ? IssueCodes.GeoUnmatched : "eu_projects.not_on_a_place",
                $"{Programme}: {sum.Describe()} {Describe(fate)} are on no county; they stay out of the national value."
                + (sum.Samples.Count > 0 ? $" Most frequent: {string.Join("; ", samples)}." : ""),
                file.Url);
        }
    }

    private static string Describe(MipeProjectsBuilder.Fate fate) => fate switch
    {
        MipeProjectsBuilder.Fate.National => "at national level",
        MipeProjectsBuilder.Fate.Regional => "in a development region",
        MipeProjectsBuilder.Fate.MultiCounty => "in several counties",
        MipeProjectsBuilder.Fate.CountyUnmatched => "whose county matches none",
        _ => fate.ToString(),
    };
}
