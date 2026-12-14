using System.Text;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Cestrin;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Tests.Common;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Sources.Cestrin;

/// <summary>
/// CESTRIN's road construction programme on seven real features of the FeatureServer's GeoJSON answer of 2026-12-08
/// (objects 57, 8223, 8240, 8285, 8307, 8365, 9652, copied unchanged except <c>sursa_geometrie</c>, which names people
/// and is replaced in the sample): reading, stages and classes, the opening-year parser, the length check, the overlay,
/// clipping by places and counting overlapping sections once.
/// </summary>
public class RoadProgrammeTests
{
    private static string Fixture => Path.Combine(AppContext.BaseDirectory, "Fixtures", "cestrin-road-programme-sample.geojson");

    private static readonly GeometryFactory Wgs84 = new(new PrecisionModel(), 4326);

    private static List<RoadSection> Sample(IssueLog? issues = null) =>
        RoadProgrammeSource.ReadPage(File.ReadAllBytes(Fixture), issues ?? new IssueLog(), "test").Sections;

    [Fact]
    public void Reads_real_sections_with_their_published_fields()
    {
        var issues = new IssueLog();
        var (sections, rows, more) = RoadProgrammeSource.ReadPage(File.ReadAllBytes(Fixture), issues, "test");

        Assert.Equal(7, rows);
        Assert.False(more);
        Assert.Empty(issues.Issues);
        Assert.Equal([57, 8223, 8240, 8285, 8307, 8365, 9652], sections.Select(s => s.ObjectId));
        var tgMures = sections.Single(s => s.ObjectId == 8285);
        Assert.Equal(("AUTOSTRAZI IN FOLOSINTA", "AUTOSTRADA", "AUTOSTRADA BRASOV - TARGU MURES - CLUJ - ORADEA"), (tgMures.Category, tgMures.Rank, tgMures.Road));
        Assert.Equal(("06.12.2021", "4.5", 4.5), (tgMures.OpeningText, tgMures.LengthText, tgMures.StatedKm));
        Assert.Equal((RoadProgrammeSource.InUse, RoadProgrammeSource.Motorway), (tgMures.Stage, tgMures.RoadClass));
        Assert.IsType<MultiLineString>(sections.Single(s => s.ObjectId == 8365).Geometry);
        Assert.All(sections, s => Assert.All(s.Geometry.Coordinates, c =>
        {
            Assert.InRange(c.X, 20.2, 29.8);
            Assert.InRange(c.Y, 43.6, 48.3);
        }));

        // Blank texts are null; a length that is a text is kept as text, with no number.
        var a4 = sections.Single(s => s.ObjectId == 57);
        Assert.Null(a4.Contractor);
        Assert.Null(a4.StatedKm);
        var oar = sections.Single(s => s.ObjectId == 8240);
        Assert.Equal("10.9 KM DRUM EXPRES + 4.02 KM DRUM DE LEGATURA", oar.LengthText);
        Assert.Null(oar.StatedKm);
        Assert.Equal((RoadProgrammeSource.InTender, RoadProgrammeSource.Expressway), (oar.Stage, oar.RoadClass));
    }

    [Fact]
    public void Never_reads_the_fields_that_name_people()
    {
        Assert.Contains("sursa_geometrie", RoadProgrammeSource.Withheld.Keys);
        Assert.Contains("created_user", RoadProgrammeSource.Withheld.Keys);
        Assert.Contains("last_edit_user", RoadProgrammeSource.Withheld.Keys);
        Assert.Empty(RoadProgrammeSource.Fields.Intersect(RoadProgrammeSource.Withheld.Keys));
        Assert.DoesNotContain(RoadProgrammeOverlayBuilder.Properties, p => p.Id.Contains("user", StringComparison.OrdinalIgnoreCase) || p.Id.Contains("source", StringComparison.OrdinalIgnoreCase));
    }

    [Theory]
    [InlineData("ANUL 2013", OpeningKind.Year, 2013, null)]
    [InlineData("ANUL  2026", OpeningKind.Year, 2026, null)]
    [InlineData("2029", OpeningKind.Year, 2029, null)]
    [InlineData("30.07.2018", OpeningKind.Date, 2018, "2018-07-30")]
    [InlineData("ESTIMAT 2027", OpeningKind.Planned, 2027, null)]
    [InlineData("ESTIMAT TRIM. IV  2026", OpeningKind.Planned, 2026, null)]
    [InlineData("ESTIMAT MAI 2027", OpeningKind.Planned, 2027, null)]
    [InlineData(" ", OpeningKind.Blank, null, null)]
    [InlineData(null, OpeningKind.Blank, null, null)]
    [InlineData("SEPTEMBRIE 2020", OpeningKind.Month, 2020, null)]
    [InlineData("DECEMBRIE 2020", OpeningKind.Month, 2020, null)]
    [InlineData("IUNIE 2024", OpeningKind.Month, 2024, null)]
    [InlineData("  august   2021 ", OpeningKind.Month, 2021, null)]
    [InlineData("SEPTEMBRIE 2023 (IN DATA DE 21.09.2023, SECTIUNEA  A FOST DESCHISA TRAFICULUI)", OpeningKind.Month, 2023, null)]
    [InlineData("DESCHIDERE TRAFIC 23.12.2024", OpeningKind.Date, 2024, "2024-12-23")]
    [InlineData("IULIE 2023 SECTIUNEA 2 PODUL SUSPENDAT\nPE DATA DE 26.06.2025 A FOST SEMNAT PVRTL", OpeningKind.Unread, null, null)]
    [InlineData("APRILIE 2024 - TERMEN FINALIZARE PROIECTARE", OpeningKind.Unread, null, null)]
    [InlineData("ANUL 2025 - TERMEN FINALIZARE FAZA DE PROIECTARE - 13.11.2025 CONF. AA NR. 20", OpeningKind.Unread, null, null)]
    [InlineData("DESCHIDERE \nETAPA 1 - 03.12.2020  \nETAPA 2 - 30.07.2021 \nINTEGRAL - 30.11.2021", OpeningKind.Unread, null, null)]
    [InlineData("06.11.2024 (RTL PARTIAL) 06.11.2024)\nRTL DRUMURI COLECTOARE 25.08.2026 - PVRTL NR. 494", OpeningKind.Unread, null, null)]
    [InlineData("MAI 1800", OpeningKind.Unread, null, null)]
    [InlineData("IUNIE", OpeningKind.Unread, null, null)]
    [InlineData("SUB TRAFIC", OpeningKind.Unread, null, null)]
    [InlineData("PV RTL 16.10.2025", OpeningKind.Unread, null, null)]
    [InlineData("LOT I: 2024; \nLOT II: 2028", OpeningKind.Unread, null, null)]
    [InlineData("2023 (8,8 KM)\n2024 (7,5 KM) \n", OpeningKind.Unread, null, null)]
    [InlineData("2024-ETAPA DE EXECUTIE", OpeningKind.Unread, null, null)]
    [InlineData("31.02.2020", OpeningKind.Unread, null, null)]
    public void Reads_an_opening_year_only_from_an_unambiguous_text(string? text, OpeningKind kind, int? year, string? date)
    {
        var read = RoadProgrammeSource.ReadOpening(text);
        Assert.Equal((kind, year, date), (read.Kind, read.Year, read.Date));
    }

    [Fact]
    public void Says_whether_a_read_year_is_an_opening_or_a_plan()
    {
        var year2021 = new OpeningYear(OpeningKind.Year, 2021, null);
        Assert.Equal("opened", RoadProgrammeOverlayBuilder.OpeningStatus(RoadProgrammeSource.InUse, year2021, 2026));
        Assert.Null(RoadProgrammeOverlayBuilder.OpeningStatus(RoadProgrammeSource.Rehabilitation, year2021, 2026));
        Assert.Equal("planned", RoadProgrammeOverlayBuilder.OpeningStatus(RoadProgrammeSource.BeingBuilt, new OpeningYear(OpeningKind.Year, 2029, null), 2026));
        Assert.Equal("planned", RoadProgrammeOverlayBuilder.OpeningStatus(RoadProgrammeSource.InUse, new OpeningYear(OpeningKind.Planned, 2025, null), 2026));
        Assert.Null(RoadProgrammeOverlayBuilder.OpeningStatus(RoadProgrammeSource.InUse, new OpeningYear(OpeningKind.Unread, null, null), 2026));
    }

    [Fact]
    public void Maps_every_category_of_2026_to_a_stage_and_reports_a_new_one()
    {
        Assert.Equal(16, RoadProgrammeSource.StageOfCategory.Count);
        Assert.Equal(RoadProgrammeSource.BeingPrepared, RoadProgrammeSource.Stage("VARIANTE OCOLITOARE IN PREGATIRE FAZA EXECUTIE LUCRARI"));
        Assert.Equal(RoadProgrammeSource.LocalAuthorities, RoadProgrammeSource.Stage("  proiecte în colaborare cu  autoritățile locale "));
        Assert.Equal(RoadProgrammeSource.OtherStage, RoadProgrammeSource.Stage("AUTOSTRAZI ABANDONATE"));
        Assert.Equal(RoadProgrammeSource.HighSpeedRoad, RoadProgrammeSource.RoadClass("DRUM DE MARE VITEZA"));
        Assert.Equal(RoadProgrammeSource.Bypass, RoadProgrammeSource.RoadClass("DRUM DE OCOLIRE"));
        Assert.Equal(RoadProgrammeSource.ConnectingRoad, RoadProgrammeSource.RoadClass("DRUMURI RADIALE"));
        Assert.Equal(RoadProgrammeSource.OtherClass, RoadProgrammeSource.RoadClass(null));

        var issues = new IssueLog();
        var odd = Sample()[0] with { Category = "AUTOSTRAZI ABANDONATE", Rank = "PISTA" };
        RoadProgrammeOverlayBuilder.ReportCategories([odd], issues);
        Assert.Equal(2, issues.Issues.Count(i => i.Code == IssueCodes.SourceSchemaChanged));
        Assert.Contains(issues.Issues, i => i.Message.Contains("\"AUTOSTRAZI ABANDONATE\" (1)", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("6.3", 6.3)]
    [InlineData("17", 17d)]
    [InlineData("2.740", 2.74)]
    [InlineData("APROXIMATIV 54 KM", null)]
    [InlineData("4.957 \n(14.185 - INCLUSIV BRETELE LEGATURA A3 SI DN1)", null)]
    [InlineData("112,560", null)]
    [InlineData(" ", null)]
    public void Reads_a_published_length_only_when_it_is_a_plain_number(string text, double? km) =>
        Assert.Equal(km, RoadProgrammeSource.PlainKm(text));

    [Fact]
    public void Measures_lengths_on_the_ellipsoid()
    {
        // One degree of meridian at 45° N is 111,132.95 m on GRS 80 (within 2 m on one 111 km segment); one degree of the
        // parallel at 45° N is 78,847 m.
        Assert.Equal(111_132.95, RoadLength.Segment(25, 44.5, 25, 45.5), 2.0);
        Assert.Equal(78_847, RoadLength.Segment(24.5, 45, 25.5, 45), 2.0);

        // Târgu Mureș – Ogra (object 8285): published 4.5 km, drawn 5.03 km (12 % longer).
        var tgMures = Sample().Single(s => s.ObjectId == 8285);
        Assert.Equal(5.03, RoadLength.Metres(tgMures.Geometry) / 1000, 0.01);
    }

    [Fact]
    public void Reports_unread_opening_texts_and_lengths_far_from_the_drawn_line()
    {
        var sections = Sample();
        var issues = new IssueLog();
        var openings = sections.ToDictionary(s => s.ObjectId, s => RoadProgrammeSource.ReadOpening(s.OpeningText));
        RoadProgrammeOverlayBuilder.ReportOpenings(sections, openings, new DateTimeOffset(2026, 12, 8, 0, 0, 0, TimeSpan.Zero), issues);
        RoadProgrammeOverlayBuilder.ReportLengths(sections, sections.ToDictionary(s => s.ObjectId, s => RoadLength.Metres(s.Geometry) / 1000), issues);

        Assert.Contains(issues.Issues, i => i.Code == "opening.unread" && i.Message.StartsWith("1 road programme sections", StringComparison.Ordinal));
        Assert.DoesNotContain(issues.Issues, i => i.Code == "opening.unread_text" && i.Message.Contains("8223", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == "opening.unread_text" && i.Message.Contains("8240", StringComparison.Ordinal));

        // Arad – Oradea (9652): 47.07 km published, 41.3 km drawn; Târgu Mureș – Ogra (8285): 4.5 vs 5.03 km.
        var far = Assert.Single(issues.Issues, i => i.Code == IssueCodes.ValueOutOfRange);
        Assert.StartsWith("2 of 5 road programme sections", far.Message, StringComparison.Ordinal);
        Assert.Contains("9652 (DRUM EXPRES ARAD - ORADEA: 47.07 km stated, 41.3 km drawn, being-built)", far.Message, StringComparison.Ordinal);
        Assert.Contains("8285 (", far.Message, StringComparison.Ordinal);
        Assert.Contains(issues.Issues, i => i.Code == "length.not_checked" && i.Message.Contains("57 (blank)", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Builds_the_overlay_coloured_by_stage_with_the_published_fields()
    {
        using var raw = new LoggingRawStore();
        raw.Bodies["0?f=json"] = Encoding.UTF8.GetBytes("""{"editingInfo":{"lastEditDate":1796632863391}}""");
        raw.Bodies["returnCountOnly"] = Encoding.UTF8.GetBytes("""{"count":7}""");
        raw.Bodies["f=geojson"] = await File.ReadAllBytesAsync(Fixture, TestContext.Current.CancellationToken);
        var issues = new IssueLog();
        var context = new OverlayContext(raw, TestGeography.Create(), issues, [20.2, 43.6, 29.8, 48.3], DateTimeOffset.UnixEpoch);

        var output = await new RoadProgrammeOverlayBuilder().BuildAsync(context, TestContext.Current.CancellationToken);

        Assert.Equal(7, context.RowsRead);
        Assert.Equal("ro-road-programme", output.Overlay.Id);
        Assert.Equal("2026-12-07", output.Overlay.SourceUpdatedAt);
        Assert.Equal("stage", output.Overlay.Style.ColorBy);
        Assert.DoesNotContain(output.Overlay.Style.Categories!, c => c.Value == RoadProgrammeSource.OtherStage);
        Assert.Equal(7, output.Features.Count);
        Assert.Equal("cestrin-9652", output.Features[^1].Id); // being built: drawn on top
        var tgMures = output.Features.Single(f => f.Id == "cestrin-8285");
        Assert.Equal("AUTOSTRADA BRASOV - TARGU MURES - CLUJ - ORADEA – SECTOR 1C: TG. MURES - OGRA", tgMures.Name);
        Assert.Equal(2021, tgMures.Properties["openingYear"]);
        Assert.Equal("2021-12-06", tgMures.Properties["openingDate"]);
        Assert.Equal("opened", tgMures.Properties["openingStatus"]);
        Assert.Equal(4.5, tgMures.Properties["lengthKm"]);
        Assert.Equal(5.03, tgMures.Properties["drawnKm"]);
        Assert.True(tgMures.Geometry.NumPoints < 84); // simplified from 84 points
        var dn21 = output.Features.Single(f => f.Id == "cestrin-8307");
        // The stub store's download date is 1970, so a section not in use with 2023 reads as planned (see OpeningStatus).
        Assert.Equal((RoadProgrammeSource.Rehabilitation, RoadProgrammeSource.NationalRoad, 2023, "planned"), (dn21.Properties["stage"], dn21.Properties["roadClass"], dn21.Properties["openingYear"], dn21.Properties["openingStatus"]));
        Assert.All(output.Features, f => Assert.All(f.Properties.Keys, k => Assert.Contains(output.Overlay.Properties, p => p.Id == k)));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.PrivacyWithheld);
    }

    [Fact]
    public async Task Refuses_pages_that_do_not_add_up_to_the_count()
    {
        using var raw = new LoggingRawStore();
        raw.Bodies["0?f=json"] = Encoding.UTF8.GetBytes("""{"editingInfo":{"lastEditDate":1796632863391}}""");
        raw.Bodies["returnCountOnly"] = Encoding.UTF8.GetBytes("""{"count":8}""");
        raw.Bodies["f=geojson"] = await File.ReadAllBytesAsync(Fixture, TestContext.Current.CancellationToken);

        await Assert.ThrowsAsync<InvalidDataException>(() => RoadProgrammeSource.LoadAsync(raw, new IssueLog(), TestContext.Current.CancellationToken));
    }

    [Fact]
    public void Clips_sections_by_places_and_sums_counties_and_the_country()
    {
        var section = Sample().Single(s => s.ObjectId == 8285);
        var env = section.Geometry.EnvelopeInternal;
        var middle = (env.MinX + env.MaxX) / 2;
        // Two real UATs of the test geography (Alba Iulia, Aiud) as the west and east halves of the section's box; the
        // northern 10 % of the box is in no place.
        var top = env.MinY + 0.9 * env.Height;
        var places = new Dictionary<string, Geometry>(StringComparer.Ordinal)
        {
            ["RO_1017"] = Box(env.MinX - 0.01, env.MinY - 0.01, middle, top),
            ["RO_1213"] = Box(middle, env.MinY - 0.01, env.MaxX + 0.01, top),
        };

        var clip = RoadProgrammeKmBuilder.Clip([section], places);

        var total = clip.TotalMetres[8285];
        var west = clip.Metres["RO_1017"][(RoadProgrammeSource.InUse, RoadProgrammeSource.Motorway)];
        var east = clip.Metres["RO_1213"][(RoadProgrammeSource.InUse, RoadProgrammeSource.Motorway)];
        Assert.True(west > 0 && east > 0);
        Assert.Equal(total, west + east + (total - clip.InsideMetres[8285]), 1e-6);
        Assert.True(total - clip.InsideMetres[8285] > 0);

        var issues = new IssueLog();
        RoadProgrammeKmBuilder.ReportOutside([section], clip, issues);
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("8285", StringComparison.Ordinal));

        var geography = TestGeography.Create();
        var indicators = RoadProgrammeKmBuilder.Published([section]);
        Assert.Equal(["in_use_km", "in_use_motorway_km", "in_use_expressway_km", "being_built_km", "in_tender_km", "being_prepared_km", "local_authorities_km", "rehabilitation_km"], indicators.Select(i => i.Id));
        var observations = RoadProgrammeKmBuilder.Observations(clip.Metres, indicators, geography, "2026");
        double Value(string geo, string indicator) => observations.Single(o => o.GeoId == geo && o.IndicatorId == indicator).Value;
        Assert.Equal(Math.Round(west / 1000, 3), Value("RO_1017", "in_use_motorway_km"));
        Assert.Equal(Value("RO_1017", "in_use_km"), Value("RO_1017", "in_use_motorway_km"));
        Assert.Equal(0, Value("RO_179132", "in_use_km"));
        Assert.Equal(0, Value("RO_1017", "in_use_expressway_km"));
        Assert.Equal(Value("RO_1017", "in_use_km") + Value("RO_1213", "in_use_km"), Value("RO121", "in_use_km"), 1e-9);
        Assert.Equal(Value("RO121", "in_use_km"), Value("RO", "in_use_km"), 1e-9);
        Assert.Equal(geography.AtLevel(GeoLevels.Lau).Count() + 2 + 1, observations.Count(o => o.IndicatorId == "in_use_km"));
    }

    [Fact]
    public void Counts_a_road_drawn_by_two_sections_of_the_same_stage_once()
    {
        var a = Sample().Single(s => s.ObjectId == 8285);
        var copy = a with { ObjectId = 1 };
        var built = a with { ObjectId = 2, Category = "AUTOSTRAZI IN EXECUTIE / PROIECTARE SI EXECUTIE LUCRARI" };
        var box = a.Geometry.EnvelopeInternal;
        var places = new Dictionary<string, Geometry>(StringComparer.Ordinal) { ["RO_1017"] = Box(box.MinX - 1, box.MinY - 1, box.MaxX + 1, box.MaxY + 1) };

        var clip = RoadProgrammeKmBuilder.Clip([a, copy, built], places);

        var km = clip.Metres["RO_1017"];
        Assert.Equal(clip.TotalMetres[8285], km[(RoadProgrammeSource.InUse, RoadProgrammeSource.Motorway)], 1.0);
        Assert.Equal(clip.TotalMetres[8285], km[(RoadProgrammeSource.BeingBuilt, RoadProgrammeSource.Motorway)], 1.0);
        Assert.Equal(clip.TotalMetres[1], clip.CountedOnceMetres[1], 1.0); // the older object id gives way
        Assert.Equal(0, clip.CountedOnceMetres[8285]);

        var overlaps = RoadProgrammeKmBuilder.Overlaps([a, copy, built]);
        Assert.Equal(3, overlaps.Count);
        Assert.All(overlaps, o => Assert.Equal(5.0, o.Km, 0.1));
        var issues = new IssueLog();
        RoadProgrammeKmBuilder.ReportOverlaps([a, copy, built], overlaps, issues);
        Assert.Contains(issues.Issues, i => i.Code == "geo.overlap" && i.Message.Contains("(1 pairs in the same stage", StringComparison.Ordinal));
    }

    [Fact]
    public void Puts_the_km_of_sections_in_use_in_the_year_their_text_states_and_the_rest_in_no_year()
    {
        var asOf = new DateTimeOffset(2026, 12, 8, 0, 0, 0, TimeSpan.Zero);
        var sample = Sample();
        var dated = sample.Single(s => s.ObjectId == 8285); // "06.12.2021", in use
        var blank = sample.Single(s => s.ObjectId == 57); // blank, in use
        var month = dated with { ObjectId = 8223, OpeningText = "IUNIE 2024", Geometry = Wgs84.CreateLineString([new Coordinate(25, 45), new Coordinate(25.1, 45)]) };
        var estimate = month with { ObjectId = 5, OpeningText = "ESTIMAT 2027" };
        var built = sample.Single(s => s.ObjectId == 9652); // not in use: never in the series
        Assert.Equal(2021, RoadOpenedKmBuilder.OpenedYear(dated, asOf));
        Assert.Equal(2024, RoadOpenedKmBuilder.OpenedYear(month, asOf));
        Assert.Null(RoadOpenedKmBuilder.OpenedYear(blank, asOf));
        Assert.Null(RoadOpenedKmBuilder.OpenedYear(estimate, asOf));
        Assert.Null(RoadOpenedKmBuilder.OpenedYear(built, asOf));
        Assert.Null(RoadOpenedKmBuilder.OpenedYear(month with { OpeningText = "2030" }, asOf)); // after the snapshot

        var inUse = new[] { dated, blank, month, estimate };
        var box = new Envelope();
        foreach (var s in inUse)
        {
            box.ExpandToInclude(s.Geometry.EnvelopeInternal);
        }

        var places = new Dictionary<string, Geometry>(StringComparer.Ordinal) { ["RO_1017"] = Box(box.MinX - 1, box.MinY - 1, box.MaxX + 1, box.MaxY + 1) };
        var clip = RoadProgrammeKmBuilder.Clip(inUse, places, s => (RoadOpenedKmBuilder.OpenedYear(s, asOf)?.ToString(System.Globalization.CultureInfo.InvariantCulture) ?? "unknown", string.Empty));
        var unknown = RoadOpenedKmBuilder.UnknownOf(inUse, clip, asOf);
        Assert.Equal([57, 5], unknown.Sections.Select(s => s.ObjectId).Order().Reverse());
        Assert.Equal((1, 1, 0), (unknown.Blank, unknown.Planned, unknown.Other));
        Assert.Equal((clip.InsideMetres[57] + clip.InsideMetres[5]) / 1000, unknown.Km, 1e-6);

        var geography = TestGeography.Create();
        var observations = RoadOpenedKmBuilder.Observations(clip.Metres, [2021, 2024], geography);
        double Value(string geo, string period) => observations.Single(o => o.GeoId == geo && o.Period == period).Value;
        Assert.Equal(Math.Round(clip.InsideMetres[8285] / 1000, 3), Value("RO_1017", "2021"));
        Assert.Equal(Math.Round(clip.InsideMetres[8223] / 1000, 3), Value("RO_1017", "2024"));
        Assert.Equal(0, Value("RO_1213", "2021"));
        Assert.Equal(Value("RO_1017", "2021"), Value("RO121", "2021"), 1e-9);
        Assert.Equal(Value("RO121", "2024"), Value("RO", "2024"), 1e-9);
        Assert.Equal(2 * (geography.AtLevel(GeoLevels.Lau).Count() + 2 + 1), observations.Count);

        var issues = new IssueLog();
        RoadOpenedKmBuilder.ReportUnknown(inUse, unknown, issues);
        var warning = Assert.Single(issues.Issues, i => i.Code == "opening.km_without_year");
        Assert.Contains("2 of 4 road programme sections in use state no opening year", warning.Message, StringComparison.Ordinal);
        Assert.Contains("\"ESTIMAT 2027\"", warning.Message, StringComparison.Ordinal);
        Assert.Contains("57 (", warning.Message, StringComparison.Ordinal);
        Assert.Contains(RoadOpenedKmBuilder.Notes(unknown), n => n.Contains("2 sections (1 blank, 1 with an estimate, 0 with another text)", StringComparison.Ordinal));
    }

    [Fact]
    public void Declares_its_indicators_and_a_minimum_of_zero()
    {
        var builder = new RoadProgrammeKmBuilder();
        Assert.Equal(7 * 8, builder.IndicatorIds.Count);
        var range = Assert.Single(builder.Checks.Ranges);
        Assert.Equal(0, range.Min);
        Assert.Null(range.Max);
        Assert.Equal(builder.IndicatorIds.Order(), range.Indicators.Order());
        Assert.Equal(2, builder.Checks.SumsTo.Count);
        Assert.All(RoadProgrammeKmBuilder.Published(Sample()), i => Assert.Contains(i.Id, builder.IndicatorIds));
    }

    private static Polygon Box(double minX, double minY, double maxX, double maxY) =>
        Wgs84.CreatePolygon([new(minX, minY), new(maxX, minY), new(maxX, maxY), new(minX, maxY), new(minX, minY)]);
}
