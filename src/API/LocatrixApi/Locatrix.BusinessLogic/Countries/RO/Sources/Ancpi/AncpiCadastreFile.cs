using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anofm;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ancpi;

/// <summary>A file's cells and how it was read ("XLSX", "CSV ','", "CSV ';'").</summary>
public sealed record AncpiCadastreTable(IReadOnlyList<string[]> Rows, string Format);

/// <summary>One data row of ANCPI's file: a SIRUTA code's intravilan or extravilan figures, as published.</summary>
public sealed record AncpiCadastreRow(
    string Siruta, string County, string Name, bool Intravilan, long LandProperties, double RegisteredAreaHa, double UatAreaHa, long Apartments);

/// <summary>One month's file: its period (the date in the file name), layout and rows.</summary>
public sealed record AncpiCadastreMonth(string Period, string Layout, IReadOnlyList<AncpiCadastreRow> Rows)
{
    /// <summary>A hash of the rows' values, independent of their order and of the layout: equal for a republished copy.</summary>
    public string Fingerprint()
    {
        var lines = Rows
            .Select(r => string.Create(CultureInfo.InvariantCulture,
                $"{r.Siruta}|{r.Intravilan}|{r.LandProperties}|{r.RegisteredAreaHa:R}|{r.UatAreaHa:R}|{r.Apartments}|{r.County}"))
            .Order(StringComparer.Ordinal);
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('\n', lines))));
    }
}

/// <summary>A UAT's figures for one month: the sums of the rows the file lists for it (null: no row of that kind).</summary>
public sealed record AncpiCadastreUat(
    long Properties, long? Intravilan, long? Extravilan, double AreaHa, double? UatAreaHa, long Apartments)
{
    /// <summary>Registered area ÷ UAT area × 100, rounded to 0.01; null without a UAT area.</summary>
    public double? ShareOfUat => UatAreaHa is > 0 ? Math.Round(AreaHa / UatAreaHa.Value * 100, 2, MidpointRounding.AwayFromZero) : null;

    /// <summary>A UAT's registered hectares above its own area when they are more than twice it (<see cref="AncpiCadastreFile.MaxShare"/>); else 0.</summary>
    public double ImpossibleHa => ShareOfUat is > AncpiCadastreFile.MaxShare ? AreaHa - UatAreaHa!.Value : 0;
}

/// <summary>
/// Reading and matching ANCPI's monthly "Volumul datelor imobilelor gestionate la nivel de UAT" files (layouts verified
/// on all 72 files, 2016-02 to 2024-02, on 2026-12-04):
/// <list type="bullet">
/// <item>2016-02 – 2016-05: CSV ',' <c>COD SIRUTA,JUDET,UAT,TIP_PROPRIETATE,NUMAR_IMOBILE_TEREN,SUPRAFATA_CADASTRATA_HA,SUPRAFATA_UAT_HA,NR_APARTAMENTE</c>;</item>
/// <item>2016-06 – 2018-11: the same with <c>SIRUTA</c>;</item>
/// <item>2019-06 – 2020-09: <c>NR_CRT</c> (2020-02: <c>NR. CRT.</c>) first, ',' or ';';</item>
/// <item>2022-02 on: XLSX, one sheet, the 2016-06 columns, every number stored as text (".19").</item>
/// </list>
/// Numbers use '.' for decimals and no thousands separator in every file.
/// </summary>
public static partial class AncpiCadastreFile
{
    private const string Siruta = "SIRUTA";

    /// <summary>
    /// A UAT's registered area above this share of its own area (percent) is no area: it is withheld with its share. Pișchia
    /// has 509,826 ha registered in 12,361 ha. Up to twice the area the values are published as computed.
    /// </summary>
    public const double MaxShare = 200;

    /// <summary>A county's or the country's area and share are withheld when such UATs alone raise its share by this many points or more.</summary>
    public const double MaxShareRaised = 2;

    /// <summary>A CSV or XLSX resource (the series' only formats).</summary>
    public static bool IsTable(string url)
    {
        var path = url.Split('?')[0];
        return path.EndsWith(".csv", StringComparison.OrdinalIgnoreCase) || path.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    /// The month of a file from the date in its name: "ancpivolum201602.csv" (titled "la data de 01 Februarie 2016") →
    /// 2016-02, "ancpi_volum_202001.csv" → 2020-01, "20240201_volum_date_sgg_e3.xlsx" (listed as "Ianuarie 2024") → 2024-02.
    /// </summary>
    public static string? PeriodOfFile(string url)
    {
        var name = url.Split('?')[0];
        name = name[(name.LastIndexOf('/') + 1)..];
        var match = FileDateRegex().Match(name);
        return match.Success
            ? Periods.Monthly(int.Parse(match.Groups["year"].Value, CultureInfo.InvariantCulture), int.Parse(match.Groups["month"].Value, CultureInfo.InvariantCulture))
            : null;
    }

    /// <summary>The cells of an XLSX (first sheet) or a CSV (UTF-8 or Windows-1250, ',' or ';').</summary>
    public static AncpiCadastreTable ReadTable(byte[] bytes)
    {
        if (bytes.Length > 1 && bytes[0] == (byte)'P' && bytes[1] == (byte)'K')
        {
            return new AncpiCadastreTable(XlsxReader.ReadFirstSheet(bytes), "XLSX");
        }

        var text = AnofmUnemploymentBuilder.Decode(bytes);
        var firstLine = text.Split('\n', 2)[0];
        var delimiter = CsvReader.SniffDelimiter(firstLine);
        return new AncpiCadastreTable(CsvReader.Parse(text, delimiter), $"CSV '{delimiter}'");
    }

    /// <summary>
    /// Parses one month's table by its column names. Rows with an unreadable code, kind or number are left out and
    /// reported together; a table without the needed columns is reported and gives null.
    /// </summary>
    public static AncpiCadastreMonth? ParseMonth(AncpiCadastreTable table, string period, IssueLog issues)
    {
        var rows = table.Rows;
        var headerIndex = -1;
        for (var i = 0; i < Math.Min(rows.Count, 10) && headerIndex < 0; i++)
        {
            var keys = rows[i].Select(NameNormalizer.Key).ToArray();
            if (keys.Any(k => k.Contains(Siruta, StringComparison.Ordinal)) && keys.Contains("TIP PROPRIETATE"))
            {
                headerIndex = i;
            }
        }

        if (headerIndex < 0)
        {
            issues.Warning(IssueCodes.SourceSchemaChanged, $"No header row with SIRUTA and TIP_PROPRIETATE in the first 10 rows ({table.Format}); month skipped.", period);
            return null;
        }

        var header = rows[headerIndex].Select(NameNormalizer.Key).ToArray();
        int Column(string key) => Array.FindIndex(header, h => h == key);
        var siruta = Array.FindIndex(header, h => h.Contains(Siruta, StringComparison.Ordinal));
        var county = Column("JUDET");
        var name = Column("UAT");
        var kind = Column("TIP PROPRIETATE");
        var properties = Column("NUMAR IMOBILE TEREN");
        var area = Column("SUPRAFATA CADASTRATA HA");
        var uatArea = Column("SUPRAFATA UAT HA");
        var apartments = Column("NR APARTAMENTE");
        var required = new (string Name, int Index)[]
        {
            ("NUMAR_IMOBILE_TEREN", properties), ("SUPRAFATA_CADASTRATA_HA", area), ("SUPRAFATA_UAT_HA", uatArea), ("NR_APARTAMENTE", apartments),
        };
        var missing = required.Where(c => c.Index < 0).Select(c => c.Name).ToList();
        if (missing.Count > 0)
        {
            issues.Warning(IssueCodes.SourceSchemaChanged,
                $"Columns missing: {string.Join(", ", missing)} (header: {string.Join(" | ", rows[headerIndex])}); month skipped.", period);
            return null;
        }

        var layout = $"{table.Format}, columns {string.Join(", ", rows[headerIndex].Select(c => c.Trim()).Where(c => c.Length > 0))}";
        var parsed = new List<AncpiCadastreRow>();
        var invalid = new List<string>();
        for (var i = headerIndex + 1; i < rows.Count; i++)
        {
            var row = rows[i];
            if (row.All(string.IsNullOrWhiteSpace))
            {
                continue;
            }

            string Cell(int index) => index >= 0 && index < row.Length ? row[index].Trim() : "";
            var code = Cell(siruta);
            var kindKey = NameNormalizer.Key(Cell(kind));
            if (code.Length == 0 || !code.All(char.IsAsciiDigit) || kindKey is not ("INTRAVILAN" or "EXTRAVILAN")
                || !TryCount(Cell(properties), out var count) || !TryArea(Cell(area), out var registered)
                || !TryArea(Cell(uatArea), out var total) || !TryCount(Cell(apartments), out var flats))
            {
                invalid.Add($"row {i + 1} ({string.Join(", ", row.Select(c => c.Trim()))})");
                continue;
            }

            parsed.Add(new AncpiCadastreRow(code, Cell(county), Cell(name), kindKey == "INTRAVILAN", count, registered, total, flats));
        }

        if (invalid.Count > 0)
        {
            issues.Warning(IssueCodes.ValueInvalid,
                $"{invalid.Count} row(s) with an unreadable SIRUTA code, kind or number left out: {string.Join("; ", invalid.Take(5))}{(invalid.Count > 5 ? "; …" : "")}", period);
        }

        if (parsed.Count == 0)
        {
            issues.Warning(IssueCodes.SourceSchemaChanged, "No data row could be read; month skipped.", period);
            return null;
        }

        return new AncpiCadastreMonth(period, layout, parsed);
    }

    /// <summary>
    /// A month's rows as UAT figures. A code that is a UAT counts for it; a code that is a locality of the register (a
    /// Bucharest sector, an old village code) counts for its UAT (SIRSUP) unless that UAT also has a row of its own;
    /// rows of one code and kind are added up (a UAT repeated under a second county); everything unusual goes to
    /// <paramref name="log"/>.
    /// </summary>
    public static Dictionary<string, AncpiCadastreUat> ToUats(AncpiCadastreMonth month, GeographyReference geography, AncpiCadastreMatchLog log)
    {
        var codes = new List<(string Code, GeoEntity Uat, bool Direct, IReadOnlyList<AncpiCadastreRow> Rows)>();
        foreach (var group in month.Rows.GroupBy(r => r.Siruta, StringComparer.Ordinal))
        {
            var rows = group.ToList();
            var first = rows[0];
            foreach (var repeated in rows.GroupBy(r => r.Intravilan).Where(g => g.Count() > 1))
            {
                AncpiCadastreMatchLog.Add(log.Repeated, $"{group.Key} '{first.Name}' {(repeated.Key ? "intravilan" : "extravilan")} ({string.Join(", ", repeated.Select(r => r.County))})", month.Period);
            }

            if (rows.Select(r => r.Intravilan).Distinct().Count() == 1)
            {
                AncpiCadastreMatchLog.Add(log.OneKind, $"{group.Key} '{first.Name}': {(first.Intravilan ? "intravilan" : "extravilan")} row only", month.Period);
            }

            var direct = geography.Matcher.ByLocalCode(group.Key) is { Level: GeoLevels.Lau } uat ? uat : null;
            var parent = direct ?? geography.MunicipalityOf(group.Key);
            if (parent is null)
            {
                AncpiCadastreMatchLog.Add(log.Unknown, $"{group.Key} '{first.Name}' ({first.County})", month.Period);
                continue;
            }

            if (direct is null)
            {
                AncpiCadastreMatchLog.Add(log.Localities, $"{group.Key} '{first.Name}' → {parent.Id} ({parent.Name})", month.Period);
            }

            codes.Add((group.Key, parent, direct is not null, rows));
        }

        var result = new Dictionary<string, AncpiCadastreUat>(StringComparer.Ordinal);
        foreach (var byUat in codes.GroupBy(c => c.Uat.Id, StringComparer.Ordinal))
        {
            var parts = byUat.ToList();
            if (parts.Any(p => p.Direct) && parts.Any(p => !p.Direct))
            {
                AncpiCadastreMatchLog.Add(log.Conflicts, $"{byUat.Key}: rows under its own code and under locality code(s) {string.Join(", ", parts.Where(p => !p.Direct).Select(p => p.Code))}; the locality rows were left out", month.Period);
                parts = [.. parts.Where(p => p.Direct)];
            }

            var rows = parts.SelectMany(p => p.Rows).ToList();
            double? uatArea = 0;
            foreach (var part in parts)
            {
                var areas = part.Rows.Select(r => r.UatAreaHa).Distinct().ToList();
                if (areas.Count != 1)
                {
                    AncpiCadastreMatchLog.Add(log.Conflicts, string.Create(CultureInfo.InvariantCulture,
                        $"{part.Code}: its rows give different UAT areas ({string.Join(" / ", areas)} ha); no share for {byUat.Key}"), month.Period);
                    uatArea = null;
                    break;
                }

                uatArea += areas[0];
            }

            long? Sum(bool intravilan) => rows.Any(r => r.Intravilan == intravilan) ? rows.Where(r => r.Intravilan == intravilan).Sum(r => r.LandProperties) : null;
            result[byUat.Key] = new AncpiCadastreUat(
                rows.Sum(r => r.LandProperties), Sum(true), Sum(false), rows.Sum(r => r.RegisteredAreaHa), uatArea, rows.Sum(r => r.Apartments));
        }

        return result;
    }

    /// <summary>
    /// The month's observations: every UAT's, then each county's when all its UATs have a value (the share as a ratio of
    /// the summed areas), then the country's when every county has one. Counties left without a value are added to
    /// <paramref name="incomplete"/> ("RO121 (Alba)" → months). The registered area and its share are left out where they cannot be
    /// right (<see cref="MaxShare"/>, <see cref="MaxShareRaised"/>); <paramref name="withheld"/> collects those places and months.
    /// </summary>
    public static IEnumerable<Observation> Observations(
        string period, IReadOnlyDictionary<string, AncpiCadastreUat> uats, GeographyReference geography,
        SortedDictionary<string, SortedSet<string>> incomplete, SortedDictionary<string, SortedSet<string>>? withheld = null)
    {
        var result = new List<Observation>();
        foreach (var (id, uat) in uats.OrderBy(u => u.Key, StringComparer.Ordinal))
        {
            result.AddRange(Of(id, uat, uat.ImpossibleHa > 0));
        }

        var members = geography.AtLevel(GeoLevels.Lau).GroupBy(u => u.ParentId ?? "").ToDictionary(g => g.Key, g => g.ToList(), StringComparer.Ordinal);
        var counties = new List<AncpiCadastreUat>();
        var impossible = 0.0;
        var all = geography.AtLevel(GeoLevels.Nuts3).OrderBy(c => c.Id, StringComparer.Ordinal).ToList();
        foreach (var county in all)
        {
            var values = members.GetValueOrDefault(county.Id, []).Select(u => uats.GetValueOrDefault(u.Id)).ToList();
            if (values.Count == 0 || values.Any(v => v is null))
            {
                var key = $"{county.Id} ({county.Name})";
                (incomplete.TryGetValue(key, out var set) ? set : incomplete[key] = new(StringComparer.Ordinal)).Add(period);
                continue;
            }

            var sum = Add(values!);
            counties.Add(sum);
            var above = values.Sum(v => v!.ImpossibleHa);
            impossible += above;
            result.AddRange(Of(county.Id, sum, Raises(above, sum)));
        }

        if (counties.Count == all.Count && all.Count > 0)
        {
            var sum = Add(counties);
            result.AddRange(Of(geography.CountryCode, sum, Raises(impossible, sum)));
        }

        return result;

        static bool Raises(double hectares, AncpiCadastreUat sum) => hectares > 0 && sum.UatAreaHa is { } area && hectares / area * 100 >= MaxShareRaised;

        IEnumerable<Observation> Of(string geoId, AncpiCadastreUat u, bool withholdArea)
        {
            if (withholdArea && withheld is not null)
            {
                AncpiCadastreMatchLog.Add(withheld, $"{geoId} ({geography.Matcher.ById(geoId)?.Name})", period);
            }

            yield return new Observation(AncpiCadastreBuilder.Properties.Id, geoId, period, u.Properties);
            if (u.Intravilan is { } intravilan)
            {
                yield return new Observation(AncpiCadastreBuilder.PropertiesIntravilan.Id, geoId, period, intravilan);
            }

            if (u.Extravilan is { } extravilan)
            {
                yield return new Observation(AncpiCadastreBuilder.PropertiesExtravilan.Id, geoId, period, extravilan);
            }

            if (!withholdArea)
            {
                yield return new Observation(AncpiCadastreBuilder.Area.Id, geoId, period, Math.Round(u.AreaHa, 2, MidpointRounding.AwayFromZero));
            }

            yield return new Observation(AncpiCadastreBuilder.Apartments.Id, geoId, period, u.Apartments);
            if (!withholdArea && u.ShareOfUat is { } share)
            {
                yield return new Observation(AncpiCadastreBuilder.Share.Id, geoId, period, share);
            }
        }
    }

    /// <summary>The sum of several places' figures; a part is null as soon as one place lacks it.</summary>
    public static AncpiCadastreUat Add(IReadOnlyList<AncpiCadastreUat> parts) => new(
        parts.Sum(p => p.Properties),
        parts.All(p => p.Intravilan is not null) ? parts.Sum(p => p.Intravilan!.Value) : null,
        parts.All(p => p.Extravilan is not null) ? parts.Sum(p => p.Extravilan!.Value) : null,
        parts.Sum(p => p.AreaHa),
        parts.All(p => p.UatAreaHa is not null) ? parts.Sum(p => p.UatAreaHa!.Value) : null,
        parts.Sum(p => p.Apartments));

    private static bool TryCount(string text, out long value) =>
        long.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out value);

    private static bool TryArea(string text, out double value) =>
        Numbers.TryParseFinite(text, NumberStyles.AllowDecimalPoint, out value);

    [GeneratedRegex("(?<![0-9])(?<year>20[0-9]{2})(?<month>0[1-9]|1[0-2])(?:01)?(?![0-9])", RegexOptions.CultureInvariant)]
    private static partial Regex FileDateRegex();
}

/// <summary>What <see cref="AncpiCadastreFile.ToUats"/> met across the months, reported once per kind at the end.</summary>
public sealed class AncpiCadastreMatchLog
{
    public SortedDictionary<string, SortedSet<string>> Unknown { get; } = new(StringComparer.Ordinal);

    public SortedDictionary<string, SortedSet<string>> Localities { get; } = new(StringComparer.Ordinal);

    public SortedDictionary<string, SortedSet<string>> Repeated { get; } = new(StringComparer.Ordinal);

    public SortedDictionary<string, SortedSet<string>> OneKind { get; } = new(StringComparer.Ordinal);

    public SortedDictionary<string, SortedSet<string>> Conflicts { get; } = new(StringComparer.Ordinal);

    public static void Add(SortedDictionary<string, SortedSet<string>> kind, string what, string period)
    {
        ArgumentNullException.ThrowIfNull(kind);
        (kind.TryGetValue(what, out var set) ? set : kind[what] = new(StringComparer.Ordinal)).Add(period);
    }

    /// <summary>Reports each kind once, with the months (of <paramref name="periods"/>) it was seen in.</summary>
    public void Report(IssueLog issues, IReadOnlyCollection<string> periods)
    {
        ArgumentNullException.ThrowIfNull(issues);
        var kept = periods.ToHashSet(StringComparer.Ordinal);
        string List(SortedDictionary<string, SortedSet<string>> kind) => string.Join("; ", kind
            .Select(k => (k.Key, Months: k.Value.Where(kept.Contains).ToList()))
            .Where(k => k.Months.Count > 0)
            .Select(k => $"{k.Key}: {AnofmUnemploymentBuilder.MonthRanges(k.Months)}"));

        void Emit(SortedDictionary<string, SortedSet<string>> kind, bool warning, string intro)
        {
            var list = List(kind);
            if (list.Length == 0)
            {
                return;
            }

            if (warning)
            {
                issues.Warning(intro.StartsWith("SIRUTA", StringComparison.Ordinal) ? IssueCodes.GeoUnmatched : IssueCodes.DuplicateObservation, $"{intro}: {list}.");
            }
            else
            {
                issues.Info(IssueCodes.GeoFuzzyMatch, $"{intro}: {list}.");
            }
        }

        Emit(Unknown, true, "SIRUTA codes that are neither a UAT nor a locality of the register (rows left out)");
        Emit(Conflicts, true, "Rows that could not be added up");
        Emit(Localities, false, "Rows under a locality's SIRUTA code, counted in its UAT");
        Emit(Repeated, false, "A code's row repeated under a second county, rows added up");
        Emit(OneKind, false, "Codes with one row only (no row of the other kind; the totals add up the row given)");
    }
}
