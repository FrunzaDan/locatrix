using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Items;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Situr;

/// <summary>A SITUR list read for a build: the list, its sheet and where it came from.</summary>
public sealed record SiturListFile(SiturList List, SiturSheet Sheet, DateTimeOffset RetrievedAt);

/// <summary>
/// Builds one SITUR dataset (ADR-0076) from the tourism authority's daily XLSX exports at
/// <c>https://se.situr.gov.ro/OpenData/ExportToExcel?type=…</c>, linked from the open-data page
/// <c>https://se.situr.gov.ro/OpenData/OpenDataMain</c> ("Structuri autorizate"). Licence: none stated: the page and
/// the lists (checked 2026-12-08) carry no licence or terms of use, only "Ultimul update: 08.12.2026" per list and the
/// lists' titles "… - ACTUALIZATĂ LA 08.12.2026"; used as public information, reusable with credit (Law 179/2022; an
/// INS statistician by phone, 2026-12-08, Research 06), commercial use unconfirmed. Each row is placed on a UAT by its
/// county and locality names (<see cref="SiturPlacer"/>); every UAT gets a value (0 where the list has none) and county
/// and national values are their sums. Rows on no place are reported per list and county, never spread. The period is
/// the year of the lists' "actualizată la" date: each data update takes that day's lists.
/// </summary>
public sealed class SiturDatasetBuilder(SiturDataset dataset) : IDatasetBuilder, IRomaniaSpecific, IDeclaresChecks
{
    public string DatasetId => dataset.Id;

    public IReadOnlyCollection<string> IndicatorIds => [.. dataset.Measures.Select(m => m.Indicator.Id)];

    public DatasetChecks Checks
    {
        get
        {
            var ids = dataset.Measures.Select(m => m.Indicator.Id).ToList();
            return new DatasetChecks(
                dataset.Id,
                [
                    new SumsToCheck(GeoLevels.Lau, GeoLevels.Nuts3, ids, null, IssueSeverity.Error),
                    new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, ids, null, IssueSeverity.Error),
                ],
                [new RangeCheck(ids, 0, null, null, IssueSeverity.Error)],
                [new CoverageCheck(GeoLevels.Nuts3, 42, ids, null, IssueSeverity.Error), new CoverageCheck(GeoLevels.Country, 1, ids, null, IssueSeverity.Error)],
                [],
                dataset.Measures.ToDictionary(m => m.Indicator.Id, m => m.Indicator.Decimals, StringComparer.Ordinal));
        }
    }

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var localities = await UatLocalities.LoadAsync(context.Raw, context.Geography, ct);
        var files = new List<SiturListFile>();
        foreach (var list in dataset.Lists)
        {
            var file = await context.Raw.GetAsync(SiturLists.SourceId, list.Url, ct);
            files.Add(new SiturListFile(list, SiturSheet.Parse(file.ReadAllBytes()), file.RetrievedAt));
        }

        context.RowsRead = files.Sum(f => f.Sheet.Rows.Count);
        var (period, latest) = Period(files, context.Issues);
        var records = new Dictionary<(string Indicator, string UatId), List<CountedItem>>();
        var noNumber = new Dictionary<(string Indicator, string UatId), int>();
        var perUat = Count(dataset, files, context.Geography, localities, context.Issues, records, noNumber);
        var items = Items(records, period);
        var observations = Observations(dataset, period, perUat, context.Geography, context.Issues, noNumber);
        ReportZeros(dataset, perUat, context.Geography, context.Issues, noNumber);
        var lists = string.Join(", ", files.Select(f => $"{f.List.Type} ({f.Sheet.UpdatedOn!.Value.ToString("dd.MM.yyyy", CultureInfo.InvariantCulture)})"));
        var draft = new DatasetDraft(
            dataset.Id,
            dataset.Title,
            dataset.Description,
            Categories.Tourism,
            dataset.Tags,
            [SiturLists.SourceId, SirutaRegister.Source.Id],
            TemporalResolution.Snapshot,
            "Daily (each export carries the date it was updated); each data update takes that day's lists",
            [.. dataset.Measures.Select(m => m.Indicator)],
            [.. files.Select(f => f.List.Url)],
            files.Max(f => f.RetrievedAt),
            latest.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            [$"SITUR exports read, each with the date in its title: {lists}. One snapshot: the period is the year of that date.", .. dataset.Notes]);
        return new DatasetBuildOutput(draft, observations, items);
    }

    /// <summary>
    /// The period (the year of the lists' "actualizată la" date) and the latest date. A list without a date fails the
    /// build; lists of different years are reported and the latest year is used.
    /// </summary>
    public static (string Period, DateOnly Latest) Period(IReadOnlyList<SiturListFile> files, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(files);
        ArgumentNullException.ThrowIfNull(issues);
        foreach (var file in files.Where(f => f.Sheet.UpdatedOn is null))
        {
            throw new InvalidDataException($"SITUR {file.List.Type}: the title '{file.Sheet.Title}' has no 'actualizată la' date.");
        }

        var latest = files.Max(f => f.Sheet.UpdatedOn!.Value);
        if (files.Select(f => f.Sheet.UpdatedOn!.Value.Year).Distinct().Count() > 1)
        {
            issues.Warning("situr.dates", $"The SITUR lists of this dataset were updated in different years ({string.Join(", ", files.Select(f => $"{f.List.Type} {f.Sheet.UpdatedOn:yyyy-MM-dd}"))}); the latest year is the period.");
        }

        return (latest.Year.ToString(CultureInfo.InvariantCulture), latest);
    }

    /// <summary>
    /// The sum of each measure per UAT id over the rows placed on a UAT. Missing columns fail the build; repeated rows of
    /// a list with a duplicate key are counted once and reported; cell problems and the placement are reported per list.
    /// When <paramref name="records"/> is given, every row that adds to an itemised measure is also added to it as a record
    /// (weighing what it adds when that is not 1). <paramref name="noNumber"/> gets, per indicator and UAT, the rows the
    /// measure is about whose number the register does not give (<see cref="SiturMeasure.NoNumber"/>). Public for tests.
    /// </summary>
    public static Dictionary<(string Indicator, string UatId), double> Count(
        SiturDataset dataset, IReadOnlyList<SiturListFile> files, GeographyReference geography, UatLocalities? localities, IssueLog issues,
        Dictionary<(string Indicator, string UatId), List<CountedItem>>? records = null, Dictionary<(string Indicator, string UatId), int>? noNumber = null)
    {
        ArgumentNullException.ThrowIfNull(dataset);
        ArgumentNullException.ThrowIfNull(files);
        ArgumentNullException.ThrowIfNull(issues);
        var sums = new Dictionary<(string, string), double>();
        foreach (var file in files)
        {
            var list = file.List;
            var missing = list.MissingColumns(file.Sheet);
            if (missing.Count > 0)
            {
                throw new InvalidDataException($"SITUR {list.Type}: the export has no column {string.Join(", ", missing)} (columns: {string.Join(" | ", file.Sheet.Columns)}).");
            }

            var rows = Distinct(list, file.Sheet.Rows, issues);
            var measures = dataset.Measures.Where(m => m.List == list).ToList();
            var ledger = new SiturLedger(list.Type);
            foreach (var row in rows)
            {
                var (county, candidates) = list.Locate(row);
                var place = SiturPlacer.Place(geography, localities, county, candidates);
                ledger.Add(place);
                if (place.Uat is not { } uat)
                {
                    continue;
                }

                CountedItem? item = null;
                foreach (var measure in measures)
                {
                    if (noNumber is not null && measure.NoNumber is { } lacks && lacks(row))
                    {
                        var key = (measure.Indicator.Id, uat.Id);
                        noNumber[key] = noNumber.GetValueOrDefault(key) + 1;
                    }

                    if (measure.Value(row) is { } value)
                    {
                        var key = (measure.Indicator.Id, uat.Id);
                        sums[key] = sums.GetValueOrDefault(key) + value;
                        if (records is not null && measure.Itemised && list.Item is { } toItem && value > 0)
                        {
                            item ??= toItem(row);
                            if (!records.TryGetValue(key, out var kept))
                            {
                                records[key] = kept = [];
                            }

                            kept.Add(value == 1 ? item : item with { Weight = value });
                        }
                    }
                }
            }

            ledger.Report(issues, list.Url);
            foreach (var check in dataset.CellChecks.Where(c => c.List == list))
            {
                var count = rows.Count(check.IsProblem);
                if (count > 0)
                {
                    issues.Warning("situr.cell", $"SITUR {list.Type}: {count.ToString("N0", CultureInfo.InvariantCulture)} of {rows.Count.ToString("N0", CultureInfo.InvariantCulture)} rows have {check.What}.", list.Url);
                }
            }
        }

        return sums;
    }

    /// <summary>The record lists of the itemised measures, by indicator then place (the geography's order is the writer's).</summary>
    public static List<ItemEntry> Items(IReadOnlyDictionary<(string Indicator, string UatId), List<CountedItem>> records, string period)
    {
        ArgumentNullException.ThrowIfNull(records);
        return [.. records
            .OrderBy(r => r.Key.Indicator, StringComparer.Ordinal).ThenBy(r => r.Key.UatId, StringComparer.Ordinal)
            .Select(r => new ItemEntry(r.Key.Indicator, r.Key.UatId, period, r.Value))];
    }

    /// <summary>
    /// Every UAT's value of every indicator (0 where the lists have nothing there), then the county and national sums of the
    /// numbers given. A UAT whose rows of a measure all lack the number (<paramref name="noNumber"/>, nothing summed there)
    /// has no value of it: "-" is no number, not 0. It still adds nothing to its county's sum, as before.
    /// </summary>
    public static List<Observation> Observations(
        SiturDataset dataset, string period, IReadOnlyDictionary<(string Indicator, string UatId), double> perUat, GeographyReference geography, IssueLog issues,
        IReadOnlyDictionary<(string Indicator, string UatId), int>? noNumber = null)
    {
        ArgumentNullException.ThrowIfNull(dataset);
        ArgumentNullException.ThrowIfNull(perUat);
        ArgumentNullException.ThrowIfNull(geography);
        var uats = geography.AtLevel(GeoLevels.Lau);
        var values = dataset.Measures
            .SelectMany(m => uats.Select(u => new Observation(m.Indicator.Id, u.Id, period, perUat.GetValueOrDefault((m.Indicator.Id, u.Id)), null)))
            .ToList();
        var sums = LevelSums.Derive(values, geography, issues, "INS").ToList();
        values.RemoveAll(o => Withheld(o.IndicatorId, o.GeoId, perUat, noNumber));
        values.AddRange(sums);
        return values;
    }

    /// <summary>Whether a UAT has no value of an indicator: rows there lack its number and none gives one.</summary>
    public static bool Withheld(
        string indicator, string uatId, IReadOnlyDictionary<(string Indicator, string UatId), double> perUat, IReadOnlyDictionary<(string Indicator, string UatId), int>? noNumber) =>
        noNumber is not null && noNumber.GetValueOrDefault((indicator, uatId)) > 0 && !perUat.ContainsKey((indicator, uatId));

    /// <summary>
    /// What a 0 or a missing value means: the UATs with no entry in the lists (0: the register has none there, as the notes
    /// say), and for each measure with rows that lack the number (<see cref="SiturMeasure.NoNumber"/>) the UATs with no
    /// value because every row there lacks it (warning <c>situr.no_number</c>, with the places) and those whose value sums
    /// only the numbers given (info, with the places). The register prints no 0 in any measured column of the 2026-12-08
    /// exports (checked again 2026-12-14): "-" or blank is no number, never a zero.
    /// </summary>
    public static void ReportZeros(
        SiturDataset dataset, IReadOnlyDictionary<(string Indicator, string UatId), double> perUat, GeographyReference geography, IssueLog issues,
        IReadOnlyDictionary<(string Indicator, string UatId), int>? noNumber = null)
    {
        ArgumentNullException.ThrowIfNull(dataset);
        ArgumentNullException.ThrowIfNull(perUat);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(issues);
        var uats = geography.AtLevel(GeoLevels.Lau).ToList();
        var first = dataset.Measures[0].Indicator;
        var none = uats.Count(u => perUat.GetValueOrDefault((first.Id, u.Id)) == 0);
        issues.Info("situr.zeros", string.Create(CultureInfo.InvariantCulture,
            $"{none:N0} of {uats.Count:N0} UATs have no entry in the lists of {dataset.Id} ({first.Id} is 0): published as 0, meaning the register has none there."), dataset.Lists[0].Url);
        if (noNumber is null)
        {
            return;
        }

        var names = uats.ToDictionary(u => u.Id, u => u.Name, StringComparer.Ordinal);
        foreach (var measure in dataset.Measures.Where(m => m.NoNumber is not null).Select(m => m.Indicator))
        {
            var lacking = noNumber.Where(n => n.Key.Indicator == measure.Id && names.ContainsKey(n.Key.UatId))
                .OrderBy(n => names[n.Key.UatId], StringComparer.Ordinal).ThenBy(n => n.Key.UatId, StringComparer.Ordinal)
                .ToList();
            var withheld = lacking.Where(n => !perUat.ContainsKey(n.Key)).ToList();
            var partial = lacking.Where(n => perUat.ContainsKey(n.Key)).ToList();
            string Places(IEnumerable<KeyValuePair<(string Indicator, string UatId), int>> places) =>
                string.Join("; ", places.Select(n => string.Create(CultureInfo.InvariantCulture, $"{names[n.Key.UatId]} ({n.Key.UatId}, {n.Value:N0})")));
            if (withheld.Count > 0)
            {
                issues.Warning("situr.no_number", string.Create(CultureInfo.InvariantCulture,
                    $"{withheld.Count:N0} UATs have no value of {measure.Id}: every entry there gives \"-\" or nothing for it (entries in brackets), which is no number, so neither 0 nor a value is published: {Places(withheld)}"), dataset.Lists[0].Url);
            }

            if (partial.Count > 0)
            {
                issues.Info("situr.no_number", string.Create(CultureInfo.InvariantCulture,
                    $"{partial.Count:N0} UATs have a value of {measure.Id} that sums only the entries giving a number ({partial.Sum(n => n.Value):N0} entries without one, in brackets): {Places(partial)}"), dataset.Lists[0].Url);
            }
        }
    }

    private static List<SiturRow> Distinct(SiturList list, IReadOnlyList<SiturRow> rows, IssueLog issues)
    {
        if (list.DuplicateKey is not { } key)
        {
            return [.. rows];
        }

        var seen = new HashSet<string>(StringComparer.Ordinal);
        var kept = new List<SiturRow>();
        var repeated = new List<string>();
        foreach (var row in rows)
        {
            if (seen.Add(key(row)))
            {
                kept.Add(row);
            }
            else
            {
                repeated.Add($"line {row.Line}: {key(row).Replace('|', ' ')}");
            }
        }

        if (repeated.Count > 0)
        {
            issues.Warning(IssueCodes.DuplicateObservation, $"SITUR {list.Type}: {repeated.Count} rows repeat an earlier row's name, county and type ({string.Join(", ", repeated)}); each is counted once.", list.Url);
        }

        return kept;
    }
}
