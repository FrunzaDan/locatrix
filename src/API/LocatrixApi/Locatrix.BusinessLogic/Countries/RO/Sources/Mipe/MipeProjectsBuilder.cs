using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Items;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mipe;

/// <summary>
/// EU projects contracted under the 2014–2020 operational programmes, per municipality, town and commune, from the
/// Ministry of European Investments and Projects' "Lista proiectelor contractate" (package <c>proiecte-contractate</c> on
/// data.gov.ro, OGL-ROU-1.0; ADR-0046). The package holds one XLSX per programme per quarterly cut-off date; the latest
/// file of each of POR, POIM, POC, POCU, POCA, POAD and POAT is read (the lists are cumulative, so older cut-offs are never
/// added). A row is a project (deduplicated by its SMIS code within the file) with a county, a locality, the EU funds
/// contracted and the payments made to the beneficiary up to the cut-off. A project is placed on a UAT only when its county
/// is one county and its locality is a UAT of it; multi-county, regional and national projects, projects without a
/// location column (POIM has a county only), and villages or other localities that are no UAT are reported with their
/// counts and sums and never spread over places.
/// </summary>
public sealed partial class MipeProjectsBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public const string PackageName = "proiecte-contractate";

    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    public static readonly IndicatorDefinition Projects = new(
        "eu_projects", "EU-funded projects (2014–2020 programmes, contracted)",
        "Number of projects in the Ministry's list of contracted projects of the 2014–2020 operational programmes (POR, POIM, POC, POCU, POCA, POAD, POAT) whose single implementation locality is this municipality, town or commune, at the list's cut-off date; county and national values are sums of the UAT values. Projects in several counties or localities, regional and national projects are not on any place.",
        "projects", Aggregation.Sum, 0, CountyAndCountry);

    public static readonly IndicatorDefinition Funds = new IndicatorDefinition(
        "eu_projects_funds", "EU funds in contracted projects (lei)",
        "EU funds (the \"Fonduri UE\" part of the eligible value) of the contracted projects placed in this municipality, town or commune, in nominal lei, at the list's cut-off date. A contract value signed over several years, not a payment and not budget execution, and only the EU part: the national contribution signed for the same projects is not in it; county and national values are sums of the UAT values.",
        "lei", Aggregation.Sum, 0, CountyAndCountry) with
    { MoneyBasis = IndicatorMoneyBasis.Contracted };

    public static readonly IndicatorDefinition Contracted = new IndicatorDefinition(
        "eu_projects_contracted", "Contracted for EU-funded projects, EU and national money (lei)",
        "EU funds and national budget money (the \"Fonduri UE\" and \"Buget național\" parts of the eligible value) of the contracted projects placed in this municipality, town or commune, in nominal lei, at the list's cut-off date. It counts the same two sources as the payments, so the two can be compared; the beneficiary's own contribution is not in it. A contract value signed over several years, not a payment and not budget execution; county and national values are sums of the UAT values.",
        "lei", Aggregation.Sum, 0, CountyAndCountry) with
    { MoneyBasis = IndicatorMoneyBasis.Contracted };

    public static readonly IndicatorDefinition Paid = new IndicatorDefinition(
        "eu_projects_paid", "Paid to beneficiaries of EU-funded projects, EU and national money (lei)",
        "Payments made to the beneficiaries of the contracted projects placed in this municipality, town or commune, cumulative from each project's start to the list's cut-off date, in nominal lei (the EU funds and the national contribution paid, as the list gives them). Compare it with the contracted EU and national money, which counts the same two sources. County and national values are sums of the UAT values.",
        "lei", Aggregation.Sum, 0, CountyAndCountry) with
    { MoneyBasis = IndicatorMoneyBasis.Paid };

    /// <summary>The 2014–2020 programmes read, in the order of the build report.</summary>
    public static readonly IReadOnlyList<string> Programmes = ["POR", "POIM", "POC", "POCU", "POCA", "POAD", "POAT"];

    public string DatasetId => "ro-eu-projects";

    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Projects, Funds, Contracted, Paid];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(PackageName, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanOglRou10);
        var chosen = ChooseFiles(package.Resources, context.Issues);
        var period = chosen.Values.Select(f => f.CutOff.Period).Order(StringComparer.Ordinal).Last();
        var files = new List<ProgrammeFile>();
        foreach (var programme in Programmes)
        {
            if (!chosen.TryGetValue(programme, out var pick))
            {
                context.Issues.Warning(IssueCodes.SourceMissingResource, $"The package has no list for {programme}; it is not in the dataset.", PackageName);
                continue;
            }

            var raw = await context.Raw.GetAsync(SourceRegistry.MipeProjects.Id, pick.Url, ct);
            var sheet = ReadWorkbook(programme, raw.ReadAllBytes(), context.Issues);
            if (sheet.Header is { } header && header != pick.CutOff.Text)
            {
                context.Issues.Warning(IssueCodes.ValueOutOfRange, $"{programme}: the resource is named for the cut-off {pick.CutOff.Text} but the file says '{header}'; the file name's date is used.", pick.Url);
            }

            files.Add(new ProgrammeFile(programme, pick.CutOff, pick.Url, sheet));
            context.RowsRead += sheet.Rows.Count;
            ReportPaidAboveContract(files[^1], context.Issues);
        }

        var localities = await UatLocalities.LoadAsync(context.Raw, context.Geography, ct);
        var items = new List<ItemEntry>();
        var observations = Place(files, period, context, localities, items);
        var cutOffs = string.Join(", ", files.Select(f => $"{f.Programme} {f.CutOff.Text}"));
        var draft = new DatasetDraft(
            DatasetId,
            "EU projects contracted under the 2014–2020 programmes, per municipality (MIPE)",
            "Projects contracted under the 2014–2020 operational programmes (POR, POIM, POC, POCU, POCA, POAD, POAT) from the Ministry of European Investments and Projects' list: number of projects, EU funds contracted, EU and national money contracted, and payments made to beneficiaries up to the list's cut-off date, per municipality, town and commune, with county and national totals computed by Clar.",
            Categories.PublicMoney, ["EU funds", "projects", "POR", "POIM", "POC", "POCU", "uat"],
            [SourceRegistry.MipeProjects.Id, SirutaRegister.Source.Id], TemporalResolution.Snapshot, "Quarterly (MIPE adds a cut-off file per programme)",
            DraftIndicators, files.Select(f => f.Url).ToList(), DateTimeOffset.UtcNow, package.MetadataModified?[..10],
            [
                $"One snapshot, named for the latest cut-off ({period}). Files read, one per programme, the latest each: {cutOffs}. The lists are cumulative to their cut-off date, so a programme's older files are not used and nothing is counted twice.",
                "Money, nominal lei: EU funds are the contract value of the EU part (what was signed for the project, over several years); payments are what the beneficiaries had received by the cut-off. To compare what was contracted with what was paid, use the contracted EU and national money: it counts the same two sources as the payments, while the EU funds are only a part of it. The beneficiary's own contribution is in none of them. These amounts are never added; neither is budget execution of the place, and a project's money says nothing about need or about wrongdoing. In the Ministry's list some projects have payments above the EU and national money contracted for them; the list does not say why. Clar publishes them as given; the update report gives their number, their sums and the largest.",
                "A project (one SMIS code once per file) is placed on a UAT when its county is one county and its locality is a UAT of it (municipality, town or commune, matched by name). Projects in several counties or localities, regional and national projects, villages that are no UAT, and the POIM and POAT lists, which carry no usable locality, are not on any place: the update report lists their counts and sums per programme. POIM's projects in one county are published per county in a dataset of their own.",
                "County and national values are sums of the UAT values, so they leave out the projects that no UAT was found for; a UAT's value is the money of projects that name it, not the money spent in it (a project can serve other places).",
                "Counts and money, neither better nor worse.",
            ]);

        return new DatasetBuildOutput(draft, observations, items);
    }
}
