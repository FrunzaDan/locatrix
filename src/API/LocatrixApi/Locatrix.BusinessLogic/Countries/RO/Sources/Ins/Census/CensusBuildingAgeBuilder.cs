using System.Globalization;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;

/// <summary>One place of table 7.8: INS's residential-building counts, all residence environments together.</summary>
/// <param name="Label">The sheet's own name for the place (ROMANIA, ALBA …).</param>
/// <param name="Total">Column 1: residential buildings.</param>
/// <param name="Periods">Columns 2–12: the ten construction periods then "information not available"; null where INS hides a value ("*").</param>
/// <param name="Types">Column 1 of the four building-type rows (individual house, duplex, row house, apartment block); null where hidden.</param>
/// <param name="TypePeriods">Per building type (same order): INS's columns 1–12 of its row (total, ten periods, not available).</param>
/// <param name="Urban">Columns 1–12 of the sheet's URBAN row (all types).</param>
/// <param name="Rural">Columns 1–12 of the sheet's RURAL row (all types). Null where the sheet has no such row (Bucharest has no RURAL row).</param>
/// <param name="UrbanTypes">Per building type, columns 1–12 of the four type rows under the URBAN row; null where there is no URBAN row.</param>
/// <param name="RuralTypes">The same under the RURAL row; null where there is no RURAL row.</param>
public sealed record BuildingAgeRow(
    string Label, double? Total, IReadOnlyList<double?> Periods, IReadOnlyList<double?> Types,
    IReadOnlyList<IReadOnlyList<double?>> TypePeriods, IReadOnlyList<double?>? Urban, IReadOnlyList<double?>? Rural,
    IReadOnlyList<IReadOnlyList<double?>>? UrbanTypes, IReadOnlyList<IReadOnlyList<double?>>? RuralTypes);

/// <summary>
/// Residential buildings by period of construction and by type per county, from table 7.8 of the final results of the
/// 2021 Population and Housing Census (RPL2021) on recensamantromania.ro (workbook with one sheet per county, a ROMANIA
/// sheet first). INS does not publish building age per municipality (table 7.12 has no period), so this is county level.
/// Every count is INS's; the shares before 1991 and after 2010 use sums of INS's periods made by Locatrix (see
/// <see cref="Derived"/>). Locatrix checks that the periods and the types each add up to the total, and the counties to
/// the national row; it never corrects a difference.
/// </summary>
public sealed class CensusBuildingAgeBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public const string Period = "2021";

    /// <summary>INS's ten construction periods in column order, then "information not available": indicator id suffix and label.</summary>
    public static readonly IReadOnlyList<(string Suffix, string Label)> PeriodColumns =
    [
        ("before_1919", "before 1919"), ("1919_1945", "1919–1945"), ("1946_1960", "1946–1960"), ("1961_1970", "1961–1970"),
        ("1971_1980", "1971–1980"), ("1981_1990", "1981–1990"), ("1991_2000", "1991–2000"), ("2001_2010", "2001–2010"),
        ("2011_2015", "2011–2015"), ("2016_2021", "2016–2021"), ("unknown", "period not available"),
    ];

    /// <summary>The four building types of table 7.8 in row order: indicator id, name and INS's term.</summary>
    public static readonly IReadOnlyList<(string Id, string Name, string Term)> TypeRows =
    [
        ("residential_buildings_house", "Residential buildings: individual houses (census 2021)", "individual house (casă individuală)"),
        ("residential_buildings_duplex", "Residential buildings: duplex houses (census 2021)", "duplex house (casă cuplată)"),
        ("residential_buildings_row", "Residential buildings: row houses (census 2021)", "row house (casă însiruită, alipită)"),
        ("residential_buildings_block", "Residential buildings: apartment blocks (census 2021)", "apartment block (bloc de apartamente)"),
    ];

    public static readonly IndicatorDefinition Total = new(
        "residential_buildings", "Residential buildings (census 2021)",
        "Residential buildings on 1 December 2021, collective living quarters excluded (INS: clădiri rezidențiale), all construction periods and types.",
        "buildings", Aggregation.Sum, 0, []);

    /// <summary>One indicator per construction period of INS's table.</summary>
    public static readonly IReadOnlyList<IndicatorDefinition> Periods =
    [
        .. PeriodColumns.Select(p => new IndicatorDefinition(
            "residential_buildings_" + p.Suffix,
            p.Suffix == "unknown" ? "Residential buildings, construction period not available (census 2021)" : $"Residential buildings built {p.Label} (census 2021)",
            p.Suffix == "unknown"
                ? "Residential buildings on 1 December 2021 whose period of construction INS has no information on (INS: informație nedisponibilă)."
                : $"Residential buildings on 1 December 2021 built {p.Label} (INS: perioada construirii clădirii).",
            "buildings", Aggregation.Sum, 0, [])),
    ];

    public static readonly IReadOnlyList<IndicatorDefinition> Types =
    [
        .. TypeRows.Select(t => new IndicatorDefinition(
            t.Id, t.Name,
            $"Residential buildings of the type {t.Term} on 1 December 2021 (INS: tipul clădirii rezidențiale), all construction periods.",
            "buildings", Aggregation.Sum, 0, [])),
    ];

    /// <summary>Each building type by each of INS's eleven period columns (type x period cross-table).</summary>
    public static readonly IReadOnlyList<IndicatorDefinition> TypePeriodIndicators =
    [
        .. TypeRows.SelectMany(t => PeriodColumns.Select(p => new IndicatorDefinition(
            $"{t.Id}_{p.Suffix}",
            p.Suffix == "unknown" ? $"{t.Name[..^14]}, construction period not available (census 2021)" : $"{t.Name[..^14]} built {p.Label} (census 2021)",
            p.Suffix == "unknown"
                ? $"Residential buildings of the type {t.Term} on 1 December 2021 whose period of construction INS has no information on."
                : $"Residential buildings of the type {t.Term} on 1 December 2021 built {p.Label} (INS: tipul clădirii rezidențiale, perioada construirii).",
            "buildings", Aggregation.Sum, 0, []))),
    ];

    /// <summary>The URBAN and RURAL rows of each sheet: residence environment id, name and INS's term; then total and each period.</summary>
    public static readonly IReadOnlyList<(string Key, string Name, string Term)> Environments =
        [("urban", "urban areas", "mediul urban"), ("rural", "rural areas", "mediul rural")];

    public static readonly IReadOnlyList<IndicatorDefinition> EnvironmentIndicators =
    [
        .. Environments.SelectMany(e => new[] { ("total", "all periods") }.Concat(PeriodColumns.Select(p => (p.Suffix, p.Suffix == "unknown" ? "period not available" : "built " + p.Label)))
            .Select(p => new IndicatorDefinition(
                p.Item1 == "total" ? $"residential_buildings_{e.Key}" : $"residential_buildings_{e.Key}_{p.Item1}",
                p.Item1 == "total" ? $"Residential buildings in {e.Name} (census 2021)" : $"Residential buildings in {e.Name}, {p.Item2} (census 2021)",
                p.Item1 == "total"
                    ? $"Residential buildings in {e.Name} on 1 December 2021 (INS: clădiri rezidențiale, {e.Term}), all periods and types."
                    : $"Residential buildings in {e.Name} on 1 December 2021, {p.Item2} (INS: clădiri rezidențiale, {e.Term}, perioada construirii).",
                "buildings", Aggregation.Sum, 0, []))),
    ];

    /// <summary>Each building type by residence environment by period: the type's total and eleven period columns, urban then rural.</summary>
    public static readonly IReadOnlyList<IndicatorDefinition> EnvironmentTypeIndicators =
    [
        .. Environments.SelectMany(e => TypeRows.SelectMany(t => new[] { ("total", "all periods") }
            .Concat(PeriodColumns.Select(p => (p.Suffix, p.Suffix == "unknown" ? "period not available" : "built " + p.Label)))
            .Select(p => new IndicatorDefinition(
                p.Item1 == "total" ? $"{t.Id}_{e.Key}" : $"{t.Id}_{e.Key}_{p.Item1}",
                p.Item1 == "total" ? $"{t.Name[..^14]} in {e.Name} (census 2021)" : $"{t.Name[..^14]} in {e.Name}, {p.Item2} (census 2021)",
                p.Item1 == "total"
                    ? $"Residential buildings of the type {t.Term} in {e.Name} on 1 December 2021 (INS: {e.Term}), all periods."
                    : $"Residential buildings of the type {t.Term} in {e.Name} on 1 December 2021, {p.Item2} (INS: {e.Term}, perioada construirii).",
                "buildings", Aggregation.Sum, 0, [])))),
    ];

    public static readonly IndicatorDefinition KnownPeriod = new(
        "residential_buildings_period_known", "Residential buildings with a known construction period (census 2021)",
        "Residential buildings on 1 December 2021 whose construction period INS knows: the total less those with the period not available (sum of INS's ten periods, made by Clar).",
        "buildings", Aggregation.Sum, 0, []);

    public static readonly IndicatorDefinition BeforeAndIn1990 = new(
        "residential_buildings_built_before_1991", "Residential buildings built before 1991 (census 2021)",
        "Residential buildings on 1 December 2021 built up to 1990: the sum of INS's periods before 1919, 1919–1945, 1946–1960, 1961–1970, 1971–1980 and 1981–1990 (made by Clar).",
        "buildings", Aggregation.Sum, 0, []);

    public static readonly IndicatorDefinition After2010 = new(
        "residential_buildings_built_after_2010", "Residential buildings built after 2010 (census 2021)",
        "Residential buildings on 1 December 2021 built from 2011: the sum of INS's periods 2011–2015 and 2016–2021 (made by Clar).",
        "buildings", Aggregation.Sum, 0, []);

    /// <summary>The sums made by Locatrix: indicator, first and last of the ten period columns (0-based), or the known-period rule.</summary>
    public static readonly IReadOnlyList<(IndicatorDefinition Indicator, int First, int Last)> Derived =
        [(KnownPeriod, 0, 9), (BeforeAndIn1990, 0, 5), (After2010, 8, 9)];

    public string DatasetId => "ro-census-2021-building-age";

    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Total, .. Periods, .. Types, .. Derived.Select(d => d.Indicator), .. TypePeriodIndicators, .. EnvironmentIndicators, .. EnvironmentTypeIndicators];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var sourceId = SourceRegistry.InsCensus.Id;
        var page = await context.Raw.GetAsync(sourceId, CensusAgeBuilder.ResultsPage, ct);
        var url = CensusAgeBuilder.FindTable(await File.ReadAllTextAsync(page.Path, ct), "7.8");
        var file = await context.Raw.GetAsync(sourceId, url, ct);
        var sheets = XlsReader.ReadSheets(file.ReadAllBytes());
        context.RowsRead = sheets.Sum(s => s.Rows.Count);

        var observations = Match(sheets, context.Geography, context.Issues);

        var draft = new DatasetDraft(
            DatasetId,
            "Census 2021: residential buildings by period of construction, per county",
            "Residential buildings on 1 December 2021 by period of construction (ten periods from before 1919 to 2016–2021, and not available), by type (individual house, duplex, row house, apartment block), by type and period together, by urban and rural area and period, and by urban and rural area, type and period, for every county and the country. From the final results of the 2021 Population and Housing Census. INS publishes no building age per municipality.",
            Categories.Housing, ["housing", "buildings", "building age", "census", "county"],
            [sourceId], TemporalResolution.Snapshot, "Every 10 years (census)",
            DraftIndicators, [CensusAgeBuilder.ResultsPage, url], file.RetrievedAt, null,
            [
                "INS, Recensământul populației și locuințelor din anul 2021 (RPL2021), date definitive: table 7.8, \"Clădiri rezidențiale după perioada construirii și tipul clădirii rezidențiale, pe medii de rezidență și județe\"." + (CensusAgeBuilder.UploadMonth(url) is { } month ? $" INS uploaded this file in {month}." : ""),
                "Reference moment: 1 December 2021. The period 2021 is the census year.",
                "County level only: INS publishes the period of construction per county and residence environment (urban, rural), not per municipality. Clar reads each county's total row, its four type rows, and its URBAN and RURAL rows with their four type rows, each with the total and the eleven period columns. Bucharest is one county-level sheet with no RURAL row (no rural value is published for it).",
                "Residential buildings exclude collective living quarters (INS note 1 of the table).",
                "Every count is INS's. Clar sums INS's periods for three indicators (built before 1991, built after 2010, known period) and checks that every block's periods add up to its total, that the types and urban plus rural add up to the place's value in each column, and that the counties add up to the country in each column. Differences are reported, never corrected.",
                "Shares of buildings built before 1991 and after 2010 are computed against the buildings whose construction period is known; INS gives no period for a few percent of buildings.",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>Turns the workbook's sheets (ROMANIA first, then one per county) into observations and checks every total.</summary>
    public static List<Observation> Match(IReadOnlyList<Worksheet> sheets, GeographyReference geography, IssueLog issues)
    {
        var observations = new List<Observation>();
        var national = sheets.FirstOrDefault(s => NameNormalizer.Key(s.Name) == "ROMANIA")
            ?? throw new InvalidDataException("Census table 7.8: no sheet ROMANIA.");
        var nationalRow = Read(national.Rows);
        Check(nationalRow, "ROMANIA", issues);

        var sums = Blocks(nationalRow).ToDictionary(b => b.Name, b => new double[b.Values.Count], StringComparer.Ordinal);
        var matched = 0;
        foreach (var sheet in sheets.Where(s => !ReferenceEquals(s, national)))
        {
            var row = Read(sheet.Rows);
            var match = geography.Matcher.MatchName(GeoLevels.Nuts3, row.Label);
            if (match.Entity is not { } county)
            {
                issues.Warning(IssueCodes.GeoUnmatched, $"County sheet '{sheet.Name}' (row '{row.Label}') matches no county; its buildings are left out.");
                continue;
            }

            matched++;
            Check(row, county.Name, issues);
            foreach (var (name, values) in Blocks(row))
            {
                for (var i = 0; i < values.Count; i++)
                {
                    sums[name][i] += values[i] ?? double.NaN;
                }
            }

            observations.AddRange(ObservationsOf(row, county.Id, county.Name, issues));
        }

        var counties = geography.AtLevel(GeoLevels.Nuts3).Count();
        if (matched != counties)
        {
            issues.Warning(IssueCodes.GeoUnmatched, $"The census table has {matched} matched counties; the geography has {counties}.");
        }

        foreach (var (name, values) in Blocks(nationalRow))
        {
            for (var i = 0; i < values.Count; i++)
            {
                if (values[i] is { } value && Math.Abs(sums[name][i] - value) > 0.5)
                {
                    issues.Warning(IssueCodes.ValueInvalid,
                        $"{ColumnLabel(name, i)}: the national value ({Format(value)}) differs from the sum of the county rows ({Format(sums[name][i])}).");
                }
            }
        }

        observations.AddRange(ObservationsOf(nationalRow, geography.CountryCode, "ROMANIA", issues));
        return observations;
    }

    /// <summary>
    /// Reads the first data row of a sheet (the place's total over urban and rural) and the four type rows under it:
    /// the row after the column-number row ("A", "1" … "12"), then the rows "1. CASA INDIVIDUALA" … "4. BLOC DE APARTAMENTE"
    /// before the first "URBAN" row. Throws when the periods are not the ten periods of the table, in order.
    /// </summary>
    public static BuildingAgeRow Read(IReadOnlyList<string[]> rows)
    {
        var numbers = Enumerable.Range(0, rows.Count).FirstOrDefault(
            i => Cell(rows[i], 0) == "A" && Cell(rows[i], 1) == "1" && Cell(rows[i], 1 + PeriodColumns.Count) == (1 + PeriodColumns.Count).ToString(CultureInfo.InvariantCulture),
            -1);
        if (numbers < 0)
        {
            throw new InvalidDataException("Census table 7.8: no column-number row (A, 1 … 12).");
        }

        var header = rows.Take(numbers).LastOrDefault(r => NameNormalizer.Key(Cell(r, 2)) == "INAINTE DE 1919");
        if (header is null
            || NameNormalizer.Key(Cell(header, 3)) != "1919 1945"
            || NameNormalizer.Key(Cell(header, 11)) != "2016 2021"
            || !NameNormalizer.Key(Cell(header, 12)).StartsWith("INFORMATIE NEDISPONIBILA", StringComparison.Ordinal))
        {
            throw new InvalidDataException("Census table 7.8: the periods are not 'before 1919' … '2016–2021', 'information not available'.");
        }

        var first = Enumerable.Range(numbers + 1, rows.Count - numbers - 1).FirstOrDefault(i => !string.IsNullOrWhiteSpace(Cell(rows[i], 0)), -1);
        if (first < 0)
        {
            throw new InvalidDataException("Census table 7.8: no place row after the column numbers.");
        }

        var place = rows[first];
        var types = new List<double?>();
        var typePeriods = new List<IReadOnlyList<double?>>();
        for (var t = 0; t < TypeRows.Count; t++)
        {
            var wanted = TypeKey(t);
            var row = rows.Skip(first + 1)
                .TakeWhile(r => NameNormalizer.Key(Cell(r, 0)) is not ("URBAN" or "RURAL"))
                .FirstOrDefault(r => NameNormalizer.Key(Cell(r, 0)).StartsWith(wanted, StringComparison.Ordinal))
                ?? throw new InvalidDataException($"Census table 7.8: no row '{wanted}' under {Cell(place, 0)}.");
            var vector = Vector(row);
            typePeriods.Add(vector);
            types.Add(vector[0]);
        }

        int EnvironmentRow(string key) => Enumerable.Range(first + 1, rows.Count - first - 1).FirstOrDefault(i => NameNormalizer.Key(Cell(rows[i], 0)) == key, -1);
        IReadOnlyList<double?>? Environment(string key) => EnvironmentRow(key) is var i and >= 0 ? Vector(rows[i]) : null;

        // The four type rows under an environment row, up to the next environment row or the end of the sheet.
        IReadOnlyList<IReadOnlyList<double?>>? EnvironmentTypes(string key)
        {
            var start = EnvironmentRow(key);
            if (start < 0)
            {
                return null;
            }

            var section = rows.Skip(start + 1).TakeWhile(r => NameNormalizer.Key(Cell(r, 0)) is not ("URBAN" or "RURAL")).ToList();
            return [.. Enumerable.Range(0, TypeRows.Count).Select(t => Vector(section.FirstOrDefault(r => NameNormalizer.Key(Cell(r, 0)).StartsWith(TypeKey(t), StringComparison.Ordinal))
                ?? throw new InvalidDataException($"Census table 7.8: no row '{TypeKey(t)}' under {key} of {Cell(place, 0)}.")))];
        }

        return new BuildingAgeRow(Cell(place, 0), Count(place, 1), [.. Enumerable.Range(2, PeriodColumns.Count).Select(c => Count(place, c))], types,
            typePeriods, Environment("URBAN"), Environment("RURAL"), EnvironmentTypes("URBAN"), EnvironmentTypes("RURAL"));
    }

    /// <summary>Columns 1–12 of a row: total, then the ten periods and "not available".</summary>
    private static List<double?> Vector(string[] row) => [.. Enumerable.Range(1, 1 + PeriodColumns.Count).Select(c => Count(row, c))];

    /// <summary>The row's blocks of 12 values that each add up within themselves and across counties: the place, each type, urban, rural.</summary>
    private static List<(string Name, IReadOnlyList<double?> Values)> Blocks(BuildingAgeRow row) =>
    [
        ("all", [row.Total, .. row.Periods]),
        .. row.TypePeriods.Select((v, i) => (TypeRows[i].Id, v)),
        .. row.Urban is null ? [] : new[] { ("urban", row.Urban) },
        .. row.Rural is null ? [] : new[] { ("rural", row.Rural) },
        .. (row.UrbanTypes ?? []).Select((v, i) => ($"urban {TypeRows[i].Id}", v)),
        .. (row.RuralTypes ?? []).Select((v, i) => ($"rural {TypeRows[i].Id}", v)),
    ];

    private static string ColumnLabel(string block, int column)
    {
        var col = column == 0 ? "total" : PeriodColumns[column - 1].Label;
        return block == "all" ? (column == 0 ? "Total" : col) : $"{block}, {col}";
    }

    private static string TypeKey(int index) => index switch
    {
        0 => "1 CASA INDIVIDUALA",
        1 => "2 CASA CUPLATA",
        2 => "3 CASA INSIRUITA",
        _ => "4 BLOC DE APARTAMENTE",
    };

    private static IEnumerable<Observation> ObservationsOf(BuildingAgeRow row, string geoId, string name, IssueLog issues)
    {
        if (row.Total is { } total)
        {
            yield return new Observation(Total.Id, geoId, Period, total);
        }
        else
        {
            issues.Warning(IssueCodes.ValueInvalid, $"{name}: the total of residential buildings is hidden; no value.", geoId);
        }

        for (var i = 0; i < Periods.Count; i++)
        {
            if (row.Periods[i] is { } value)
            {
                yield return new Observation(Periods[i].Id, geoId, Period, value);
            }
            else
            {
                issues.Info("value.confidential", $"{name}: the buildings of period {PeriodColumns[i].Label} are confidential in the source (\"*\"); no value.", geoId);
            }
        }

        for (var i = 0; i < Types.Count; i++)
        {
            if (row.Types[i] is { } value)
            {
                yield return new Observation(Types[i].Id, geoId, Period, value);
            }
            else
            {
                issues.Info("value.confidential", $"{name}: the buildings of type {TypeRows[i].Term} are confidential in the source (\"*\"); no value.", geoId);
            }
        }

        for (var t = 0; t < TypeRows.Count; t++)
        {
            for (var c = 0; c < PeriodColumns.Count; c++)
            {
                if (row.TypePeriods[t][1 + c] is { } value)
                {
                    yield return new Observation(TypePeriodIndicators[t * PeriodColumns.Count + c].Id, geoId, Period, value);
                }
                else
                {
                    issues.Info("value.confidential", $"{name}: the buildings of type {TypeRows[t].Term}, period {PeriodColumns[c].Label}, are confidential in the source (\"*\"); no value.", geoId);
                }
            }
        }

        var environments = new[] { row.Urban, row.Rural };
        for (var e = 0; e < environments.Length; e++)
        {
            if (environments[e] is null)
            {
                issues.Info("value.no_row", $"{name}: the sheet has no {Environments[e].Key.ToUpperInvariant()} row; no value for {Environments[e].Name}.", geoId);
                continue;
            }

            for (var c = 0; c <= PeriodColumns.Count; c++)
            {
                if (environments[e]![c] is { } value)
                {
                    yield return new Observation(EnvironmentIndicators[e * (1 + PeriodColumns.Count) + c].Id, geoId, Period, value);
                }
                else
                {
                    issues.Info("value.confidential", $"{name}: {Environments[e].Name}, {(c == 0 ? "total" : PeriodColumns[c - 1].Label)}, is confidential in the source (\"*\"); no value.", geoId);
                }
            }
        }

        var environmentTypes = new[] { row.UrbanTypes, row.RuralTypes };
        for (var e = 0; e < environmentTypes.Length; e++)
        {
            if (environmentTypes[e] is not { } typed)
            {
                continue;
            }

            for (var t = 0; t < TypeRows.Count; t++)
            {
                for (var c = 0; c <= PeriodColumns.Count; c++)
                {
                    if (typed[t][c] is { } value)
                    {
                        yield return new Observation(EnvironmentTypeIndicators[((e * TypeRows.Count) + t) * (1 + PeriodColumns.Count) + c].Id, geoId, Period, value);
                    }
                    else
                    {
                        issues.Info("value.confidential", $"{name}: {Environments[e].Name}, type {TypeRows[t].Term}, {(c == 0 ? "total" : PeriodColumns[c - 1].Label)}, is confidential in the source (\"*\"); no value.", geoId);
                    }
                }
            }
        }

        foreach (var (indicator, first, last) in Derived)
        {
            var parts = row.Periods.Skip(first).Take(last - first + 1).ToList();
            if (parts.Any(p => p is null))
            {
                issues.Info("value.confidential", $"{name}: {parts.Count(p => p is null)} periods of {indicator.Name.ToLowerInvariant()} are confidential in the source; no value for it.", geoId);
                continue;
            }

            yield return new Observation(indicator.Id, geoId, Period, parts.Sum(p => p!.Value));
        }
    }

    /// <summary>The periods and the types must each add up to the total (checked when nothing is hidden); differences are reported, never fixed.</summary>
    private static void Check(BuildingAgeRow row, string name, IssueLog issues)
    {
        if (row.Total is not { } total)
        {
            return;
        }

        if (row.Periods.All(p => p is not null) && Math.Abs(row.Periods.Sum(p => p!.Value) - total) > 0.5)
        {
            issues.Warning(IssueCodes.ValueInvalid, $"{name}: the construction periods add up to {Format(row.Periods.Sum(p => p!.Value))}, not to the total {Format(total)}.");
        }

        if (row.Types.All(t => t is not null) && Math.Abs(row.Types.Sum(t => t!.Value) - total) > 0.5)
        {
            issues.Warning(IssueCodes.ValueInvalid, $"{name}: the building types add up to {Format(row.Types.Sum(t => t!.Value))}, not to the total {Format(total)}.");
        }

        // Each of INS's other blocks must add up: periods to its own total, and types, then urban + rural, to the place's column.
        var all = Blocks(row);
        foreach (var (block, values) in all.Skip(1))
        {
            if (values[0] is { } blockTotal && values.Skip(1).All(v => v is not null) && Math.Abs(values.Skip(1).Sum(v => v!.Value) - blockTotal) > 0.5)
            {
                issues.Warning(IssueCodes.ValueInvalid, $"{name}, {block}: the construction periods add up to {Format(values.Skip(1).Sum(v => v!.Value))}, not to its total {Format(blockTotal)}.");
            }
        }

        var place = all[0].Values;
        for (var c = 0; c < place.Count; c++)
        {
            var types = all.Skip(1).Take(TypeRows.Count).Select(b => b.Values[c]).ToList();
            if (place[c] is { } value && types.All(v => v is not null) && Math.Abs(types.Sum(v => v!.Value) - value) > 0.5)
            {
                issues.Warning(IssueCodes.ValueInvalid, $"{name}, {ColumnLabel("all", c)}: the building types add up to {Format(types.Sum(v => v!.Value))}, not to {Format(value)}.");
            }

            foreach (var (envName, envTypes, env) in new[] { ("urban", row.UrbanTypes, row.Urban), ("rural", row.RuralTypes, row.Rural) })
            {
                if (envTypes is null || env?[c] is not { } envValue || !envTypes.All(v => v[c] is not null))
                {
                    continue;
                }

                var sum = envTypes.Sum(v => v[c]!.Value);
                if (Math.Abs(sum - envValue) > 0.5)
                {
                    issues.Warning(IssueCodes.ValueInvalid, $"{name}, {envName}, {ColumnLabel("all", c)}: the building types add up to {Format(sum)}, not to {Format(envValue)}.");
                }
            }

            for (var t = 0; t < TypeRows.Count; t++)
            {
                if (row.TypePeriods[t][c] is { } typeValue && row.UrbanTypes?[t][c] is { } u && row.RuralTypes?[t][c] is var r
                    && Math.Abs(u + (r ?? 0) - typeValue) > 0.5)
                {
                    issues.Warning(IssueCodes.ValueInvalid, $"{name}, {TypeRows[t].Id}, {ColumnLabel("all", c)}: urban and rural add up to {Format(u + (r ?? 0))}, not to {Format(typeValue)}.");
                }
            }

            if (place[c] is { } v2 && row.Urban?[c] is { } urban && Math.Abs(urban + (row.Rural?[c] ?? 0) - v2) > 0.5)
            {
                issues.Warning(IssueCodes.ValueInvalid, $"{name}, {ColumnLabel("all", c)}: urban and rural add up to {Format(urban + (row.Rural?[c] ?? 0))}, not to {Format(v2)}.");
            }
        }
    }

    private static double? Count(string[] row, int column)
    {
        var text = Cell(row, column);
        return text switch
        {
            "*" or "" => null,
            "-" => 0,
            _ when Numbers.TryParseFinite(text, out var v) && v >= 0 && v == Math.Floor(v) => v,
            _ => throw new InvalidDataException($"Census table 7.8: '{Cell(row, 0)}' column {column} holds '{text}', not a count."),
        };
    }

    private static string Cell(string[] row, int index) => index < row.Length ? row[index].Trim() : "";

    private static string Format(double value) => value.ToString("0.##", CultureInfo.InvariantCulture);
}
