using System.Globalization;
using System.Net;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;

/// <summary>One row of the register, reduced to what is read: the place's SIRUTA code, the kind of plan and its status.</summary>
public sealed record PlanRow(string Siruta, string Kind, string Status);

/// <summary>
/// The status of each UAT's general town plan (PUG) in the development ministry's register on the Date Locale platform
/// (CC BY 4.0): one page whose table has one PUG per UAT, by SIRUTA code. "Unknown" is the register's own word; it is kept as
/// a value and flagged as a coverage gap, so the map draws it grey: it never says that a place has no plan. Zonal plans (PUZ)
/// are left out. The period is the year the page was read: the register is a present state without a date.
/// </summary>
public sealed partial class PugStatusBuilder : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific
{
    public const string Url = "https://datelocale.mdlpa.ro/ro/planning/registru-pug/";

    public const string StatusId = "town_plan_status";

    /// <summary>The flag of a plan whose status the register does not know.</summary>
    public const string UnknownFlag = "unknown";

    public const int Unknown = 4;

    private const string GeneralPlan = "PUG";

    private static readonly string[] Header = ["Siruta", "Tip", "Denumire", "Județ", "UAT", "Stadiu"];

    /// <summary>The register's words for a status → the code published.</summary>
    private static readonly Dictionary<string, int> Codes = new(StringComparer.Ordinal)
    {
        [NameNormalizer.Key("În vigoare")] = 1,
        [NameNormalizer.Key("Necesită actualizare")] = 2,
        [NameNormalizer.Key("Anulat în instanță")] = 3,
        [NameNormalizer.Key("Necunoscut")] = Unknown,
    };

    public static readonly IndicatorDefinition Status = new IndicatorDefinition(StatusId, "Status of the general town plan (PUG)",
        "What the ministry's register says about the general town plan (PUG) of the municipality, town or commune: the plan that sets where and how building is allowed. “Unknown” means that the register does not know the status; it does not mean that there is no plan.",
        "category", Aggregation.None, 0, []) with
    { Categories = [new(1, "in force"), new(2, "needs an update"), new(3, "annulled by a court"), new(Unknown, "unknown to the register")] };

    public string DatasetId => "ro-pug-status";

    public IReadOnlyCollection<string> IndicatorIds => [StatusId];

    public DatasetChecks Checks => new(DatasetId, [], [], [new CoverageCheck(GeoLevels.Lau, 3180, [StatusId], null, IssueSeverity.Error)], [],
        new Dictionary<string, int>(StringComparer.Ordinal) { [StatusId] = 0 });

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var file = await context.Raw.GetAsync(SourceRegistry.MdlpaPugRegister.Id, Url, ct);
        var page = await File.ReadAllTextAsync(file.Path, ct);
        if (!page.Contains("creativecommons.org/licenses/by/4.0", StringComparison.Ordinal))
        {
            throw new InvalidDataException("The register's page no longer names the licence CC BY 4.0; check its terms before publishing.");
        }

        var observations = Read(Rows(page), file.RetrievedAt.Year.ToString(CultureInfo.InvariantCulture), context);
        var draft = new DatasetDraft(
            DatasetId,
            "Status of the general town plan (PUG), per municipality (MDLPA register)",
            "Whether the general town plan of each municipality, town and commune is in force, needs an update, was annulled by a court or has a status the register does not know, from the development ministry's register of plans.",
            Categories.Housing, ["town planning", "PUG", "building", "land use", "uat"],
            [SourceRegistry.MdlpaPugRegister.Id], TemporalResolution.Snapshot, "Continuously (Clar reads the register when it updates its data)",
            [Status], [Url], file.RetrievedAt, null,
            [
                string.Create(CultureInfo.InvariantCulture, $"The register as it was on {file.RetrievedAt:yyyy-MM-dd}. It shows the present status only, so there are no earlier years."),
                "“Unknown” is the register's own word, for more than a third of the places. They are drawn grey, as a gap in the register. It does not say that these places have no plan; ask the town hall.",
                "The register does not explain by what rule a plan needs an update. A plan that needs one is not annulled.",
                "Only general plans (PUG) are counted, one per place. The register also lists zonal plans (PUZ), which cover a part of a place; they are left out.",
                "The status tells nothing of a single plot. To build, ask the town hall for the planning certificate (certificat de urbanism).",
            ],
            FlagLabels: new Dictionary<string, string>(StringComparer.Ordinal) { [UnknownFlag] = "status unknown to the register" },
            CoverageGapFlags: [UnknownFlag]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>The rows of the register's table: only the code, the kind and the status. Public for tests.</summary>
    public static List<PlanRow> Rows(string page)
    {
        ArgumentNullException.ThrowIfNull(page);
        var start = page.IndexOf("id=\"registru_documentatii_table\"", StringComparison.Ordinal);
        var end = start < 0 ? -1 : page.IndexOf("</table>", start, StringComparison.Ordinal);
        if (end < 0)
        {
            throw new InvalidDataException("The register's page has no table of plans.");
        }

        var table = page[start..end];
        var header = HeaderCell().Matches(table).Select(m => Text(m)).ToList();
        if (!header.Take(Header.Length).SequenceEqual(Header, StringComparer.Ordinal))
        {
            throw new InvalidDataException($"The register's columns changed: {string.Join(" | ", header)}.");
        }

        var rows = new List<PlanRow>();
        foreach (Match row in TableRow().Matches(table))
        {
            var cells = Cell().Matches(row.Value);
            if (cells.Count >= Header.Length)
            {
                rows.Add(new PlanRow(Text(cells[0]), Text(cells[1]), Text(cells[5])));
            }
        }

        return rows;
    }

    /// <summary>The status of each UAT's general plan. Public for tests.</summary>
    public static List<Observation> Read(IReadOnlyList<PlanRow> rows, string period, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(context);
        var result = new Dictionary<string, Observation>(StringComparer.Ordinal);
        var others = 0;
        foreach (var row in rows)
        {
            context.RowsRead++;
            if (row.Kind != GeneralPlan)
            {
                others++;
                continue;
            }

            if (context.Geography.Matcher.ByLocalCode(row.Siruta) is not { Level: GeoLevels.Lau } uat)
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, $"The general plan of SIRUTA code '{row.Siruta}' is of no UAT; left out.", period);
                continue;
            }

            if (!Codes.TryGetValue(NameNormalizer.Key(row.Status), out var code))
            {
                context.Issues.Warning(IssueCodes.ValueInvalid, $"{uat.Name} ({uat.Id}): the status '{row.Status}' is not one Clar knows; left out.", period);
                continue;
            }

            if (!result.TryAdd(uat.Id, new Observation(StatusId, uat.Id, period, code, code == Unknown ? UnknownFlag : null)) && result[uat.Id].Value != code)
            {
                context.Issues.Warning(IssueCodes.ValueInvalid, $"{uat.Name} ({uat.Id}) has two general plans with different statuses; only the first is kept.", period);
            }
        }

        if (result.Count == 0)
        {
            throw new InvalidDataException("The register's page has no general plan.");
        }

        context.Issues.Info("source.town_plans", string.Create(CultureInfo.InvariantCulture,
            $"{result.Count:N0} general plans: {string.Join(", ", Status.Categories!.Select(c => $"{result.Values.Count(o => (int)o.Value == c.Code):N0} {c.Label}"))}. {others:N0} other plans (PUZ, PUD) are left out."), period);
        return [.. result.Values];
    }

    private static string Text(Match cell) => Spaces().Replace(WebUtility.HtmlDecode(Tags().Replace(cell.Groups["text"].Value, " ")), " ").Trim();

    [GeneratedRegex(@"<th\b[^>]*>(?<text>.*?)</th>", RegexOptions.Singleline | RegexOptions.CultureInvariant)]
    private static partial Regex HeaderCell();

    [GeneratedRegex(@"<tr\b[^>]*>.*?</tr>", RegexOptions.Singleline | RegexOptions.CultureInvariant)]
    private static partial Regex TableRow();

    [GeneratedRegex(@"<td\b[^>]*>(?<text>.*?)</td>", RegexOptions.Singleline | RegexOptions.CultureInvariant)]
    private static partial Regex Cell();

    [GeneratedRegex("<[^>]+>")]
    private static partial Regex Tags();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();
}
