using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Specs;

namespace Locatrix.BusinessLogic.Sources.Tabular;

/// <summary>
/// A <c>table</c> spec file (ADR-0061): one table file (or one per period) whose rows are places, with a place column, a
/// period and one column per indicator. Closed: no expressions, joins or computed columns (R-14).
/// </summary>
/// <param name="Source">The id of the source the file comes from (a <c>*.source.json</c>).</param>
/// <param name="Input">The one file to read; with it, <paramref name="Period"/> says which period each row is.</param>
/// <param name="Inputs">One file per period instead of <paramref name="Input"/> (then no <paramref name="Period"/>).</param>
/// <param name="Notes">Published as the dataset's notes, in order.</param>
public sealed record TableSpecFile(
    string Kind,
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Category,
    IReadOnlyList<string> Tags,
    string Source,
    TableFormatSpecFile Format,
    TableGeoSpecFile Geo,
    string TemporalResolution,
    LocalisedText UpdateFrequency,
    IReadOnlyList<TableIndicatorSpecFile> Indicators,
    TabularInputSpecFile? Input = null,
    IReadOnlyList<TablePeriodInputSpecFile>? Inputs = null,
    TablePeriodSpecFile? Period = null,
    IReadOnlyList<LocalisedText>? Notes = null,
    SpecChecksFile? Checks = null,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>One file of a table published per period: the period its rows are and where to get it.</summary>
public sealed record TablePeriodInputSpecFile(string Period, TabularInputSpecFile Input);

/// <summary>How the file is read: its type, the sheet (workbooks), the header row and, for CSV, delimiter and encoding.</summary>
/// <param name="Type">csv, xlsx, xls or ods.</param>
/// <param name="Sheet">The worksheet's name (xls, xlsx); absent: the first sheet.</param>
/// <param name="HeaderRow">The row (from 1) that names the columns; the data rows follow it.</param>
/// <param name="Delimiter">CSV only: one character (default ',').</param>
/// <param name="Encoding">CSV only: utf-8 (default), windows-1250, windows-1252 or iso-8859-2.</param>
public sealed record TableFormatSpecFile(string Type, string? Sheet = null, int HeaderRow = 1, string? Delimiter = null, string? Encoding = null);

/// <summary>Which column names the place of a row, and how.</summary>
/// <param name="Column">The header text of the place column.</param>
/// <param name="Scheme">
/// id (the place id), local-code (the municipality's or one of its localities' national code; level lau), county-code
/// (level nuts3), nuts (the NUTS code) or name (the name, matched within <paramref name="ParentColumn"/>'s place if given).
/// </param>
/// <param name="Level">The level of the places in the column.</param>
/// <param name="ParentColumn">Scheme name only: the column naming the parent place (matched by name one level up).</param>
/// <param name="Places">Labels of the place column that name a place directly (label → place id), e.g. "TOTAL" → the country.</param>
/// <param name="SumUp">
/// Indicators with aggregation sum get the values of the levels above as sums of the rows' places, where every place of the
/// parent has one (lau → nuts3 and country; nuts3 → country); a value the file itself gives is kept and compared.
/// </param>
public sealed record TableGeoSpecFile(
    string Column, string Scheme, string Level, string? ParentColumn = null, IReadOnlyDictionary<string, string>? Places = null, bool SumUp = false);

/// <summary>The period of every row: a column (a year, "2024-Q2", "2024-06" or a school year "2024-2025") or one fixed year.</summary>
public sealed record TablePeriodSpecFile(string? Column = null, int? Year = null);

/// <summary>One indicator: the header text of its column and the indicator's members as the other kinds take them.</summary>
/// <param name="AllowNegative">Values below zero are valid (a balance); otherwise they are reported and left out.</param>
/// <param name="Categories">The column holds codes, not amounts (DEGURBA's 1, 2, 3): what each says. A code not listed is reported and left out.</param>
public sealed record TableIndicatorSpecFile(
    string Column,
    string Id,
    LocalisedText Name,
    LocalisedText Description,
    LocalisedText Unit,
    string Aggregation,
    int Decimals,
    string? Direction = null,
    bool AllowNegative = false,
    string? Kind = null,
    string? Scenario = null,
    string? Sensitivity = null,
    string? MoneyBasis = null,
    string? Concept = null,
    CitedReferenceSpecFile? Reference = null,
    IReadOnlyList<TableCategorySpecFile>? Categories = null);

/// <summary>One value of a categorical indicator: the whole number the column holds and the words published for it.</summary>
public sealed record TableCategorySpecFile(int Code, LocalisedText Label);
