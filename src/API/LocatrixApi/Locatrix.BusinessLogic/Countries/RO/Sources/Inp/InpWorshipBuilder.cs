using System.Text;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Items;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Inp;

/// <summary>
/// One row of the places-of-worship list: its record number, the SIRUTA code of its locality (empty when the row has none)
/// and, for the list of which places a count holds (ADR-0083), the building's type, denomination ("cultul"), name,
/// locality, street address and dating as the row writes them (null when empty).
/// </summary>
public sealed record InpWorshipRow(
    string RecordId, string Siruta, string? Kind = null, string? Denomination = null, string? Name = null,
    string? Locality = null, string? Address = null, string? Period = null);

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
    private const string KindColumn = "TIPUL ROMANA";
    private const string DenominationColumn = "CULTUL ROMANA";
    private const string NameColumn = "DENUMIREA ROMANA";
    private const string LocalityColumn = "LOCALITATEA";
    private const string PeriodColumn = "DATAREA";
    private static readonly string[] AddressColumns = ["TIPUL ARTEREI", "NUMELE ARTEREI", "NUMARUL", "EXTENSIA NUMARULUI"];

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

        var placedRows = Place(rows, context, resource.Url);
        var perUat = placedRows.ToDictionary(p => p.Key, p => p.Value.Count, StringComparer.Ordinal);
        var observations = InpCounts.Observations(Places.Id, period, perUat, context.Geography, context.Issues);
        var placed = perUat.Values.Sum();
        var items = placedRows
            .Select(p => new ItemEntry(Places.Id, p.Key, period, [.. p.Value.Select(Item)]))
            .ToList();

        var draft = new DatasetDraft(
            DatasetId,
            "Places of worship in the INP list (2014 snapshot), per municipality (UAT)",
            "Places of worship in the National Heritage Institute's list of February 2014, counted per municipality, town and commune from the SIRUTA code of each row's locality, with county and national totals computed by Locatrix. Each count lists its places with their name, type, denomination, locality, address and dating.",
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
                "Each count lists its places as the list names them, with the building's type, the cult (denomination), locality, street address and dating; the parish and its clergy, the legal regime, descriptions and notes are not published.",
            ],
            FlagLabels: new Dictionary<string, string> { [InpCounts.NoneListedFlag] = InpCounts.NoneListedLabel },
            CoverageGapFlags: [InpCounts.NoneListedFlag]);

        return new DatasetBuildOutput(draft, observations, items);
    }

    /// <summary>A place of worship as the list behind a count shows it (ADR-0083): name, type, denomination, locality, address, dating.</summary>
    public static CountedItem Item(InpWorshipRow row)
    {
        ArgumentNullException.ThrowIfNull(row);
        var fields = new Dictionary<string, string>(StringComparer.Ordinal);
        Add(fields, ItemFields.Kind, row.Kind);
        Add(fields, ItemFields.Denomination, row.Denomination);
        Add(fields, ItemFields.Locality, row.Locality);
        Add(fields, ItemFields.Address, row.Address);
        Add(fields, ItemFields.Period, row.Period);
        return new CountedItem(row.Name, fields.Count > 0 ? fields : null, Ref: row.RecordId.Length > 0 ? row.RecordId : null);
    }

    private static void Add(Dictionary<string, string> fields, string id, string? value)
    {
        if (value is { Length: > 0 })
        {
            fields[id] = value;
        }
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

            rows.Add(new InpWorshipRow(
                fields[recordColumn].Trim(), fields[sirutaColumn].Trim(),
                Text(fields, keys, KindColumn), Text(fields, keys, DenominationColumn), Text(fields, keys, NameColumn),
                Text(fields, keys, LocalityColumn), Address(fields, keys), Text(fields, keys, PeriodColumn)));
        }

        if (malformed.Count > 0)
        {
            issues.Warning(IssueCodes.SourceSchemaChanged,
                $"{malformed.Count} rows do not have the header's {header.Length} fields and are skipped (lines {string.Join(", ", malformed.Take(10))}{(malformed.Count > 10 ? ", …" : "")}).", url);
        }

        return rows;
    }

    private static string? Text(string[] fields, List<string> keys, string column)
    {
        var at = keys.IndexOf(column);
        return at < 0 ? null : Clean(fields[at]);
    }

    /// <summary>The street, number and extension as the row writes them, joined by spaces ("str. Avântului 12 bis"); null when all are empty.</summary>
    private static string? Address(string[] fields, List<string> keys) =>
        Clean(string.Join(' ', AddressColumns.Select(c => Text(fields, keys, c)).Where(t => t is not null)));

    private static string? Clean(string text) => string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)) is { Length: > 0 } t ? t : null;

    /// <summary>Groups the rows per UAT id through the SIRUTA code of their locality; what has none, or an unknown one, is reported.</summary>
    public static Dictionary<string, List<InpWorshipRow>> Place(IReadOnlyList<InpWorshipRow> rows, BuildContext context, string? url = null)
    {
        var counts = new Dictionary<string, List<InpWorshipRow>>(StringComparer.Ordinal);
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

            if (!counts.TryGetValue(uat.Id, out var list))
            {
                counts[uat.Id] = list = [];
            }

            list.Add(row);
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
            $"{rows.Count} rows, {counts.Values.Sum(l => l.Count)} placed in {counts.Count} UATs, {noCode} without a SIRUTA code, {unknown.Values.Sum()} with an unknown one.", url);
        return counts;
    }
}
