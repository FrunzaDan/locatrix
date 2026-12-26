using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;

/// <summary>
/// A census table published per UAT through <see cref="CensusTableBuilder"/> (ADR-0060): its number on the results page,
/// sheet, layout, the header words that find its header row, one indicator per data column (in INS's order) and the
/// additions the columns of every row must satisfy. Every indicator is a count of residents (unit "persons", sum, no
/// decimals).
/// </summary>
/// <param name="Table">The table's number on the results page, such as "5.29".</param>
/// <param name="Sheet">The sheet of an .xls file, when the table is not the first.</param>
/// <param name="Layout"><c>county-rows</c>, <c>urban-rural-columns</c> or <c>regions</c> (<see cref="CensusTableLayout"/>).</param>
/// <param name="HeaderWords">Words that appear in the header row; the first row holding them all is the header.</param>
/// <param name="Identities">Columns that add up within every row: a total and its parts, by indicator id.</param>
/// <param name="XlsxSheet">The 0-based worksheet of an .xlsx file.</param>
/// <param name="OneConfidentialIssue">Report the confidential cells of all columns in one issue instead of one per column.</param>
/// <param name="Columns">
/// The table's number of data columns, when not every one is an indicator: each indicator then names its own columns, and
/// <paramref name="ColumnSums"/> takes the place of <paramref name="Identities"/>.
/// </param>
/// <param name="ColumnSums">With <paramref name="Columns"/>: columns (from 1) that add up within every row.</param>
public sealed record CensusTableSpecFile(
    string Kind,
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Category,
    IReadOnlyList<string> Tags,
    string Table,
    string Layout,
    IReadOnlyList<string> HeaderWords,
    IReadOnlyList<CensusIndicatorSpecFile> Indicators,
    IReadOnlyList<CensusIdentitySpecFile> Identities,
    IReadOnlyList<LocalisedText> Notes,
    string? Sheet = null,
    int XlsxSheet = 0,
    bool OneConfidentialIssue = false,
    int? Columns = null,
    IReadOnlyList<CensusColumnSumSpecFile>? ColumnSums = null,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>
/// One data column of a census table, or the sum of <paramref name="Columns"/> (INS's numbers, from 1) when the file gives
/// the table's number of columns. <paramref name="PartOf"/> names the indicator it is a part of.
/// </summary>
public sealed record CensusIndicatorSpecFile(
    string Id, LocalisedText Name, LocalisedText Description, string? Sensitivity = null, string? PartOf = null, string? Direction = null,
    IReadOnlyList<int>? Columns = null);

/// <summary>A column that equals the sum of other columns in every row (checked where nothing is hidden).</summary>
public sealed record CensusIdentitySpecFile(string Total, IReadOnlyList<string> Parts);

/// <summary>A column (from 1) that equals the sum of other columns in every row (checked where nothing is hidden).</summary>
public sealed record CensusColumnSumSpecFile(int Total, IReadOnlyList<int> Parts);

/// <summary>The spec kind <c>census-table</c> (ADR-0060): one <see cref="CensusTableBuilder"/> per file.</summary>
public sealed class CensusTableKind : SpecKind<CensusTableSpecFile, CensusTableSpec>
{
    private static readonly IReadOnlyDictionary<string, CensusTableLayout> Layouts = new Dictionary<string, CensusTableLayout>(StringComparer.Ordinal)
    {
        ["county-rows"] = CensusTableLayout.CountyRows,
        ["urban-rural-columns"] = CensusTableLayout.UrbanRuralColumns,
        ["regions"] = CensusTableLayout.Regions,
    };

    private static readonly LocalisedText Persons = new(new Dictionary<string, string>(StringComparer.Ordinal) { [LocalisedText.English] = "persons" });

    public override string Kind => "census-table";

    protected override SpecFileResult Read(CensusTableSpecFile file, SpecFileChecker check)
    {
        check.Common(file.Id, file.Category, file.Tags);
        check.That(!string.IsNullOrWhiteSpace(file.Table), "'table' is empty.");
        check.That(Layouts.ContainsKey(file.Layout), $"unknown layout '{file.Layout}'; known: {string.Join(", ", Layouts.Keys)}.");
        check.That(file.HeaderWords.Count > 0 && file.HeaderWords.All(w => !string.IsNullOrWhiteSpace(w)), "'headerWords' needs at least one word.");
        check.That(file.XlsxSheet >= 0, "'xlsxSheet' must be 0 or more.");
        check.That(file.Indicators.Count > 0, "'indicators' is empty.");
        check.Unique(file.Indicators.Select(i => i.Id), "indicator id");
        var ids = file.Indicators.Select(i => i.Id).ToList();

        var indicators = file.Indicators.Select(i =>
        {
            check.That(i.PartOf is null || ids.Contains(i.PartOf), $"indicator {i.Id}: 'partOf' '{i.PartOf}' is no indicator of the file.");
            return check.Indicator(i.Id, i.Name, i.Description, Persons, Aggregation.Sum, 0, null, i.Direction)
                with
            { Sensitivity = check.SensitivityOf(i.Id, i.Sensitivity, i.Direction), PartOf = i.PartOf };
        }).ToList();

        var identities = file.Identities.Select(x =>
        {
            check.That(ids.Contains(x.Total) && x.Parts.Count > 0 && x.Parts.All(ids.Contains), $"identity of '{x.Total}': the total and every part must be indicators of the file.");
            return (Total: ids.IndexOf(x.Total), Parts: x.Parts.Select(p => ids.IndexOf(p)).ToArray());
        }).ToList();

        IReadOnlyList<int[]>? groups = null;
        if (file.Columns is { } columns)
        {
            bool Known(IEnumerable<int> numbers) => numbers.All(c => c >= 1 && c <= columns);
            check.That(file.Identities.Count == 0, "'identities' is for tables whose every column is an indicator; use 'columnSums' with 'columns'.");
            check.That(file.Indicators.All(i => i.Columns is { Count: > 0 } own && Known(own)), $"with 'columns', every indicator names its own columns, from 1 to {columns}.");
            check.Unique(file.Indicators.SelectMany(i => i.Columns ?? []).Select(c => c.ToString(System.Globalization.CultureInfo.InvariantCulture)), "indicator column");
            check.That((file.ColumnSums ?? []).All(s => s.Parts.Count > 0 && Known([s.Total, .. s.Parts])), $"'columnSums' names a column outside 1 to {columns}.");
            groups = [.. file.Indicators.Select(i => (i.Columns ?? []).Select(c => c - 1).ToArray())];
            identities = [.. (file.ColumnSums ?? []).Select(s => (Total: s.Total - 1, Parts: s.Parts.Select(p => p - 1).ToArray()))];
        }
        else
        {
            check.That(file.ColumnSums is null && file.Indicators.All(i => i.Columns is null), "'columnSums' and an indicator's 'columns' need the table's 'columns'.");
        }

        var spec = new CensusTableSpec(
            file.Id, file.Table, file.Sheet, Layouts[file.Layout], file.HeaderWords,
            check.Text(file.Title, "title"), check.Text(file.Description, "description"), file.Category, file.Tags,
            indicators, identities, [.. file.Notes.Select((n, index) => check.Text(n, $"notes[{index}]"))],
            file.XlsxSheet, file.OneConfidentialIssue, file.Columns, groups);
        return new SpecFileResult(file.Id, file.Category, spec, indicators);
    }

    protected override void AddBuilders(IServiceCollection services, IReadOnlyList<CensusTableSpec> specs)
    {
        foreach (var spec in specs)
        {
            services.AddSingleton<IDatasetBuilder>(new CensusTableBuilder(spec));
        }
    }
}
