using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using ExcelDataReader;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.BusinessLogic.Text;

namespace Locatrix.BusinessLogic.Datasets;

/// <summary>How a SEAP contract row was concluded ("Încheiat prin" / "MODALITATE_CONTRACTARE").</summary>
public enum SeapContractKind
{
    /// <summary>"Fara acord cadru": a contract on its own.</summary>
    Contract,

    /// <summary>"Cu acord cadru": a framework agreement; its value is a ceiling, not a contract.</summary>
    FrameworkAgreement,

    /// <summary>"Cu acord cadru subsecvent": a contract under a framework agreement.</summary>
    Subsequent,

    /// <summary>Another or an empty value.</summary>
    Unknown,
}

/// <summary>
/// One contract row of a SEAP "Contracte" file, the fields Locatrix reads: the contracting authority's CUI and name, the
/// award notice, the contract number and date (text as the file writes it), the value in RON, how it was concluded and
/// whether the notice is a concession's. Winners are never read (they may be people).
/// </summary>
public sealed record SeapContractRow(
    string Cui, string Authority, string Notice, string Number, string DateText, double? Value, SeapContractKind Kind, bool Concession);

/// <summary>The columns of a SEAP contracts file, found by header name (the files of 2022–2026 use four layouts).</summary>
public sealed record SeapColumns(int Cui, int Authority, int NoticeType, int Notice, int Number, int Date, int Value, int Kind);

/// <summary>
/// Reads SEAP's quarterly "Contracte" files (data.gov.ro <c>achizitii-publice-YYYY</c>) whatever their format (XLS,
/// XLSX, ODS, CSV with ',' or '|'), row by row (ADR-0049), and parses their cells. The layouts seen 2022–2026 name
/// the same fields differently ("CUI autoritate contractanta", "AUTORITATE_CONTRACTANTA_CUI", "CUI_AC", "CUI", "CUI
/// autoritate conractanta"; "Valoare contract (RON)", "Valoare atribuita (RON)") and some start with a title row; dates
/// are Excel serials, "MM/dd/yyyy", "M/d/yyyy h:mm:ss AM" or (2026 T2, ODS) "dd/MM/yyyy"; CSV values may carry ','
/// thousands separators ("417,185").
/// </summary>
public static partial class SeapContractsReader
{
    private static readonly string[] CuiHeaders = ["CUI AUTORITATE CONTRACTANTA", "CUI AUTORITATE CONRACTANTA", "AUTORITATE CONTRACTANTA CUI", "CUI AC", "CUI"];
    private static readonly string[] AuthorityHeaders = ["AUTORITATE CONTRACTANTA", "DENUMIRE AC"];
    private static readonly string[] NoticeTypeHeaders = ["TIP ANUNT"];
    private static readonly string[] NoticeHeaders = ["NUMAR ANUNT ATRIBUIRE"];
    private static readonly string[] NumberHeaders = ["NUMAR CONTRACT"];
    private static readonly string[] DateHeaders = ["DATA CONTRACT", "DATA PUBLICARE CONTRACT"];
    private static readonly string[] ValueHeaders = ["VALOARE CONTRACT RON", "VALOARE ATRIBUITA RON", "VALOARE CONTRACT"];
    private static readonly string[] KindHeaders = ["INCHEIAT PRIN", "INCHEIAR PRIN", "MODALITATE CONTRACTARE"];

    /// <summary>The quarter a resource's name or file names ("Contracte 2022 - T1", "TII", "T III", "t_iv", "t2") or null.</summary>
    public static int? Quarter(string text)
    {
        ArgumentNullException.ThrowIfNull(text);
        var m = QuarterRegex().Match(text.ToUpperInvariant().Replace('_', ' ').Replace('-', ' '));
        return !m.Success ? null : m.Groups["q"].Value switch
        {
            "I" or "1" => 1,
            "II" or "2" => 2,
            "III" or "3" => 3,
            "IV" or "4" => 4,
            _ => null,
        };
    }

    /// <summary>True for a contracts file of a package (not direct purchases, notices or "Date din modificare contract").</summary>
    public static bool IsContractsFile(CkanResource resource)
    {
        ArgumentNullException.ThrowIfNull(resource);
        var text = NameNormalizer.Key((resource.Name ?? "") + " " + Path.GetFileName(Uri.UnescapeDataString(resource.Url)));
        return text.Contains("CONTRACT", StringComparison.Ordinal) && !text.Contains("MODIFICARE", StringComparison.Ordinal);
    }

    /// <summary>
    /// The contracts file of each quarter of a package: by quarter, the first of CSV, XLSX, ODS, XLS (then by URL), so a
    /// quarter published twice (2024 T1 and T2: the same file twice; 2023 T3 and T4: CSV and XLS) is read once.
    /// </summary>
    public static IReadOnlyList<(int Quarter, CkanResource Resource)> ContractFiles(CkanPackage package)
    {
        ArgumentNullException.ThrowIfNull(package);
        static int Rank(string url) => Path.GetExtension(Uri.UnescapeDataString(url)).ToLowerInvariant() switch
        {
            ".csv" => 0,
            ".xlsx" => 1,
            ".ods" => 2,
            ".xls" => 3,
            _ => 9,
        };

        return package.Resources.Where(IsContractsFile)
            .Select(r => (Quarter: Quarter(r.Name ?? "") ?? Quarter(Path.GetFileName(Uri.UnescapeDataString(r.Url))), Resource: r))
            .Where(r => r.Quarter is not null)
            .GroupBy(r => r.Quarter!.Value)
            .OrderBy(g => g.Key)
            .Select(g => (g.Key, g.OrderBy(r => Rank(r.Resource.Url)).ThenBy(r => r.Resource.Url, StringComparer.Ordinal).First().Resource))
            .ToList();
    }

    /// <summary>The columns named in a header row, or null when it is not the header (a required field is missing).</summary>
    public static SeapColumns? FindColumns(string[] header)
    {
        ArgumentNullException.ThrowIfNull(header);
        var keys = header.Select(NameNormalizer.Key).ToArray();
        int Find(string[] names) => names.Select(n => Array.IndexOf(keys, n)).Where(i => i >= 0).DefaultIfEmpty(-1).First();
        var cols = new SeapColumns(Find(CuiHeaders), Find(AuthorityHeaders), Find(NoticeTypeHeaders), Find(NoticeHeaders),
            Find(NumberHeaders), Find(DateHeaders), Find(ValueHeaders), Find(KindHeaders));
        return cols.Cui < 0 || cols.Notice < 0 || cols.Number < 0 || cols.Date < 0 || cols.Value < 0 || cols.Kind < 0 ? null : cols;
    }

    /// <summary>One data row; null for a repeated header row. Public for tests.</summary>
    public static SeapContractRow? ReadRow(SeapColumns cols, string[] cells)
    {
        ArgumentNullException.ThrowIfNull(cols);
        ArgumentNullException.ThrowIfNull(cells);
        string Cell(int i) => i >= 0 && i < cells.Length ? cells[i].Trim() : "";
        var cui = Cell(cols.Cui);
        if (CuiHeaders.Contains(NameNormalizer.Key(cui), StringComparer.Ordinal))
        {
            return null;
        }

        return new SeapContractRow(Sources.MfPublicEntities.NormaliseCui(cui), Cell(cols.Authority), Cell(cols.Notice).ToUpperInvariant(),
            Cell(cols.Number), Cell(cols.Date), ParseValue(Cell(cols.Value)), ParseKind(Cell(cols.Kind)),
            NameNormalizer.Key(Cell(cols.NoticeType)).Contains("CONCESIUN", StringComparison.Ordinal));
    }

    public static SeapContractKind ParseKind(string text)
    {
        var key = NameNormalizer.Key(text);
        return key switch
        {
            "FARA ACORD CADRU" => SeapContractKind.Contract,
            "CU ACORD CADRU" => SeapContractKind.FrameworkAgreement,
            "CU ACORD CADRU SUBSECVENT" or "CONTRACT SUBSECVENT" => SeapContractKind.Subsequent,
            _ => SeapContractKind.Unknown,
        };
    }

    /// <summary>
    /// A value in RON: "143472", "242358973.61", "417,185" (',' as thousands separator: groups of three), "1.234,5";
    /// null for an empty or unreadable cell.
    /// </summary>
    public static double? ParseValue(string text)
    {
        ArgumentNullException.ThrowIfNull(text);
        var t = text.Trim().Replace(" ", "", StringComparison.Ordinal);
        if (t.Length == 0)
        {
            return null;
        }

        if (t.Contains(',', StringComparison.Ordinal))
        {
            var lastComma = t.LastIndexOf(',');
            var lastDot = t.LastIndexOf('.');
            if (lastDot > lastComma)
            {
                t = t.Replace(",", "", StringComparison.Ordinal);
            }
            else if (lastDot < 0 && ThousandsRegex().IsMatch(t))
            {
                t = t.Replace(",", "", StringComparison.Ordinal);
            }
            else
            {
                t = t.Replace(".", "", StringComparison.Ordinal).Replace(',', '.');
            }
        }

        return double.TryParse(t, NumberStyles.Float, CultureInfo.InvariantCulture, out var v) && double.IsFinite(v) ? v : null;
    }

    /// <summary>Which part of a slash date is the day: the files are month first except one (2026 T2, day first).</summary>
    public enum SlashOrder
    {
        MonthFirst,
        DayFirst,
    }

    /// <summary>
    /// The order of a file's slash dates from its texts: day first when some first part is over 12 and no second part
    /// is; month first otherwise. Null when both happen (the dates cannot be read).
    /// </summary>
    public static SlashOrder? OrderOf(IEnumerable<string> dates)
    {
        ArgumentNullException.ThrowIfNull(dates);
        bool dayFirst = false, monthFirst = false;
        foreach (var d in dates)
        {
            var m = SlashDateRegex().Match(d);
            if (!m.Success)
            {
                continue;
            }

            dayFirst |= int.Parse(m.Groups["a"].Value, CultureInfo.InvariantCulture) > 12;
            monthFirst |= int.Parse(m.Groups["b"].Value, CultureInfo.InvariantCulture) > 12;
        }

        return dayFirst && monthFirst ? null : dayFirst ? SlashOrder.DayFirst : SlashOrder.MonthFirst;
    }

    /// <summary>A contract date: ISO, an Excel serial day, "a/b/yyyy[ time]" in <paramref name="order"/>, or "dd.MM.yyyy".</summary>
    public static DateOnly? ParseDate(string text, SlashOrder order)
    {
        ArgumentNullException.ThrowIfNull(text);
        var t = text.Trim();
        if (t.Length == 0)
        {
            return null;
        }

        if (IsoDateRegex().Match(t) is { Success: true } iso)
        {
            return Date(iso.Groups["y"].Value, iso.Groups["m"].Value, iso.Groups["d"].Value);
        }

        if (SlashDateRegex().Match(t) is { Success: true } slash)
        {
            var (a, b) = (slash.Groups["a"].Value, slash.Groups["b"].Value);
            return order == SlashOrder.MonthFirst ? Date(slash.Groups["y"].Value, a, b) : Date(slash.Groups["y"].Value, b, a);
        }

        if (DotDateRegex().Match(t) is { Success: true } dot)
        {
            return Date(dot.Groups["y"].Value, dot.Groups["m"].Value, dot.Groups["d"].Value);
        }

        if (double.TryParse(t, NumberStyles.Float, CultureInfo.InvariantCulture, out var serial) && serial is > 20000 and < 80000)
        {
            return DateOnly.FromDateTime(new DateTime(1899, 12, 30, 0, 0, 0, DateTimeKind.Unspecified).AddDays(Math.Floor(serial)));
        }

        return null;
    }

    /// <summary>The kind of file at <paramref name="path"/>, from its first bytes (extensions on data.gov.ro lie: an ".xlsx" ODS).</summary>
    public static string Sniff(string path)
    {
        Span<byte> head = stackalloc byte[8];
        using (var stream = File.OpenRead(path))
        {
            head = head[..stream.Read(head)];
        }

        if (head.Length >= 4 && head[0] == 0xD0 && head[1] == 0xCF && head[2] == 0x11 && head[3] == 0xE0)
        {
            return "xls";
        }

        if (head.Length >= 2 && head[0] == (byte)'P' && head[1] == (byte)'K')
        {
            return OdsReader.IsOds(path) ? "ods" : "xlsx";
        }

        return "csv";
    }

    /// <summary>The rows of the file at <paramref name="path"/>, streamed (every sheet of a workbook, in order).</summary>
    public static IEnumerable<string[]> StreamRows(string path)
    {
        return Sniff(path) switch
        {
            "xls" => StreamXls(path),
            "ods" => OdsReader.StreamRows(path),
            "xlsx" => StreamXlsxSheets(path),
            _ => StreamCsv(path),
        };
    }

    private static IEnumerable<string[]> StreamXlsxSheets(string path)
    {
        var sheets = XlsxReader.SheetCount(path);
        for (var i = 0; i < sheets; i++)
        {
            foreach (var row in XlsxReader.StreamRows(path, i))
            {
                yield return row;
            }
        }
    }

    private static IEnumerable<string[]> StreamCsv(string path)
    {
        using var reader = new StreamReader(path, new UTF8Encoding(false, false), detectEncodingFromByteOrderMarks: true);
        var first = reader.ReadLine();
        if (first is null)
        {
            yield break;
        }

        var delimiter = first.Count(c => c == '|') > first.Count(c => c == ',') ? '|' : ',';
        foreach (var record in CsvReader.Stream(new StringReader(first), delimiter))
        {
            yield return record.Fields;
        }

        foreach (var record in CsvReader.Stream(reader, delimiter))
        {
            yield return record.Fields;
        }
    }

    private static IEnumerable<string[]> StreamXls(string path)
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        using var stream = File.OpenRead(path);
        using var reader = ExcelReaderFactory.CreateReader(stream);
        do
        {
            while (reader.Read())
            {
                var cells = new string[reader.FieldCount];
                for (var i = 0; i < cells.Length; i++)
                {
                    cells[i] = reader.GetValue(i) switch
                    {
                        null => "",
                        DateTime d => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                        double d => d.ToString("R", CultureInfo.InvariantCulture),
                        IFormattable f => f.ToString(null, CultureInfo.InvariantCulture),
                        var v => v.ToString() ?? "",
                    };
                }

                yield return cells;
            }
        }
        while (reader.NextResult());
    }

    private static DateOnly? Date(string y, string m, string d) =>
        int.TryParse(y, CultureInfo.InvariantCulture, out var year) && int.TryParse(m, CultureInfo.InvariantCulture, out var month)
        && int.TryParse(d, CultureInfo.InvariantCulture, out var day) && month is >= 1 and <= 12 && day >= 1
        && day <= DateTime.DaysInMonth(year, month)
            ? new DateOnly(year, month, day)
            : null;

    [GeneratedRegex(@"(^|\s)T\s?(?<q>IV|III|II|I|[1-4])(\s|$)", RegexOptions.CultureInvariant)]
    private static partial Regex QuarterRegex();

    [GeneratedRegex(@"^\d{1,3}(,\d{3})+$", RegexOptions.CultureInvariant)]
    private static partial Regex ThousandsRegex();

    [GeneratedRegex(@"^(?<a>\d{1,2})/(?<b>\d{1,2})/(?<y>\d{4})", RegexOptions.CultureInvariant)]
    private static partial Regex SlashDateRegex();

    [GeneratedRegex(@"^(?<y>\d{4})-(?<m>\d{2})-(?<d>\d{2})", RegexOptions.CultureInvariant)]
    private static partial Regex IsoDateRegex();

    [GeneratedRegex(@"^(?<d>\d{1,2})\.(?<m>\d{1,2})\.(?<y>\d{4})", RegexOptions.CultureInvariant)]
    private static partial Regex DotDateRegex();
}
