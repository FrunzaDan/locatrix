using System.Globalization;
using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Sources.Gisco;

/// <summary>
/// One education unit of GISCO's file: its national code (GISCO's id without the country prefix), its position and the
/// ISCED levels it offers (0 early childhood … 4 post-secondary; none when the file states none).
/// </summary>
public sealed record EducationService(string Code, double Longitude, double Latitude, IReadOnlyList<int> Levels);

/// <param name="Date">The date the file's rows describe (<c>ref_date</c>).</param>
public sealed record EducationServices(IReadOnlyList<EducationService> Units, DateOnly Date, RawFile File);

/// <summary>
/// A country's schools with positions, as GISCO publishes them per country (CSV). Telephone numbers, e-mail addresses and
/// the other columns are never read.
/// </summary>
public static class EducationServicesSource
{
    private static readonly string[] Required = ["id", "lat", "lon", "levels", "ref_date"];

    /// <summary>GISCO's 2026 release for the country (<see cref="Core.Countries.ICountryPack.Code"/>).</summary>
    public static string Url(string countryCode) => $"https://gisco-services.ec.europa.eu/pub/education/2026/csv/{countryCode}.csv";

    public static async Task<EducationServices> LoadAsync(IRawStore raw, string countryCode, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        var file = await raw.GetAsync(SourceRegistry.GiscoEducation.Id, Url(countryCode), ct);
        using var reader = new StreamReader(file.OpenRead(), Encoding.UTF8);
        var (units, date) = Read(reader, countryCode, issues);
        return new EducationServices(units, date, file);
    }

    /// <summary>Reads the rows; one without a usable position or code is left out and reported.</summary>
    public static (List<EducationService> Units, DateOnly Date) Read(TextReader reader, string countryCode, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(issues);
        using var records = CsvReader.Stream(reader, ',').GetEnumerator();
        if (!records.MoveNext())
        {
            throw new InvalidDataException("GISCO's education file is empty.");
        }

        var header = records.Current.Fields.Select(h => h.Trim('\uFEFF', ' ')).ToArray();
        var missing = Required.Where(c => !header.Contains(c)).ToList();
        if (missing.Count > 0)
        {
            throw new InvalidDataException($"GISCO's education file lacks the columns {string.Join(", ", missing)}.");
        }

        int Col(string name) => Array.IndexOf(header, name);
        var (iId, iLat, iLon, iLevels, iDate) = (Col("id"), Col("lat"), Col("lon"), Col("levels"), Col("ref_date"));
        var prefix = countryCode + "_";
        var units = new List<EducationService>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var dates = new SortedSet<DateOnly>();
        int unusable = 0, repeated = 0;
        while (records.MoveNext())
        {
            var f = records.Current.Fields;
            if (f.Length == 1 && string.IsNullOrWhiteSpace(f[0]))
            {
                continue;
            }

            if (f.Length != header.Length
                || !f[iId].StartsWith(prefix, StringComparison.Ordinal)
                || !Numbers.TryParseFinite(f[iLat], out var lat)
                || !Numbers.TryParseFinite(f[iLon], out var lon)
                || lat is < -90 or > 90 || lon is < -180 or > 180)
            {
                unusable++;
                continue;
            }

            var code = f[iId][prefix.Length..].Trim();
            if (!seen.Add(code))
            {
                repeated++;
                continue;
            }

            if (DateOnly.TryParseExact(f[iDate].Trim(), "dd/MM/yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date))
            {
                dates.Add(date);
            }

            units.Add(new EducationService(code, lon, lat, Levels(f[iLevels])));
        }

        if (unusable > 0)
        {
            issues.Warning("schools.gisco-row", $"{unusable} rows of GISCO's education file have no usable code or position; not read.");
        }

        if (repeated > 0)
        {
            issues.Warning(IssueCodes.DuplicateObservation, $"{repeated} rows of GISCO's education file repeat a code; the first is used.");
        }

        if (dates.Count == 0)
        {
            throw new InvalidDataException("GISCO's education file states no reference date (ref_date).");
        }

        if (dates.Count > 1)
        {
            issues.Warning("schools.gisco-date", $"GISCO's education file has {dates.Count} reference dates, {dates.Min:yyyy-MM-dd} to {dates.Max:yyyy-MM-dd}; the oldest is shown.");
        }

        return (units, dates.Min);
    }

    /// <summary>"0-1-2" → [0, 1, 2]; nothing for a blank cell.</summary>
    private static int[] Levels(string cell) =>
        [.. cell.Split('-', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(l => int.TryParse(l, NumberStyles.None, CultureInfo.InvariantCulture, out var level) ? level : -1)
            .Where(l => l >= 0).Distinct().Order()];
}
