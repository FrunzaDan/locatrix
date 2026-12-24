using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;

/// <summary>One payment file to read: its package, resource, source and the month it is for.</summary>
public sealed record MdlpaPaymentFile(CkanPackage Package, CkanResource Resource, SourceInfo Source, int Year, int Month);

/// <summary>
/// Payments MDLPA made under one programme, per UAT (and county council) and calendar year, from its payment lists on
/// data.gov.ro (one workbook per payment date, packages found by title, ADR-0046). A row is placed on its UAT by name inside
/// its county, a county council on its county, anything else reported with its lei. Overlapping files (MDLPA re-publishes
/// a period's payments in a later file) are counted once: a Saligny row by its transfer request ("ASA4-…") and sum (the part paid, where the file gives one; a part-paid request
/// that comes back in a later sheet is warned about), a PNDL or
/// PNRR row by county, beneficiary, sum and date (as many times as the file that lists it most often). Designer and builder
/// firms in the Saligny files are never read.
/// </summary>
public abstract class MdlpaPaymentsBuilder : IDatasetBuilder, IRomaniaSpecific
{
    private static readonly string[] NotPayments = ["LISTA", "STADIU", "CERERI", "OBIECTIV", "RESPONSABILI"];

    public abstract string DatasetId { get; }

    /// <summary>The UAT indicator.</summary>
    public abstract IndicatorDefinition Paid { get; }

    /// <summary>The county-council indicator.</summary>
    public abstract IndicatorDefinition PaidCouncil { get; }

    public IReadOnlyCollection<string> IndicatorIds => [Paid.Id, PaidCouncil.Id];

    /// <summary>The CKAN full-text query that finds the programme's packages.</summary>
    protected abstract string Query { get; }

    /// <summary>The programme's name in notes and the build report.</summary>
    protected abstract string Programme { get; }

    /// <summary>True when a package title (normalised) names the programme.</summary>
    protected abstract bool NamesProgramme(string titleKey);

    protected abstract DatasetDraft Draft(IReadOnlyList<string> sourceIds, IReadOnlyList<string> urls, DateTimeOffset retrieved, string? updated, IReadOnlyList<string> notes);

    /// <summary>
    /// True for a package of payment lists: its title names the programme and either "plăți" or a month and year
    /// ("PNDL decembrie 2025"), and is no list of objectives, implementation status or requests.
    /// </summary>
    public bool IsPaymentPackage(string title)
    {
        var key = NameNormalizer.Key(title);
        return NamesProgramme(key) && !NotPayments.Any(w => key.Contains(w, StringComparison.Ordinal))
            && (key.Contains("PLATI", StringComparison.Ordinal) || MdlpaFiles.FileMonth("", title, null) is { } m && NameNormalizer.Key(title).Contains(m.Year.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal));
    }

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var files = new List<MdlpaPaymentFile>();
        foreach (var package in (await MdlpaSources.SearchAsync(context, Query, ct)).Where(p => IsPaymentPackage(p.Title)).OrderBy(p => p.Name, StringComparer.Ordinal))
        {
            if (MdlpaSources.SourceFor(package) is not { } source)
            {
                context.Issues.Warning("source.licence_unsupported", $"Package '{package.Title}' is under licence '{package.LicenseId ?? "none"}', not CC BY 4.0 or OGL-ROU-1.0; skipped until its terms are checked.");
                continue;
            }

            foreach (var resource in package.Resources.OrderBy(r => r.Url, StringComparer.Ordinal))
            {
                if (!MdlpaSources.IsWorkbook(resource))
                {
                    context.Issues.Info("source.not_a_workbook", $"'{resource.Url}' ({package.Title}) is no workbook; skipped.");
                    continue;
                }

                if (MdlpaFiles.FileMonth(MdlpaSources.FileName(resource.Url), package.Title, MdlpaSources.Uploaded(resource)) is not { } month)
                {
                    context.Issues.Warning(IssueCodes.SourceMissingPeriod, $"No month in '{MdlpaSources.FileName(resource.Url)}' nor in '{package.Title}'; skipped.");
                    continue;
                }

                if (month.Note is { } note)
                {
                    context.Issues.Info("source.file_date", $"{Programme}: {note}.", Periods.Annual(month.Year));
                }

                files.Add(new MdlpaPaymentFile(package, resource, source, month.Year, month.Month));
            }
        }

        if (files.Count == 0)
        {
            throw new InvalidDataException($"No {Programme} payment list found on data.gov.ro (organisation {MdlpaSources.Organisation}).");
        }

        var ledger = new MdlpaLedger(context, await UatLocalities.LoadAsync(context.Raw, context.Geography, ct));
        var keys = MdlpaSources.CountyKeys(context.Geography);
        var countyKeys = keys.Keys.ToList();
        var seen = new Dictionary<string, int>(StringComparer.Ordinal);
        var months = new HashSet<(int, int)>();
        var urls = new List<string>();
        var sources = new SortedSet<string>(StringComparer.Ordinal);
        var retrieved = DateTimeOffset.MinValue;
        string? updated = null;
        var all = new MdlpaTally();
        var fileTallies = new List<MdlpaFileTally>();
        var hiddenSheets = 0;
        var hiddenFiles = new HashSet<string>(StringComparer.Ordinal);
        foreach (var file in files.OrderBy(f => f.Year).ThenBy(f => f.Month).ThenBy(f => f.Resource.Url, StringComparer.Ordinal))
        {
            if (await MdlpaSources.ReadAsync(context, file.Source, file.Resource, ct) is not { } workbook)
            {
                continue;
            }

            var name = MdlpaSources.FileName(file.Resource.Url);
            var tally = new MdlpaTally();
            var read = false;
            foreach (var sheet in workbook.Sheets)
            {
                if (MdlpaFiles.ReadPaymentSheet(sheet.Name, sheet.Rows, countyKeys) is not { } payments)
                {
                    continue;
                }

                if (sheet.Hidden)
                {
                    hiddenSheets++;
                    hiddenFiles.Add(name);
                    continue;
                }

                read = true;
                Place(context, ledger, keys, payments, file, name, tally, seen, months);
            }

            if (!read)
            {
                context.Issues.Info("source.not_payments", $"{Programme}: '{name}' ({file.Package.Title}) has no payment sheet; skipped.", Periods.Annual(file.Year));
                continue;
            }

            fileTallies.Add(new MdlpaFileTally(file.Year, file.Month, name, tally));
            all.Add(tally);
            urls.Add(file.Resource.Url);
            sources.Add(file.Source.Id);
            retrieved = workbook.File.RetrievedAt > retrieved ? workbook.File.RetrievedAt : retrieved;
            var modified = file.Resource.LastModified is { Length: >= 10 } m ? m[..10] : null;
            updated = modified is not null && string.CompareOrdinal(modified, updated) > 0 ? modified : updated;
        }

        if (hiddenSheets > 0)
        {
            context.Issues.Info("source.hidden_sheet", string.Create(CultureInfo.InvariantCulture,
                $"{Programme}: {hiddenSheets} hidden payment sheets in {hiddenFiles.Count} files skipped (older lists left in the workbook; only the visible, dated sheet is read)."));
        }

        ledger.ReportUnplaced($"{Programme} payments");
        foreach (var (message, period) in SplitLines(Programme, fileTallies))
        {
            context.Issues.Info("source.money_split", message, period);
        }

        context.Issues.Info("source.money_split", $"{Programme} payments, all {urls.Count} files: {all.Describe()}.");
        var first = months.Min();
        var last = months.Max();
        var missing = new List<(int, int)>();
        for (var (y, m) = first; (y, m).CompareTo(last) < 0; (y, m) = m == 12 ? (y + 1, 1) : (y, m + 1))
        {
            if (!months.Contains((y, m)))
            {
                missing.Add((y, m));
            }
        }

        string Month((int Year, int Month) ym) => string.Create(CultureInfo.InvariantCulture, $"{ym.Year:D4}-{ym.Month:D2}");
        var notes = new List<string>
        {
            $"Payments listed from {Month(first)} to {Month(last)}; the first and last years are partial.",
            $"No payment of the programme is listed for these months (no list was found on data.gov.ro, or none was made): {MdlpaSources.MonthList(missing)}.",
        };
        var observations = ledger.Observations(Paid.Id, PaidCouncil.Id).ToList();
        return new DatasetBuildOutput(Draft([.. sources], urls, retrieved, updated, notes), observations);
    }

    /// <summary>
    /// The build report's money lines of a programme's payment files, one per year of the files' dates (not one per file:
    /// MDLPA publishes a file per payment date, hundreds in all): the year's files, their first and last month, and their
    /// rows and lei split as each file's were, summed. Public for tests.
    /// </summary>
    public static IReadOnlyList<(string Message, string Period)> SplitLines(string programme, IReadOnlyList<MdlpaFileTally> files)
    {
        ArgumentNullException.ThrowIfNull(files);
        var lines = new List<(string, string)>();
        foreach (var year in files.GroupBy(f => f.Year).OrderBy(g => g.Key))
        {
            var sum = new MdlpaTally();
            foreach (var file in year)
            {
                sum.Add(file.Tally);
            }

            var first = year.Min(f => f.Month);
            var last = year.Max(f => f.Month);
            var count = year.Count();
            var months = first == last
                ? string.Create(CultureInfo.InvariantCulture, $"{year.Key:D4}-{first:D2}")
                : string.Create(CultureInfo.InvariantCulture, $"{year.Key:D4}-{first:D2} to {year.Key:D4}-{last:D2}");
            lines.Add((string.Create(CultureInfo.InvariantCulture, $"{programme} payments, {count:N0} {(count == 1 ? "file" : "files")} dated {months}: {sum.Describe()}."), Periods.Annual(year.Key)));
        }

        return lines;
    }

    /// <summary>
    /// Places the payments of one sheet on the ledger, counting each payment once across files (see the class summary);
    /// rows without a county and unnumbered rows (subtotals) are counted in the file's tally as on no place and reported.
    /// Public for tests.
    /// </summary>
    public void Place(BuildContext context, MdlpaLedger ledger, IReadOnlyDictionary<string, GeoEntity> keys, MdlpaPaymentSheet sheet, MdlpaPaymentFile file, string fileName,
        MdlpaTally tally, Dictionary<string, int> seen, HashSet<(int, int)> months)
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(ledger);
        ArgumentNullException.ThrowIfNull(keys);
        ArgumentNullException.ThrowIfNull(sheet);
        ArgumentNullException.ThrowIfNull(file);
        ArgumentNullException.ThrowIfNull(tally);
        ArgumentNullException.ThrowIfNull(seen);
        ArgumentNullException.ThrowIfNull(months);
        var filePeriod = Periods.Annual(file.Year);
        if (sheet.NoCounty > 0)
        {
            context.Issues.Info("source.no_county",
                string.Create(CultureInfo.InvariantCulture, $"{Programme}, {fileName}: {sheet.NoCounty} payments ({sheet.NoCountyLei:N2} lei) come before or under an explanation that names no county{(sheet.UnknownExplanations.Count > 0 ? $" ('{string.Join("', '", sheet.UnknownExplanations)}')" : "")}; each is placed only if one UAT in the country has its name."), filePeriod);
        }

        if (sheet.Unnumbered > 0)
        {
            context.Issues.Info("source.subtotal_rows",
                string.Create(CultureInfo.InvariantCulture, $"{Programme}, {fileName}: {sheet.Unnumbered} rows with a sum but no row number ({sheet.UnnumberedLei:N2} lei: totals and subtotals) are not payments; not counted."), filePeriod);
        }

        ReportPartPaid(context, sheet, fileName, filePeriod);
        var inFile = new Dictionary<string, int>(StringComparer.Ordinal);
        var partPaid = new HashSet<string>(StringComparer.Ordinal);
        foreach (var row in sheet.Rows)
        {
            context.RowsRead++;
            var year = row.Date?.Year ?? file.Year;
            var period = Periods.Annual(year);
            var cents = Math.Round(row.Lei * 100).ToString("F0", CultureInfo.InvariantCulture);
            var key = row.RequestId is { Length: > 0 } request
                ? $"{request}|{cents}"
                : $"{NameNormalizer.Key(row.CountyLabel)}|{NameNormalizer.Key(row.Beneficiary)}|{cents}|{row.Date?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? period}";
            if (row.RequestId is { Length: > 0 } id)
            {
                // The later sum may be the rest, or the same payment again: counted as any other row, but someone must look.
                if (seen.ContainsKey(PartPaidKey(id)))
                {
                    context.Issues.Warning("source.part_paid_again", string.Create(CultureInfo.InvariantCulture,
                        $"{Programme}, {fileName}: request {id} of '{row.Beneficiary}' was paid in part in an earlier list and is listed again with {row.Lei:N2} lei; check that this is the rest and not the same payment."), period);
                }

                if (row.Requested > row.Lei)
                {
                    partPaid.Add(PartPaidKey(id));
                }
            }

            var occurrence = inFile[key] = inFile.GetValueOrDefault(key) + 1;
            if (occurrence <= seen.GetValueOrDefault(key))
            {
                tally.DuplicateRows++;
                tally.DuplicateLei += row.Lei;
                continue;
            }

            seen[key] = occurrence;
            months.Add(row.Date is { } d ? (d.Year, d.Month) : (file.Year, file.Month));
            if (row.CountyLabel.Length == 0)
            {
                ledger.Add(ledger.PlaceWithoutCounty(row.Beneficiary), null, row.Beneficiary, null, period, tally, (Paid.Id, PaidCouncil.Id), row.Lei);
                continue;
            }

            if (MdlpaSources.County(context, keys, row.CountyLabel, period) is not { } county)
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, string.Create(CultureInfo.InvariantCulture, $"{Programme}, {fileName}: county '{row.CountyLabel}' of '{row.Beneficiary}' matches none; {row.Lei:N2} lei on no place."), period);
                tally.Rows++;
                tally.Lei += row.Lei;
                tally.ReportedRows++;
                tally.ReportedLei += row.Lei;
                continue;
            }

            ledger.Add(ledger.Place(county, row.Beneficiary), county, row.Beneficiary, null, period, tally, (Paid.Id, PaidCouncil.Id), row.Lei);
        }

        foreach (var key in partPaid)
        {
            seen[key] = 1;
        }
    }

    /// <summary>The key of a part-paid request among the payments seen (no payment's own key starts this way).</summary>
    private static string PartPaidKey(string requestId) => $"part|{requestId}";

    /// <summary>Reports what a sheet with a partial-payment column leaves unpaid, and its requests whose paid part is unreadable.</summary>
    private void ReportPartPaid(BuildContext context, MdlpaPaymentSheet sheet, string fileName, string period)
    {
        var part = sheet.Rows.Where(r => r.Requested > r.Lei).ToList();
        if (part.Count > 0)
        {
            context.Issues.Info("source.part_paid", string.Create(CultureInfo.InvariantCulture,
                $"{Programme}, {fileName}, sheet '{sheet.Sheet}': {part.Count:N0} requests were paid in part: {part.Sum(r => r.Lei):N2} of {part.Sum(r => r.Requested!.Value):N2} lei requested; the other {part.Sum(r => r.Requested!.Value - r.Lei):N2} lei are not counted as paid."), period);
        }

        if (sheet.NoPartialSum > 0)
        {
            context.Issues.Warning("source.part_paid_unread", string.Create(CultureInfo.InvariantCulture,
                $"{Programme}, {fileName}, sheet '{sheet.Sheet}': {sheet.NoPartialSum:N0} requests ({sheet.NoPartialSumLei:N2} lei requested) have no readable sum in the partial-payment column; not counted as paid."), period);
        }
    }

    /// <summary>The two indicators of a programme's payments.</summary>
    protected static (IndicatorDefinition Paid, IndicatorDefinition Council) PaidIndicators(string prefix, string programme)
    {
        IReadOnlyList<string> countyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];
        IReadOnlyList<string> country = [GeoLevels.Country];
        return (
            new IndicatorDefinition($"{prefix}_paid", $"{programme}: paid by MDLPA (UAT)",
                $"Lei MDLPA paid to the municipality, town or commune itself under the {programme} in the calendar year, from its payment lists; payments listed, not allocations or contract values. County and national values are sums of the UATs; county councils are a separate indicator.",
                "lei", Aggregation.Sum, 0, countyAndCountry)
            { MoneyBasis = IndicatorMoneyBasis.Paid },
            new IndicatorDefinition($"{prefix}_paid_county_council", $"{programme}: paid by MDLPA (county council)",
                $"Lei MDLPA paid to the county council under the {programme} in the calendar year, from its payment lists. The national value is the sum of the counties.",
                "lei", Aggregation.Sum, 0, country)
            { MoneyBasis = IndicatorMoneyBasis.Paid });
    }

    /// <summary>Notes every payment dataset carries, after its own.</summary>
    protected static IReadOnlyList<string> CommonNotes =>
    [
        "Paid in the period: the sums of MDLPA's payment lists by calendar year of the payment date, in nominal lei; not allocations, not contract values, and not a measure of need or of wrongdoing.",
        "A payment to an association of municipalities, a partnership or a name that matches no UAT of its county is not assigned to any place; the update report lists each with its lei, and gives every file's rows and lei (for UATs, for county councils, not assigned to a place). Bucharest's sectors are added up into Bucharest.",
        "MDLPA's lists name beneficiaries, not SIRUTA codes: Clar matches each name inside its county. A payment repeated in a later list is counted once.",
    ];
}

/// <summary>Anghel Saligny programme payments (transfer requests "Anexa 4" settled by MDLPA), 2022-12 on; CC BY 4.0.</summary>
public sealed class MdlpaSalignyPaymentsBuilder : MdlpaPaymentsBuilder
{
    private static readonly (IndicatorDefinition Paid, IndicatorDefinition Council) Indicators = PaidIndicators("saligny", "Anghel Saligny programme");

    public override string DatasetId => "ro-saligny-payments";

    public override IndicatorDefinition Paid => Indicators.Paid;

    public override IndicatorDefinition PaidCouncil => Indicators.Council;

    protected override string Query => "saligny";

    protected override string Programme => "Anghel Saligny";

    protected override bool NamesProgramme(string titleKey) => titleKey.Contains("SALIGNY", StringComparison.Ordinal);

    protected override DatasetDraft Draft(IReadOnlyList<string> sourceIds, IReadOnlyList<string> urls, DateTimeOffset retrieved, string? updated, IReadOnlyList<string> notes) => new(
        DatasetId,
        "Anghel Saligny programme: paid by MDLPA per municipality and year",
        "Lei MDLPA paid under the Anghel Saligny national investment programme to each municipality, town and commune, and to county councils, per calendar year, from MDLPA's payment lists on data.gov.ro. Payments, not allocations.",
        Categories.PublicMoney, ["Anghel Saligny", "payments", "public money", "MDLPA", "uat"],
        sourceIds, TemporalResolution.Annual, "Several lists a month", [Paid, PaidCouncil], urls, retrieved, updated,
        [.. notes, "Each payment is the sum of one transfer request (\"Valoarea solicitată ptr decontare\"). Where a file also has the column \"Plăți parțiale\" (the list of November 2026), only the part paid is counted; the rest is not, until a later list shows it paid. Under OUG 87/2025 the files also give the invoice value with the beneficiary's 20 % share, which is not counted. A request listed in more than one file with the same sum is counted once.", .. CommonNotes]);
}

/// <summary>PNDL payments, 2019-11 on (OGL-ROU-1.0 to 2020-06, CC BY 4.0 after); the county from each block's explanation.</summary>
public sealed class MdlpaPndlPaymentsBuilder : MdlpaPaymentsBuilder
{
    private static readonly (IndicatorDefinition Paid, IndicatorDefinition Council) Indicators = PaidIndicators("pndl", "PNDL");

    public override string DatasetId => "ro-pndl-payments";

    public override IndicatorDefinition Paid => Indicators.Paid;

    public override IndicatorDefinition PaidCouncil => Indicators.Council;

    protected override string Query => "pndl";

    protected override string Programme => "PNDL";

    protected override bool NamesProgramme(string titleKey) =>
        titleKey.Contains("PNDL", StringComparison.Ordinal) || titleKey.Contains("DEZVOLTARE LOCALA", StringComparison.Ordinal);

    protected override DatasetDraft Draft(IReadOnlyList<string> sourceIds, IReadOnlyList<string> urls, DateTimeOffset retrieved, string? updated, IReadOnlyList<string> notes) => new(
        DatasetId,
        "PNDL: paid by MDLPA per municipality and year",
        "Lei MDLPA paid under the national local development programme (PNDL I and II together) to each municipality, town and commune, and to county councils, per calendar year of the payment date, from MDLPA's payment lists on data.gov.ro. Payments, not allocations.",
        Categories.PublicMoney, ["PNDL", "payments", "public money", "MDLPA", "uat"],
        sourceIds, TemporalResolution.Annual, "Several lists a month", [Paid, PaidCouncil], urls, retrieved, updated,
        [.. notes, "PNDL I and PNDL II payments together: the lists give their split only as subtotals of each file, which are not counted as payments.", .. CommonNotes]);
}

/// <summary>PNRR payments of MDLPA's components (C5, C10 …), 2022-08 on; CC BY 4.0. Hidden stale sheets are skipped.</summary>
public sealed class MdlpaPnrrPaymentsBuilder : MdlpaPaymentsBuilder
{
    private static readonly (IndicatorDefinition Paid, IndicatorDefinition Council) Indicators = PaidIndicators("pnrr_mdlpa", "PNRR (MDLPA components)");

    public override string DatasetId => "ro-pnrr-mdlpa-payments";

    public override IndicatorDefinition Paid => Indicators.Paid;

    public override IndicatorDefinition PaidCouncil => Indicators.Council;

    protected override string Query => "pnrr";

    protected override string Programme => "PNRR (MDLPA)";

    protected override bool NamesProgramme(string titleKey) =>
        titleKey.Contains("PNRR", StringComparison.Ordinal) || titleKey.Contains("REDRESARE SI REZILIENTA", StringComparison.Ordinal);

    protected override DatasetDraft Draft(IReadOnlyList<string> sourceIds, IReadOnlyList<string> urls, DateTimeOffset retrieved, string? updated, IReadOnlyList<string> notes) => new(
        DatasetId,
        "PNRR (MDLPA components): paid by MDLPA per municipality and year",
        "Lei MDLPA paid under its components of the national recovery and resilience plan (PNRR) to each municipality, town and commune, and to county councils, per calendar year of the payment date, from MDLPA's payment lists on data.gov.ro. Only MDLPA's share of the PNRR; payments, not allocations.",
        Categories.PublicMoney, ["PNRR", "payments", "public money", "MDLPA", "uat"],
        sourceIds, TemporalResolution.Annual, "Several lists a month", [Paid, PaidCouncil], urls, retrieved, updated,
        [.. notes, "Only the payments MDLPA lists for its PNRR components; other ministries' PNRR payments are not in these files. MDLPA's workbooks also carry hidden sheets from 2014 (PNDL budget commitments), which are not read.", .. CommonNotes]);
}
