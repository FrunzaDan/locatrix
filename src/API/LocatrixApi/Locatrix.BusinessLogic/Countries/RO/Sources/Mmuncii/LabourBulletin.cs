using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mmuncii;

/// <summary>One yearly edition: its year, its file and its tables (rows per worksheet).</summary>
public sealed record BulletinYear(int Year, string Url, DateTimeOffset RetrievedAt, IReadOnlyList<IReadOnlyList<string[]>> Tables);

/// <summary>
/// The Ministry of Labour's statistical bulletin on social assistance (data.gov.ro, package
/// <c>asistenta-si-incluziune-sociala</c>, OGL-ROU-1.0): one workbook per year since 2014 (the one of 2013 is on the ministry's
/// own site, which refuses automated requests). Tables have a title in their first row, then a heading, the country, the
/// regions and the counties; their numbers change from year to year, so a table is found by its title.
/// </summary>
public static partial class LabourBulletin
{
    public const string PackageName = "asistenta-si-incluziune-sociala";

    /// <summary>The regions that stand among the counties of every table.</summary>
    private static readonly HashSet<string> Regions = new(StringComparer.Ordinal)
    {
        "NORD EST", "SUD EST", "SUD MUNTENIA", "SUD VEST OLTENIA", "VEST", "NORD VEST", "CENTRU", "BUCURESTI ILFOV",
    };

    public static async Task<IReadOnlyList<BulletinYear>> LoadAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var package = await new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro").PackageShowAsync(PackageName, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanOglRou10);
        var years = new List<BulletinYear>();
        foreach (var (year, url) in Editions(package))
        {
            var file = await context.Raw.GetAsync(SourceRegistry.MmunciiBulletin.Id, url, ct);
            using var stream = File.OpenRead(file.Path);
            var tables = ExcelXmlReader.StreamSheets(stream).GroupBy(r => r.Sheet, StringComparer.Ordinal)
                .Select(g => (IReadOnlyList<string[]>)[.. g.Select(r => r.Row)]).ToList();
            years.Add(new BulletinYear(year, url, file.RetrievedAt, tables));
        }

        return years;
    }

    /// <summary>The yearly editions on data.gov.ro ("Anul 2019", "1 ianuarie - 31 decembrie 2020"), oldest first. Public for tests.</summary>
    public static List<(int Year, string Url)> Editions(CkanPackage package)
    {
        ArgumentNullException.ThrowIfNull(package);
        var editions = package.Resources.Where(r => r.Url.StartsWith("https://data.gov.ro/", StringComparison.Ordinal))
            .Select(r => (Match: YearName().Match(NameNormalizer.Key(r.Name)), r.Url)).Where(r => r.Match.Success)
            .Select(r => (Year: int.Parse(r.Match.Groups["year"].Value, CultureInfo.InvariantCulture), r.Url))
            .OrderBy(r => r.Year).DistinctBy(r => r.Year).ToList();
        return editions.Count > 0 ? editions : throw new InvalidDataException($"{PackageName} has no yearly edition on data.gov.ro.");
    }

    /// <summary>The table whose title (normalised) matches, or null.</summary>
    public static IReadOnlyList<string[]>? Table(BulletinYear edition, Regex title)
    {
        ArgumentNullException.ThrowIfNull(edition);
        return edition.Tables.FirstOrDefault(t => title.IsMatch(NameNormalizer.Key(string.Join(' ', t.Take(1).SelectMany(r => r)))));
    }

    /// <summary>
    /// The country's and the counties' rows of a table with their numbers from the second column on; a dash is none (0), anything
    /// else that is not a number is null. Regions, headings and footnotes are left out.
    /// </summary>
    public static List<(string GeoId, IReadOnlyList<double?> Values)> Rows(IReadOnlyList<string[]> table, string period, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(table);
        ArgumentNullException.ThrowIfNull(context);
        var rows = new List<(string, IReadOnlyList<double?>)>();
        foreach (var row in table.Skip(1).Where(r => r.Length > 1))
        {
            var key = NameNormalizer.Key(row[0]);
            var values = row.Skip(1).Select(c => c.Trim() is "-" ? 0 : Numbers.TryParseFinite(c, out var v) ? v : (double?)null).ToList();
            if (key.Length == 0 || values[0] is null || Regions.Contains(key))
            {
                continue;
            }

            if (key == "TOTAL")
            {
                rows.Add((context.Geography.CountryCode, values));
            }
            else if (CountySeries.MatchCounty(context, row[0], period) is { } county)
            {
                rows.Add((county, values));
            }
        }

        context.RowsRead += rows.Count;
        return rows;
    }

    [GeneratedRegex(@"^(ANUL|1 IANUARIE 31 DECEMBRIE) (?<year>20\d{2})$", RegexOptions.CultureInvariant | RegexOptions.ExplicitCapture)]
    private static partial Regex YearName();
}
