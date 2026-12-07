using System.Text;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Inp;

/// <summary>One row of the places-of-worship list: its record number and the SIRUTA code of its locality (empty when the row has none).</summary>
public sealed record InpWorshipRow(string RecordId, string Siruta);

/// <summary>
/// Places of worship per municipality (UAT) from the National Heritage Institute's "lăcașe de cult" list on data.gov.ro,
/// package <c>lacase-de-cult</c>: a pipe-separated CSV of February 2014 (18,429 rows, 35 columns). Each row carries the SIRUTA
/// code of its locality, which maps to its UAT. Only the total per UAT is published: no denomination (a later wave, ADR-0048),
/// and no parish, name or other text of the rows is read. A 2014 snapshot, never a current list.
/// </summary>
public sealed class InpWorshipBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public const string Package = "lacase-de-cult";

    private const string RecordIdColumn = "IDENTIFICATORUL INREGISTRARII";
    private const string SirutaColumn = "CODUL SIRUTA AL LOCALITATII";

    public static readonly IndicatorDefinition Places = new(
        "places_of_worship_2014", "Places of worship in the INP list (2014)",
        "Rows of the National Heritage Institute's 2014 list of places of worship (churches, monasteries, chapels, mosques, synagogues and others) whose locality lies in the municipality (UAT). A snapshot of February 2014, not a current count, and not every place of worship there is: the list is the institute's, with its own coverage.",
        "places of worship", Aggregation.Sum, 0, InpCounts.DerivedLevels);

    public string DatasetId => "ro-inp-worship-places";

    public IReadOnlyCollection<string> IndicatorIds => [Places.Id];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(Package, ct);
        if (!string.Equals(package.LicenseId, SourceRegistry.CkanOglRou10, StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidDataException($"{Package} is under '{package.LicenseId ?? "no licence"}', not OGL-ROU-1.0; not read.");
        }

        // The package holds two files of February 2014; the later one is the list.
        var resource = package.Resources
            .Where(r => string.Equals(r.Format, "CSV", StringComparison.OrdinalIgnoreCase) && InpCounts.DateOf(r.Name ?? r.Url) is not null)
            .OrderByDescending(r => InpCounts.DateOf(r.Name ?? r.Url), StringComparer.Ordinal)
            .FirstOrDefault() ?? throw new InvalidDataException($"{Package} has no dated CSV resource.");
        var date = InpCounts.DateOf(resource.Name ?? resource.Url)!;
        var period = InpCounts.YearOf(date)!;
        context.Issues.Info("source.edition", $"Using {resource.Name} ({date}); the package's other file is an earlier version and is not read.", resource.Url);
        var file = await context.Raw.GetAsync(SourceRegistry.InpWorship.Id, resource.Url, ct);
        var rows = Parse(Encoding.UTF8.GetString(file.ReadAllBytes()), context.Issues, resource.Url);
        context.RowsRead = rows.Count;

        var perUat = Place(rows, context, resource.Url);
        var observations = InpCounts.Observations(Places.Id, period, perUat, context.Geography, context.Issues);
        var placed = perUat.Values.Sum();

        var draft = new DatasetDraft(
            DatasetId,
            "Places of worship in the INP list (2014 snapshot), per municipality (UAT)",
            "Places of worship in the National Heritage Institute's list of February 2014, counted per municipality, town and commune from the SIRUTA code of each row's locality, with county and national totals computed by Locatrix. Totals only, no denomination.",
            Categories.Heritage, ["worship", "heritage", "churches", "uat"],
            [SourceRegistry.InpWorship.Id, SirutaRegister.Source.Id], TemporalResolution.Snapshot, "Not updated: a snapshot of February 2014",
            [Places],
            [resource.Url], file.RetrievedAt, package.MetadataModified,
            [
                $"data.gov.ro package {Package}, file {resource.Name} ({date}): {InpCounts.Count(rows.Count)} rows, {InpCounts.Count(placed)} placed in a UAT through the SIRUTA code of their locality.",
                "A 2014 snapshot: the institute has not updated the list, so it is not a current count of places of worship.",
                "Each row is one place of worship (a church, monastery, chapel, mosque, synagogue and so on); the list's record numbers repeat for monuments with several buildings, and every row is counted.",
                "Rows without a SIRUTA code for their locality, or with a code that is no UAT's locality, are not counted anywhere, and are reported in the build report.",
                "A value of 0 means the list has no row there, which is not proof that there is none; such values carry the flag 'unlisted' (none listed in the INP register) and are left out of map colour classes and ranks.",
                "County and national values are sums of the UAT counts (derived by Locatrix), so they leave out the rows no UAT was found for.",
                "Only totals are published: no denomination, parish or name.",
            ],
            FlagLabels: new Dictionary<string, string> { [InpCounts.NoneListedFlag] = InpCounts.NoneListedLabel },
            CoverageGapFlags: [InpCounts.NoneListedFlag]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// Reads the pipe-separated list: the header row names the columns, every other row must have as many fields (no quoting:
    /// the rows hold bare quotation marks). A row with another field count is reported and skipped. Public for tests.
    /// </summary>
    public static IReadOnlyList<InpWorshipRow> Parse(string content, IssueLog issues, string? url = null)
    {
        ArgumentNullException.ThrowIfNull(content);
        var lines = content.TrimStart('﻿').Split('\n', StringSplitOptions.None).Select(l => l.TrimEnd('\r')).ToList();
        var header = lines.Count > 0 ? lines[0].Split('|') : [];
        var keys = header.Select(NameNormalizer.Key).ToList();
        var recordColumn = keys.IndexOf(RecordIdColumn);
        var sirutaColumn = keys.IndexOf(SirutaColumn);
        if (recordColumn < 0 || sirutaColumn < 0)
        {
            throw new InvalidDataException($"Places of worship: columns '{RecordIdColumn}' and '{SirutaColumn}' not found in the header.");
        }

        var rows = new List<InpWorshipRow>();
        var malformed = new List<int>();
        for (var i = 1; i < lines.Count; i++)
        {
            if (string.IsNullOrWhiteSpace(lines[i]))
            {
                continue;
            }

            var fields = lines[i].Split('|');
            if (fields.Length != header.Length)
            {
                malformed.Add(i + 1);
                continue;
            }

            rows.Add(new InpWorshipRow(fields[recordColumn].Trim(), fields[sirutaColumn].Trim()));
        }

        if (malformed.Count > 0)
        {
            issues.Warning(IssueCodes.SourceSchemaChanged,
                $"{malformed.Count} rows do not have the header's {header.Length} fields and are skipped (lines {string.Join(", ", malformed.Take(10))}{(malformed.Count > 10 ? ", …" : "")}).", url);
        }

        return rows;
    }

    /// <summary>Counts the rows per UAT id through the SIRUTA code of their locality; what has none, or an unknown one, is reported.</summary>
    public static Dictionary<string, int> Place(IReadOnlyList<InpWorshipRow> rows, BuildContext context, string? url = null)
    {
        var counts = new Dictionary<string, int>(StringComparer.Ordinal);
        var noCode = 0;
        var unknown = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var row in rows)
        {
            if (row.Siruta.Length == 0)
            {
                noCode++;
                continue;
            }

            if (context.Geography.MunicipalityOf(row.Siruta) is not { } uat)
            {
                unknown[row.Siruta] = unknown.GetValueOrDefault(row.Siruta) + 1;
                continue;
            }

            counts[uat.Id] = counts.GetValueOrDefault(uat.Id) + 1;
        }

        if (noCode > 0)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched,
                $"{InpCounts.Count(noCode)} of {InpCounts.Count(rows.Count)} rows have no SIRUTA code for their locality and are not counted.", url);
        }

        if (unknown.Count > 0)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched,
                $"{InpCounts.Count(unknown.Values.Sum())} rows have {unknown.Count} SIRUTA codes that match no UAT of the SIRUTA edition and are not counted: {string.Join(", ", unknown.OrderByDescending(u => u.Value).ThenBy(u => u.Key, StringComparer.Ordinal).Take(15).Select(u => $"{u.Key} ({u.Value})"))}.", url);
        }

        context.Issues.Info("worship.summary",
            $"{rows.Count} rows, {counts.Values.Sum()} placed in {counts.Count} UATs, {noCode} without a SIRUTA code, {unknown.Values.Sum()} with an unknown one.", url);
        return counts;
    }
}
