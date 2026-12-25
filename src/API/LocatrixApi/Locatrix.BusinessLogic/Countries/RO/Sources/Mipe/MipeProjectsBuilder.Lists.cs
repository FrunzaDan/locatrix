using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mipe;

/// <summary>Reading the list files: choosing the latest file of each programme, cut-off dates and the XLSX rows.</summary>
public sealed partial class MipeProjectsBuilder
{
    /// <summary>A cut-off date as the list names it: the text ("2025-08-31") and its year-month period ("2025-08").</summary>
    public sealed record CutOff(string Text, string Period);

    private sealed record Pick(string Url, CutOff CutOff, string Modified);

    public sealed record ProgrammeFile(string Programme, CutOff CutOff, string Url, ProgrammeSheet Sheet);

    /// <summary>
    /// One project row of a list. <paramref name="Beneficiary"/> (with the partners, where the list names them) and
    /// <paramref name="BeneficiaryType"/> are read only to keep a title that names a beneficiary out of the records
    /// (<see cref="ShownTitle"/>, <see cref="IsCompany"/>); they are never published. <paramref name="National"/> is the national
    /// budget's part of the contract, null when the list has no such column. <paramref name="Own"/> is the beneficiary's own
    /// contribution, read only to explain payments above the contract (<see cref="ReportPaidAboveContract"/>).
    /// </summary>
    public sealed record ProjectRow(string Smis, string County, string Locality, double EuFunds, double Paid,
        string Title = "", string Beneficiary = "", string Status = "", string Start = "", string End = "", string BeneficiaryType = "", double? National = null, double Own = 0);

    /// <summary>One list read: its data rows (all rows with a SMIS code), whether it has a locality column, and the file's own cut-off line.</summary>
    public sealed record ProgrammeSheet(IReadOnlyList<ProjectRow> Rows, bool HasLocality, string? Header, int NonDataRows);

    [GeneratedRegex(@"(?<d>\d{1,2})[\.\s-]+(?<m>\d{1,2})[\.\s-]+(?<y>\d{4})", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex NumericDate();

    [GeneratedRegex(@"(?:(?<d>\d{1,2})[\s-]*)?(?<m>ianuarie|februarie|martie|aprilie|mai|iunie|iulie|august|septembrie|octombrie|noiembrie|decembrie|dececembrie)[\s-]*(?<y>\d{4})", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.NonBacktracking)]
    private static partial Regex NamedDate();

    private static readonly string[] MonthPrefixes = ["ian", "feb", "mar", "apr", "mai", "iun", "iul", "aug", "sep", "oct", "noi", "dec"];

    /// <summary>The cut-off date named in a resource's name or file name ("la 30 iunie 2018", "31.12.2018", "31-august-2025", "februarie 2023"), or null.</summary>
    public static CutOff? ParseCutOff(string text)
    {
        var named = NamedDate().Match(text);
        if (named.Success)
        {
            var month = Array.IndexOf(MonthPrefixes, named.Groups["m"].Value[..3].ToLowerInvariant()) + 1;
            var day = named.Groups["d"].Success ? int.Parse(named.Groups["d"].Value, CultureInfo.InvariantCulture) : 0;
            return Make(int.Parse(named.Groups["y"].Value, CultureInfo.InvariantCulture), month, day);
        }

        var numeric = NumericDate().Match(text);
        return numeric.Success
            ? Make(int.Parse(numeric.Groups["y"].Value, CultureInfo.InvariantCulture), int.Parse(numeric.Groups["m"].Value, CultureInfo.InvariantCulture), int.Parse(numeric.Groups["d"].Value, CultureInfo.InvariantCulture))
            : null;

        static CutOff? Make(int year, int month, int day) =>
            month is >= 1 and <= 12
                ? new CutOff(day > 0 ? string.Create(CultureInfo.InvariantCulture, $"{year:0000}-{month:00}-{day:00}") : string.Create(CultureInfo.InvariantCulture, $"{year:0000}-{month:00}"), string.Create(CultureInfo.InvariantCulture, $"{year:0000}-{month:00}"))
                : null;
    }

    /// <summary>The programme a resource belongs to, from the first word of its name ("POIM – Lista …"), or null.</summary>
    public static string? ProgrammeOf(string? name)
    {
        var first = (name ?? "").Trim().Split([' ', '-', '–', ' '], 2, StringSplitOptions.RemoveEmptyEntries).FirstOrDefault()?.ToUpperInvariant();
        return first is not null && Programmes.Contains(first) ? first : null;
    }

    /// <summary>The latest cut-off file of each programme (ties: the later modification). Resources that name no programme or no date are reported.</summary>
    public static Dictionary<string, (string Url, CutOff CutOff)> ChooseFiles(IReadOnlyList<CkanResource> resources, IssueLog issues)
    {
        var best = new Dictionary<string, Pick>(StringComparer.Ordinal);
        var skipped = new List<string>();
        foreach (var resource in resources)
        {
            if (string.IsNullOrWhiteSpace(resource.Url) || !Path.GetExtension(Uri.UnescapeDataString(resource.Url)).Equals(".xlsx", StringComparison.OrdinalIgnoreCase))
            {
                skipped.Add($"'{resource.Name}' has no .xlsx file");
                continue;
            }

            var fileName = Uri.UnescapeDataString(resource.Url[(resource.Url.LastIndexOf('/') + 1)..]);
            var programme = ProgrammeOf(resource.Name) ?? ProgrammeOf(fileName);
            var cutOff = ParseCutOff(resource.Name ?? "") ?? ParseCutOff(fileName);
            if (programme is null || cutOff is null)
            {
                skipped.Add($"'{resource.Name}' ({fileName}) names no programme or no cut-off date");
                continue;
            }

            var pick = new Pick(resource.Url, cutOff, resource.LastModified ?? "");
            if (!best.TryGetValue(programme, out var current)
                || string.CompareOrdinal(cutOff.Text, current.CutOff.Text) > 0
                || (cutOff.Text == current.CutOff.Text && string.CompareOrdinal(pick.Modified, current.Modified) > 0))
            {
                best[programme] = pick;
            }
        }

        if (skipped.Count > 0)
        {
            issues.Info("source.resources_skipped", $"{skipped.Count} resources of the package are not used: {string.Join("; ", skipped)}.", PackageName);
        }

        return best.ToDictionary(p => p.Key, p => (p.Value.Url, p.Value.CutOff), StringComparer.Ordinal);
    }

    private static bool IsNumber(string cell, out double value) =>
        Numbers.TryParseFinite(cell.Trim(), out value);

    /// <summary>
    /// Reads the data sheet of a list: the sheet whose Romanian header row has a "Județ" column. Columns are found by their
    /// header text because the layout differs between programmes: SMIS code, county, locality (none in POIM), the first
    /// "Valoarea eligibilă" column (the EU funds) and the payments column (EU funds paid, the next column the national
    /// contribution paid); for the records behind the counts (ADR-0083) also the title, status, start and end dates, and the
    /// beneficiary, partners and beneficiary type (read only to keep beneficiaries out of the records). A data row has a SMIS
    /// code of 4 digits or more; header, numbering and "total" rows are not data. Public for tests.
    /// </summary>
    public static ProgrammeSheet ReadWorkbook(string programme, byte[] workbook, IssueLog issues)
    {
        foreach (var sheet in XlsReader.ReadSheets(workbook))
        {
            if (ReadRows(programme, sheet.Rows, issues) is { } read)
            {
                return read;
            }
        }

        throw new InvalidDataException($"{programme}: no sheet has a Romanian header row with a 'Județ' column.");
    }

    /// <summary>Reads the rows of one sheet, or null when it has no header row. Public for tests.</summary>
    public static ProgrammeSheet? ReadRows(string programme, IReadOnlyList<string[]> rows, IssueLog issues)
    {
        var headerAt = -1;
        for (var i = 0; i < Math.Min(rows.Count, 25) && headerAt < 0; i++)
        {
            if (rows[i].Any(c => NameNormalizer.Key(c).StartsWith("JUDET", StringComparison.Ordinal)))
            {
                headerAt = i;
            }
        }

        if (headerAt < 0)
        {
            return null;
        }

        var keys = rows[headerAt].Select(c => NameNormalizer.Key(c)).ToArray();
        int Find(Func<string, bool> test) => Array.FindIndex(keys, k => k.Length > 0 && test(k));
        var county = Find(k => k.StartsWith("JUDET", StringComparison.Ordinal));
        var locality = Find(k => k.StartsWith("LOCALITATE", StringComparison.Ordinal));
        var smis = Find(k => k.Contains("SMIS", StringComparison.Ordinal));
        var eu = Find(k => k.StartsWith("VALOAREA ELIGIBIL", StringComparison.Ordinal));
        var paid = Find(k => k.StartsWith("PLATI", StringComparison.Ordinal));
        var title = Find(k => k.StartsWith("TITLU PROIECT", StringComparison.Ordinal));
        var beneficiary = Find(k => k.StartsWith("DENUMIRE BENEFICIAR", StringComparison.Ordinal));
        var partners = Find(k => k.StartsWith("DENUMIRE PARTENERI", StringComparison.Ordinal));
        var status = Find(k => k.StartsWith("STADIU", StringComparison.Ordinal));
        var start = Find(k => k.StartsWith("DATA DE INCEPERE", StringComparison.Ordinal));
        var end = Find(k => k.StartsWith("DATA DE FINALIZARE", StringComparison.Ordinal));
        var type = Find(k => k.StartsWith("TIP BENEFICIAR", StringComparison.Ordinal));
        if (smis < 0 || eu < 0 || paid < 0)
        {
            throw new InvalidDataException($"{programme}: the header row lacks a SMIS code, 'Valoarea eligibilă' or 'Plăți' column.");
        }

        // The national part's heading is one or two rows lower, among those of the eligible value ("Buget național"; POIM: "Contribuția națională").
        int FindPart(params string[] headings) => rows.Skip(headerAt + 1).Take(2)
            .Select(r => Array.FindIndex(r, c => NameNormalizer.Key(c) is var k && headings.Any(h => k.StartsWith(h, StringComparison.Ordinal))))
            .FirstOrDefault(c => c > eu && c < paid, -1);
        var national = FindPart("BUGET NATIONAL", "CONTRIBUTIA NATIONALA");
        var own = FindPart("CONTRIBUTIA PROPRIE");
        var header = rows.Take(headerAt).SelectMany(r => r).Select(c => c.Trim()).FirstOrDefault(c => c.StartsWith("Raportare cut-off", StringComparison.OrdinalIgnoreCase));
        var parsedHeader = header is null ? null : ParseCutOff(header)?.Text;
        var data = new List<ProjectRow>();
        var nonData = 0;
        for (var i = headerAt + 1; i < rows.Count; i++)
        {
            var cells = rows[i];
            string Cell(int c) => c >= 0 && c < cells.Length ? cells[c].Trim() : "";
            var code = Cell(smis);
            if (code.Length < 4 || !code.All(char.IsAsciiDigit))
            {
                nonData += cells.Any(c => c.Trim().Length > 0) ? 1 : 0;
                continue;
            }

            var euFunds = IsNumber(Cell(eu), out var e) ? e : 0;
            var payments = (IsNumber(Cell(paid), out var p1) ? p1 : 0) + (IsNumber(Cell(paid + 1), out var p2) ? p2 : 0);
            if (!IsNumber(Cell(eu), out _))
            {
                issues.Warning(IssueCodes.ValueInvalid, $"{programme}: project {code} has no EU funds value ('{Cell(eu)}'); counted with 0 lei.", code);
            }

            foreach (var column in new[] { paid, paid + 1 }.Where(c => Numbers.IsNonFinite(Cell(c))))
            {
                issues.Warning(IssueCodes.ValueInvalid, $"{programme}: project {code} has a payment value that is not a number ('{Cell(column)}'); counted with 0 lei.", code);
            }

            var beneficiaries = partners >= 0 && Cell(partners).Length > 0 ? $"{Cell(beneficiary)}; {Cell(partners)}" : Cell(beneficiary);
            data.Add(new ProjectRow(code, Cell(county), Cell(locality), euFunds, payments, Cell(title), beneficiaries, Cell(status), Cell(start), Cell(end), Cell(type),
                national < 0 ? null : IsNumber(Cell(national), out var n) ? n : 0, IsNumber(Cell(own), out var o) ? o : 0));
        }

        return new ProgrammeSheet(data, locality >= 0, parsedHeader, nonData);
    }

    /// <summary>
    /// Reports a list's projects whose payments (EU funds and national contribution) are more than was contracted for them
    /// from the same two sources, with their sums and the largest, and how many are within the contract once the beneficiary's
    /// own contribution is added: POIM lists the share of many public beneficiaries as their own when contracted and as national
    /// when paid (164 of 166 projects, 2025-08-31). For the others (POR: over 400) the list does not say why. The Ministry's
    /// figures are published as given. Each SMIS code counts once, as in the values.
    /// </summary>
    public static void ReportPaidAboveContract(ProgrammeFile file, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(file);
        ArgumentNullException.ThrowIfNull(issues);
        var projects = file.Sheet.Rows.DistinctBy(r => r.Smis, StringComparer.Ordinal).ToList();
        if (projects.Count > 0 && projects.TrueForAll(r => r.National is null))
        {
            issues.Info("eu_projects.national_part_missing", $"{file.Programme}: the list has no column for the national part of the contracts, so payments are not compared with them and the places of its projects have no contracted EU and national money.", file.Url);
            return;
        }

        static double Contracted(ProjectRow row) => row.EuFunds + (row.National ?? 0);
        // A thousandth and one leu: payments and contracts are rounded differently.
        var above = projects.Where(r => r.Paid > (Contracted(r) * 1.001) + 1).OrderByDescending(r => r.Paid - Contracted(r)).ToList();
        if (above.Count == 0)
        {
            return;
        }

        var largest = above.Take(5).Select(r => string.Create(CultureInfo.InvariantCulture, $"{r.Smis} ({r.Paid:N0} lei paid, {Contracted(r):N0} contracted)"));
        issues.Warning("eu_projects.paid_above_contract",
            string.Create(CultureInfo.InvariantCulture, $"{file.Programme}: {above.Count:N0} projects have payments (EU funds and national contribution) above the EU funds and national budget contracted for them, {above.Count(r => r.Paid > Contracted(r) * 10):N0} of them over 10 times: {above.Sum(r => r.Paid):N0} lei paid, {above.Sum(Contracted):N0} contracted. With the beneficiary's own contribution added to the contract, {above.Count(r => r.Paid <= ((Contracted(r) + r.Own) * 1.001) + 1):N0} of them are within it. Published as the list gives them. Largest: ")
            + string.Join("; ", largest) + ".",
            file.Url);
    }
}
