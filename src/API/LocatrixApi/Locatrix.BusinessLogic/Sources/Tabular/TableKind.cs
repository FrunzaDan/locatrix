using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Microsoft.Extensions.DependencyInjection;
using static Locatrix.BusinessLogic.Core.Specs.DatasetSpecLoader;

namespace Locatrix.BusinessLogic.Sources.Tabular;

/// <summary>
/// The <c>table</c> spec files (ADR-0061): a CSV, XLSX, XLS or ODS file (a URL or a CKAN resource; one file, or one per
/// period) whose rows are places and whose columns are indicators, read into a <see cref="TableSpec"/> and built by one
/// <see cref="TableBuilder"/> per file. Closed on purpose: anything that needs logic stays a bespoke builder.
/// </summary>
public sealed class TableKind : SpecKind<TableSpecFile, TableSpec>
{
    /// <summary>The <c>kind</c> member of these files.</summary>
    public const string Name = "table";

    /// <summary>How the place column is read.</summary>
    public static IReadOnlyList<string> Schemes { get; } = ["county-code", "id", "local-code", "name", "nuts"];

    public override string Kind => Name;

    protected override SpecFileResult Read(TableSpecFile file, SpecFileChecker check)
    {
        check.Common(file.Id, file.Category, file.Tags);
        check.That(SourceFiles.Embedded.Any(s => s.Id == file.Source), $"'source' '{file.Source}' is no source file's id.");
        check.That(KnownResolutions.Contains(file.TemporalResolution),
            $"unknown temporalResolution '{file.TemporalResolution}'; known: {string.Join(", ", KnownResolutions.Order(StringComparer.Ordinal))}.");
        var inputs = Inputs(file, check);
        CheckFormat(file.Format, check);
        CheckGeo(file.Geo, check);

        check.That(file.Indicators.Count > 0, "'indicators' is empty.");
        check.Unique(file.Indicators.Select(i => i.Id), "indicator id");
        check.Unique([file.Geo.Column, .. OptionalColumns(file), .. file.Indicators.Select(i => i.Column)], "column");
        check.That(file.Indicators.All(i => !string.IsNullOrWhiteSpace(i.Column)), "an indicator has an empty 'column'.");
        foreach (var i in file.Indicators.Where(i => i.Categories is not null))
        {
            check.That(i.Categories!.Count > 1, $"indicator {i.Id}: 'categories' needs at least two.");
            check.Unique(i.Categories.Select(c => c.Code.ToString(System.Globalization.CultureInfo.InvariantCulture)), $"indicator {i.Id}: category code");
            check.That(i.Aggregation == Aggregation.None && i.Decimals == 0 && i.Direction is null, $"indicator {i.Id}: a categorical indicator has aggregation none, 0 decimals and no direction.");
        }

        var derived = file.Geo.SumUp ? LevelsAbove(file.Geo.Level) : [];
        var indicators = file.Indicators
            .Select(i => new TableIndicator(
                i.Column,
                check.Indicator(i.Id, i.Name, i.Description, i.Unit, i.Aggregation, i.Decimals, null, i.Direction) with
                {
                    DerivedLevels = i.Aggregation == Aggregation.Sum ? derived : [],
                    Kind = check.IndicatorKindOf(i.Id, i.Kind, i.Scenario),
                    Scenario = i.Scenario,
                    Sensitivity = check.SensitivityOf(i.Id, i.Sensitivity, i.Direction),
                    MoneyBasis = check.MoneyBasisOf(i.Id, i.MoneyBasis),
                    Concept = check.ConceptOf(i.Id, i.Concept),
                    Reference = check.ReferenceOf(i.Id, i.Reference),
                    Categories = i.Categories?.Select(c => new ValueCategory(c.Code, check.Text(c.Label, $"indicator {i.Id} category {c.Code}"))).ToList(),
                },
                i.AllowNegative))
            .ToList();

        var spec = new TableSpec(
            file.Id, check.Text(file.Title, "title"), check.Text(file.Description, "description"), file.Category, file.Tags, file.Source,
            inputs, file.Format, file.Geo, file.Period, file.TemporalResolution, check.Text(file.UpdateFrequency, "updateFrequency"), indicators,
            [.. (file.Notes ?? []).Select((n, index) => check.Text(n, $"notes[{index}]"))]);
        return new SpecFileResult(file.Id, file.Category, spec, [.. indicators.Select(i => i.Definition)], file.Checks);
    }

    protected override void AddBuilders(IServiceCollection services, IReadOnlyList<TableSpec> specs)
    {
        foreach (var spec in specs)
        {
            services.AddSingleton<IDatasetBuilder>(_ => new TableBuilder(spec));
        }
    }

    /// <summary>The levels a <c>sumUp</c> fills from the rows' level: lau → nuts3 and country; nuts3 → country.</summary>
    public static IReadOnlyList<string> LevelsAbove(string level) => level switch
    {
        GeoLevels.Lau => [GeoLevels.Nuts3, GeoLevels.Country],
        GeoLevels.Nuts3 => [GeoLevels.Country],
        _ => [],
    };

    private static List<TablePeriodInput> Inputs(TableSpecFile file, SpecFileChecker check)
    {
        check.That((file.Input is null) != (file.Inputs is null), "needs exactly one of 'input' (one file) and 'inputs' (one file per period).");
        if (file.Input is { } input)
        {
            TabularInput.Check(input, check, "input: ");
            check.That(file.Period is { } p && (p.Column is null) != (p.Year is null), "'period' needs exactly one of 'column' and 'year' with one 'input'.");
            check.That(file.Period?.Year is null or >= 1800 and <= 2100, $"'period' year {file.Period?.Year} is not a plausible year.");
            check.That(file.Period?.Column is null || !string.IsNullOrWhiteSpace(file.Period.Column), "'period' column is empty.");
            return [new TablePeriodInput(null, input)];
        }

        check.That(file.Period is null, "'period' is not allowed with 'inputs': each input names its period.");
        check.That(file.Inputs!.Count > 0, "'inputs' is empty.");
        check.Unique(file.Inputs.Select(i => i.Period), "inputs period");
        foreach (var each in file.Inputs)
        {
            check.That(TablePeriods.Read(each.Period) == each.Period, $"inputs period '{each.Period}' is not a year, quarter (2024-Q2), month (2024-06) or school year (2024-2025).");
            TabularInput.Check(each.Input, check, $"inputs {each.Period}: ");
        }

        return [.. file.Inputs.Select(i => new TablePeriodInput(i.Period, i.Input))];
    }

    private static void CheckFormat(TableFormatSpecFile format, SpecFileChecker check)
    {
        check.That(TableFileReader.Types.Contains(format.Type), $"unknown format type '{format.Type}'; known: {string.Join(", ", TableFileReader.Types)}.");
        check.That(format.HeaderRow >= 1, "'headerRow' counts from 1.");
        check.That(format.Sheet is null || format.Type is "xls" or "xlsx", "'sheet' is only for xls and xlsx (an ods file is read from its first sheet).");
        check.That(format.Delimiter is null || (format.Type == "csv" && format.Delimiter.Length == 1), "'delimiter' is one character, for csv only.");
        check.That(format.Encoding is null || (format.Type == "csv" && TableFileReader.Encodings.Contains(format.Encoding)),
            $"'encoding' is for csv only, one of {string.Join(", ", TableFileReader.Encodings)}.");
    }

    private static void CheckGeo(TableGeoSpecFile geo, SpecFileChecker check)
    {
        check.That(!string.IsNullOrWhiteSpace(geo.Column), "'geo' column is empty.");
        check.That(Schemes.Contains(geo.Scheme), $"unknown geo scheme '{geo.Scheme}'; known: {string.Join(", ", Schemes)}.");
        check.That(KnownLevels.Contains(geo.Level), $"unknown geo level '{geo.Level}'; known: {string.Join(", ", KnownLevels.Order(StringComparer.Ordinal))}.");
        check.That(geo.Scheme != "local-code" || geo.Level == GeoLevels.Lau, "geo scheme local-code is for level lau.");
        check.That(geo.Scheme != "county-code" || geo.Level == GeoLevels.Nuts3, "geo scheme county-code is for level nuts3.");
        check.That(geo.ParentColumn is null || (geo.Scheme == "name" && !string.IsNullOrWhiteSpace(geo.ParentColumn)), "'parentColumn' is only for geo scheme name.");
        check.That(geo.Places is null || geo.Places.Count > 0, "'places' is empty.");
        check.That((geo.Places ?? new Dictionary<string, string>()).All(p => p.Key.Trim().Length > 0 && p.Value.Trim().Length > 0), "'places' has an empty label or place id.");
        check.That(!geo.SumUp || LevelsAbove(geo.Level).Count > 0, "'sumUp' is for geo level lau or nuts3.");
    }

    private static IEnumerable<string> OptionalColumns(TableSpecFile file) =>
        new[] { file.Geo.ParentColumn, file.Period?.Column }.OfType<string>();
}

/// <summary>A <c>table</c> file as its builder takes it (texts in English; translations collected by the loader).</summary>
/// <param name="Inputs">One input (period null: <see cref="Period"/> applies) or one per period.</param>
public sealed record TableSpec(
    string DatasetId,
    string Title,
    string Description,
    string Category,
    IReadOnlyList<string> Tags,
    string SourceId,
    IReadOnlyList<TablePeriodInput> Inputs,
    TableFormatSpecFile Format,
    TableGeoSpecFile Geo,
    TablePeriodSpecFile? Period,
    string TemporalResolution,
    string UpdateFrequency,
    IReadOnlyList<TableIndicator> Indicators,
    IReadOnlyList<string> Notes);

/// <summary>One input of a table: the period of its rows (null: the spec's period rule) and where it comes from.</summary>
public sealed record TablePeriodInput(string? Period, TabularInputSpecFile Input);

/// <summary>One indicator of a table: the header text of its column and its definition.</summary>
public sealed record TableIndicator(string Column, IndicatorDefinition Definition, bool AllowNegative);
