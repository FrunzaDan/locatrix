using System.Text;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Tabular;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Sources.Tabular;

/// <summary>Rows of a <c>points</c> file to overlay features (ADR-0061): values as declared, every problem reported.</summary>
public class PointsOverlayBuilderTests
{
    private static readonly GeographyReference Geography = new("AA", "test", "test://AA",
    [
        new GeoEntity("AA", "AA", GeoLevels.Country, "AA", null, RomanianCodes.Of()),
        new GeoEntity("AA1", "AA", GeoLevels.Nuts3, "Province", "AA", RomanianCodes.Of()),
        new GeoEntity("AA_1", "AA", GeoLevels.Lau, "Town", "AA1", RomanianCodes.Of()),
    ]);

    /// <summary>The town covers the box 20–30 °E, 40–50 °N.</summary>
    private static readonly LowestLevelLocator Locator = new(
        new Dictionary<string, Geometry> { ["AA_1"] = new GeometryFactory().ToGeometry(new Envelope(20, 30, 40, 50)) }, Geography);

    [Fact]
    public void Real_rows_of_the_wastewater_file_keep_the_published_values()
    {
        // Three rows of ANAR's "UWWTD Art.15 Statii de epurare 2022" (data.gov.ro), bytes as downloaded on 2026-12-06.
        var spec = DatasetSpecs.Embedded.Of<PointsSpec>().Single(s => s.Id == "ro-wastewater-plants");
        var bytes = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Fixtures", "anar-uwwtd-plants-2022-sample.csv"));
        var rows = PointsReader.Read(bytes, spec.Format, [.. spec.Columns.Select(c => c.Column), spec.IdColumn, spec.NameColumn]);
        var issues = new IssueLog();
        var features = PointsOverlayBuilder.Features(spec, rows, Locator, Geography, issues);

        var plant = features.Single(f => f.Id == "ROWP_38063_01");
        Assert.Equal("ROWP MIHAI EMINESCU", plant.Name);
        Assert.Equal((26.858, 47.798), (plant.Geometry.Coordinate.X, plant.Geometry.Coordinate.Y));
        // Checked by hand on ANAR's register page of the plant, 2022 tab: 3,645 p.e., 869 p.e., 52,004 m³ a year.
        Assert.Equal(3645.0, plant.Properties["capacity"]);
        Assert.Equal(869.0, plant.Properties["loadEntering"]);
        Assert.Equal(52004.0, plant.Properties["wasteWaterTreated"]);
        Assert.Equal("ROAG_38063_02", plant.Properties["agglomeration"]);
        Assert.Null(plant.Properties["recordEnd"]);
        Assert.Equal("https://epurare-ape-uzate-urbane.rowater.ro/en/retea/statiiepurare/1510", plant.Properties["register"]);
        Assert.Equal("AA_1", plant.Properties["uat"]);

        // The three 0xFF bytes of one name are not UTF-8: shown as U+FFFD and reported.
        Assert.Contains(features, f => f.Name.Contains('�', StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.StartsWith("1 points have texts with bytes that are not UTF-8", StringComparison.Ordinal));
        Assert.Equal(3, features.Count);
    }

    [Fact]
    public void Real_rows_of_the_agglomerations_file_read_the_comma_between_thousands()
    {
        // The first three rows of ANAR's "UWWTD Art.15 Aglomerari 2022.csv" (data.gov.ro), bytes as downloaded on
        // 2026-12-06: the generated load is quoted with a comma between thousands ("247,953"), the shares use '.'.
        var spec = DatasetSpecs.Embedded.Of<PointsSpec>().Single(s => s.Id == "ro-wastewater-agglomerations");
        var bytes = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Fixtures", "anar-uwwtd-agglomerations-2022-sample.csv"));
        var rows = PointsReader.Read(bytes, spec.Format, [.. spec.Columns.Select(c => c.Column), spec.IdColumn, spec.NameColumn]);
        var issues = new IssueLog();
        var features = PointsOverlayBuilder.Features(spec, rows, Locator, Geography, issues);

        Assert.Equal(3, features.Count);
        var oradea = features.Single(f => f.Id == "ROAG_26564");
        Assert.Equal(("ORADEA", 21.941, 47.089), (oradea.Name, oradea.Geometry.Coordinate.X, oradea.Geometry.Coordinate.Y));
        Assert.Equal(247953.0, oradea.Properties["generatedLoad"]);
        Assert.Equal(92.83, oradea.Properties["collected"]);
        Assert.Equal([20599.0, 16080.0], features.Where(f => f.Id != "ROAG_26564").Select(f => f.Properties["generatedLoad"]));
        Assert.DoesNotContain(issues.Issues, i => i.Code == IssueCodes.ValueInvalid);
    }

    [Fact]
    public void Bad_rows_repeated_ids_and_unreadable_values_are_reported_not_dropped_silently()
    {
        const string Csv = """
            code;label;lat;lon;type;size;date
            A;Alpha;45;25;x;1.5;2024-03-01
            A;Alpha again;45;25;x;2;2024-03-01
            B;;46;26;y;big;2023-01-01
            C;Gamma;;26;y;1;2023-01-01
            D;Delta;95;26;y;1;2023-01-01
            E;Epsilon;45;35;y;1;2023-01-01
            F;Phi;45;25;y;1;not a date
            G;Gee;45;25
            """;
        var spec = Spec();
        var rows = PointsReader.Read(Encoding.UTF8.GetBytes(Csv), spec.Format, ["code", "label", "type", "size", "date"]);
        var issues = new IssueLog();
        var features = PointsOverlayBuilder.Features(spec, rows, Locator, Geography, issues);

        Assert.Equal(["A", "B", "E"], features.Select(f => f.Id));
        Assert.Equal(1.5, features[0].Properties["size"]);
        Assert.Equal("B", features[1].Name);
        Assert.Null(features[1].Properties["size"]);
        Assert.False(features[2].Properties.ContainsKey("uat"));
        string[] expected =
        [
            "3 rows have no point or no id and are left out: row 4 (no valid latitude and longitude); row 5 (no valid latitude and longitude); row 8 (4 fields, the header has 7).",
            "1 rows repeat an id; the first row of each id is kept, these are left out: A.",
            "1 points have no readable 'opened' and are left out: the map shows the layer one year at a time: F.",
            "1 values of 'size' are not a number and are left empty: B: \"big\".",
            "1 values of 'date' are not a date and are left empty: F: \"not a date\".",
        ];
        Assert.Equal(expected.Order(StringComparer.Ordinal), issues.Issues.Where(i => i.Severity == IssueSeverity.Warning).Select(i => i.Message).Order(StringComparer.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == "source.unnamed");
        Assert.Contains(issues.Issues, i => i.Code == "geo.outside" && i.Message.StartsWith("1 of 3 points", StringComparison.Ordinal));
    }

    [Fact]
    public void Codes_are_published_as_the_words_the_file_gives_and_an_unlisted_one_is_shown_as_written_and_reported()
    {
        const string Csv = """
            code;label;lat;lon;type;size;date
            A;Alpha;45;25;1;1;2024-03-01
            B;Beta;46;26;0;1;2024-03-01
            C;Gamma;46;26;2;1;2024-03-01
            D;Delta;46;26;;1;2024-03-01
            """;
        var spec = Spec();
        var words = new Dictionary<string, string> { ["1"] = "yes", ["0"] = "no" };
        spec = spec with { Columns = [.. spec.Columns.Select(c => c.Column == "type" ? c with { Values = words } : c)] };
        var issues = new IssueLog();
        var features = PointsOverlayBuilder.Features(
            spec, PointsReader.Read(Encoding.UTF8.GetBytes(Csv), spec.Format, ["code", "label", "type", "size", "date"]), Locator, Geography, issues);

        var id = spec.Columns.Single(c => c.Column == "type").Property.Id;
        Assert.Equal(["yes", "no", "2", null], features.Select(f => f.Properties[id]));
        var issue = Assert.Single(issues.Issues, i => i.Code == "source.unknown_code");
        Assert.Equal((IssueSeverity.Warning, "1 values of 'type' are no code the layer has a word for and are shown as written: C: \"2\"."), (issue.Severity, issue.Message));
    }

    [Fact]
    public void A_file_without_a_single_point_fails_the_step()
    {
        var spec = Spec();
        var rows = PointsReader.Read(Encoding.UTF8.GetBytes("code;label;lat;lon;type;size;date\nA;Alpha;x;y;a;1;2024-01-01\n"), spec.Format, ["code"]);
        Assert.Throws<InvalidDataException>(() => PointsOverlayBuilder.Features(spec, rows, Locator, Geography, new IssueLog()));
    }

    [Theory]
    [InlineData("12.5", OverlayPropertyKind.Number, 12.5)]
    [InlineData("1,990", OverlayPropertyKind.Number, null)]
    [InlineData("NaN", OverlayPropertyKind.Number, null)]
    [InlineData("2024-02-29", OverlayPropertyKind.Date, "2024-02-29")]
    [InlineData("2024-02-30", OverlayPropertyKind.Date, null)]
    [InlineData("2024-01-01T10:00:00Z", OverlayPropertyKind.Date, "2024-01-01T10:00:00Z")]
    [InlineData("01.02.2024", OverlayPropertyKind.Date, null)]
    [InlineData("https://example.org/a", OverlayPropertyKind.Url, "https://example.org/a")]
    [InlineData("example.org/a", OverlayPropertyKind.Url, null)]
    [InlineData("text", OverlayPropertyKind.Text, "text")]
    public void A_cell_reads_as_its_declared_kind_or_not_at_all(string text, string kind, object? expected) =>
        Assert.Equal(expected, PointsOverlayBuilder.Value(text, kind));

    [Fact]
    public void A_geojson_file_gives_its_point_features_and_flags_the_others()
    {
        const string Json = """
            {"type": "FeatureCollection", "features": [
              {"type": "Feature", "geometry": {"type": "Point", "coordinates": [25.5, 45.25]}, "properties": {"code": "A", "size": 3, "flag": true}},
              {"type": "Feature", "geometry": {"type": "LineString", "coordinates": [[25, 45], [26, 46]]}, "properties": {"code": "B"}},
              {"type": "Feature", "geometry": null, "properties": {"code": "C", "size": null}}
            ]}
            """;
        var rows = PointsReader.Read(Encoding.UTF8.GetBytes(Json), new PointsFormatSpecFile(PointsKind.GeoJson), ["code", "size"]);
        Assert.Equal((25.5, 45.25, "3", "true"), (rows[0].Longitude!.Value, rows[0].Latitude!.Value, rows[0].Cells["size"], rows[0].Cells["flag"]));
        Assert.Equal(["no Point geometry", "no Point geometry"], rows.Skip(1).Select(r => r.Problem));
        Assert.Null(rows[2].Cells["size"]);
        Assert.Contains("'missing'", Assert.Throws<InvalidDataException>(() =>
            PointsReader.Read(Encoding.UTF8.GetBytes(Json), new PointsFormatSpecFile(PointsKind.GeoJson), ["code", "missing"])).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_csv_without_a_declared_column_fails_naming_it()
    {
        var ex = Assert.Throws<InvalidDataException>(() =>
            PointsReader.Read(Encoding.UTF8.GetBytes("﻿code,lat,lon\nA,1,2\n"), new PointsFormatSpecFile(PointsKind.Csv, "lat", "lon"), ["code", "label"]));
        Assert.Equal("The header has no column 'label'; it has: code, lat, lon.", ex.Message);
    }

    [Theory]
    [InlineData("44,4268", ",", null, 44.4268)]
    [InlineData("-26,1025", ",", null, -26.1025)]
    [InlineData("1.234,5", ",", ".", 1234.5)]
    [InlineData("1234,5", ",", ".", 1234.5)]
    [InlineData("12.345.678", ",", ".", 12345678.0)]
    [InlineData("20,599", null, ",", 20599.0)]
    [InlineData("1,842,880", null, ",", 1842880.0)]
    [InlineData("47.089", null, ",", 47.089)]
    [InlineData("1 234,5", ",", " ", 1234.5)]
    [InlineData("12,34", null, ",", null)]
    [InlineData("1,2345", null, ",", null)]
    [InlineData("44.4268", ",", null, null)]
    [InlineData("1.234,5", ",", null, null)]
    [InlineData("1e3", ",", null, null)]
    [InlineData("NaN", ",", ".", null)]
    [InlineData("", ",", ".", null)]
    [InlineData("1e3", null, null, 1000.0)]
    [InlineData("1,990", null, null, null)]
    public void A_number_reads_in_the_files_separators_or_not_at_all(string text, string? point, string? thousands, double? expected) =>
        Assert.Equal(expected, PointsReader.Number(text, new PointsFormatSpecFile(PointsKind.Csv, "lat", "lon", ";", point, thousands)));

    [Fact]
    public void Coordinates_and_numbers_with_a_decimal_comma_and_thousands_dots_are_read()
    {
        // A semicolon file as Romanian spreadsheets export it: decimal comma, '.' between thousands.
        const string Csv = "code;label;lat;lon;type;size;date\nA;Alpha;44,4268;26,1025;a;1.234,5;2024-01-01\nB;Beta;44.4268;26,1025;a;12,34;2024-01-02\n";
        var spec = Spec() with { Format = new PointsFormatSpecFile(PointsKind.Csv, "lat", "lon", ";", ",", ".") };
        var rows = PointsReader.Read(Encoding.UTF8.GetBytes(Csv), spec.Format, ["code", "label", "type", "size", "date"]);
        var issues = new IssueLog();
        var feature = Assert.Single(PointsOverlayBuilder.Features(spec, rows, Locator, Geography, issues));

        Assert.Equal((26.1025, 44.4268), (feature.Geometry.Coordinate.X, feature.Geometry.Coordinate.Y));
        Assert.Equal(1234.5, feature.Properties["size"]);
        // "44.4268" is no number with a decimal comma: row B has no point and is reported, not guessed.
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.StartsWith("1 rows have no point or no id", StringComparison.Ordinal));
    }

    private static PointsSpec Spec() => new(
        "aa-stations", "AA", "Stations", "Test stations.", Categories.Environment, "anar-uwwtd",
        new TabularInputSpecFile(Url: "https://example.org/stations.csv"), new PointsFormatSpecFile(PointsKind.Csv, "lat", "lon", ";"), "code", "label",
        [
            new PointsColumn("type", new OverlayProperty("kind", "Kind", OverlayPropertyKind.Text)),
            new PointsColumn("size", new OverlayProperty("size", "Size", OverlayPropertyKind.Number, Decimals: 1)),
            new PointsColumn("date", new OverlayProperty("opened", "Opened on", OverlayPropertyKind.Date)),
        ],
        new OverlayStyle(), ["A test note."], 4, null, "opened", null);
}
