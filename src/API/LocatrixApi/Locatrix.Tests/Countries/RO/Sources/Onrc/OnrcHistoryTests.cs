using System.Text;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Onrc;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Geography;
using Locatrix.Tests.Countries.RO.Geography;

namespace Locatrix.Tests.Countries.RO.Sources.Onrc;

/// <summary>
/// ONRC's snapshot history (wave 24, agent H). Header lines are ONRC's own as published in the packages of 2014-02-03,
/// 2015-01-31, 2018-01-31 and 2024-01-07; the sample rows are real rows (registration code, state codes, county,
/// locality, address's locality and county part) with the name, CUI, EUID, street, number, block, flat and postcode
/// replaced (Research 13). The interval tests use small made-up tables.
/// </summary>
public class OnrcHistoryTests
{
    private const string PipeHeader = "﻿DENUMIRE|CUI|COD_INMATRICULARE|STARE_FIRMA|JUDET|LOCALITATE";
    private const string PipeNoSeatHeader = "﻿DENUMIRE|CUI|COD_INMATRICULARE|STARE_FIRMA";
    private const string PipeCountyHeader = "﻿DENUMIRE|CUI|COD_INMATRICULARE|STARE_FIRMA|JUDET";
    private const string AddressHeader = "﻿DENUMIRE^CUI^COD_INMATRICULARE^EUID^STARE_FIRMA^ADRESA";
    private const string ColumnsHeader = "DENUMIRE^CUI^COD_INMATRICULARE^EUID^STARE_FIRMA^ADRESA_COMPLETA^ADR_TARA^ADR_LOCALITATE^ADR_JUDET^ADR_DEN_STRADA^ADR_DEN_NR_STRADA^ADR_BLOC^ADR_SCARA^ADR_ETAJ^ADR_APARTAMENT^ADR_COD_POSTAL^ADR_SECTOR^ADR_COMPLETARE";

    private static readonly (GeographyReference Geography, UatLocalities Localities) Fixture = MatcherGeography.WithLocalities();

    [Fact]
    public void Headers_of_every_older_layout_are_found_by_column_name()
    {
        var pipe = OnrcHistoryFiles.Header(PipeHeader)!;
        Assert.Equal(('|', 6, 2, 3, OnrcSeatColumns.CountyAndLocality, 4, 5), (pipe.Separator, pipe.FieldCount, pipe.Code, pipe.States, pipe.Seat, pipe.County, pipe.Locality));
        Assert.Equal(OnrcSeatColumns.None, OnrcHistoryFiles.Header(PipeNoSeatHeader)!.Seat);
        Assert.Equal(OnrcSeatColumns.CountyOnly, OnrcHistoryFiles.Header(PipeCountyHeader)!.Seat);
        var address = OnrcHistoryFiles.Header(AddressHeader)!;
        Assert.Equal(('^', 6, 2, 4, OnrcSeatColumns.Address, 5), (address.Separator, address.FieldCount, address.Code, address.States, address.Seat, address.Address));
        var columns = OnrcHistoryFiles.Header(ColumnsHeader)!;
        Assert.Equal((18, OnrcSeatColumns.CountyAndLocality, 8, 7), (columns.FieldCount, columns.Seat, columns.County, columns.Locality));

        // A continuation part starts with a firm, not a header.
        Assert.Null(OnrcHistoryFiles.Header("FIRMA TEST SRL|0|J28/50/1999|1048,2080|Olt|Slatina"));
    }

    [Theory]
    [InlineData(PipeHeader, "FIRMA TEST SRL|0|F20/264/2007|1048,2080|Hunedoara|Simeria", "F20/264/2007", false, "Hunedoara", "Simeria")]
    [InlineData(PipeHeader, "FIRMA TEST SRL|0|J24/362/2006|1084,1052,2038,2114,2112,2080,2069|Maramureş|Baia Mare", "J24/362/2006", true, "Maramureş", "Baia Mare")]
    // The 2017 .txt parts quote every field, and a name may hold the separator.
    [InlineData(PipeHeader, "\"FIRMA | TEST SRL\"|\"0\"|\"J35/2413/2015\"|\"1048\"|\"Timiş\"|\"Timişoara\"", "J35/2413/2015", false, "Timiş", "Timişoara")]
    [InlineData(PipeHeader, "\"FIRMA TEST PERSOANĂ FIZICĂ AUTORIZATĂ\"|\"0\"|\"F17/1668/2011\"|\"1084\"|\"Galaţi\"|\"Galaţi\"", "F17/1668/2011", true, "Galaţi", "Galaţi")]
    [InlineData(PipeNoSeatHeader, "FIRMA TEST SRL|0|J40/1/1991|1084", "J40/1/1991", true, "", "")]
    [InlineData(AddressHeader, "FIRMA TEST SRL^0^J14/462/2004^X^1048,2080^Municipiul Târgu Secuiesc, Str. X Nr. 1, Județ Covasna", "J14/462/2004", false, "Covasna", "Municipiul Târgu Secuiesc")]
    [InlineData(AddressHeader, "FIRMA TEST SRL^0^J26/320/2013^X^1048^Sat Lunca Mureşului, Comuna Aluniş, Nr. 1, Județ Mureş", "J26/320/2013", false, "Mureş", "Sat Lunca Mureşului, Comuna Aluniş")]
    [InlineData(AddressHeader, "FIRMA TEST SRL^0^J40/14701/2015^X^1048^Bucureşti Sectorul 2, Str. X, CAMERA 1", "J40/14701/2015", false, "Bucureşti", "Bucureşti Sectorul 2")]
    [InlineData(AddressHeader, "FIRMA TEST SRL^0^J04/739/2010^X^1084^Loc. Târgu Ocna, Oraş Târgu Ocna, Str. X, Nr. 1, Județ Bacău, Cod poștal 000000", "J04/739/2010", true, "Bacău", "Loc. Târgu Ocna, Oraş Târgu Ocna")]
    [InlineData(AddressHeader, "FIRMA TEST SRL^0^J11/1/2011^X^1084^Comuna Cornetu, Sos. X Nr. 1, Județ Ilfov", "J11/1/2011", true, "Ilfov", "Comuna Cornetu")]
    [InlineData(ColumnsHeader, "FIRMA TEST SRL^0^J13/1572/2014^X^1048^Str. X^România^Municipiul Constanţa^Constanţa^Str. X^1^^^^^000000^^", "J13/1572/2014", false, "Constanţa", "Municipiul Constanţa")]
    [InlineData(ColumnsHeader, "FIRMA TEST SRL^0^F2024016377002^X^1048^Str. X^România^Bucureşti Sectorul 2^Bucureşti^Str. X^1^^^^^000000^2^", "F2024016377002", false, "Bucureşti", "Bucureşti Sectorul 2")]
    // Most rows of 2021–2024 have one more '^' at the end than the header.
    [InlineData(ColumnsHeader, "FIRMA TEST SRL^0^F28/323/2014^X^1048^Str. X^România^Sat Ghioşani, Comuna Morunglav^Olt^Str. X^1^^^^^000000^^^", "F28/323/2014", false, "Olt", "Sat Ghioşani, Comuna Morunglav")]
    public void Rows_of_every_layout_keep_code_state_and_seat_only(string header, string row, string code, bool removed, string county, string locality)
    {
        var parsed = OnrcHistoryFiles.Parse(row, OnrcHistoryFiles.Header(header)!);
        Assert.Equal(new OnrcSeatRow(code, removed, county, locality), parsed);
    }

    [Fact]
    public void A_row_with_another_number_of_fields_is_not_read()
    {
        Assert.Null(OnrcHistoryFiles.Parse("FIRMA | TEST SRL|0|J35/1/2015|1048|Timiş|Timişoara", OnrcHistoryFiles.Header(PipeHeader)!));
        Assert.Null(OnrcHistoryFiles.Parse("FIRMA TEST SRL|0|J35/1/2015|1048", OnrcHistoryFiles.Header(PipeHeader)!));
    }

    [Fact]
    public void Records_end_at_CRLF_and_keep_a_bare_line_feed()
    {
        var reader = new OnrcRecordReader(new StringReader("a^b\r\nc^Str. X,\nBloc 1^d\r\nlast"));
        Assert.Equal("a^b", reader.Next());
        Assert.Equal("c^Str. X,\nBloc 1^d", reader.Next());
        Assert.True(reader.EndedWithBreak);
        Assert.Equal("last", reader.Next());
        Assert.False(reader.EndedWithBreak);
        Assert.Null(reader.Next());
    }

    [Theory]
    [InlineData("J40/14758/1991", 1991)]
    [InlineData("F2024016377002", 2024)]
    [InlineData("C40/1/2005", 2005)]
    [InlineData("J40", null)]
    public void The_registration_year_is_read_from_the_code_and_its_key(string code, int? year)
    {
        Assert.Equal(year, OnrcHistoryFiles.CodeYear(code));
        Assert.Equal(year is not null, OnrcHistory.TryCodeKey(code, out var key));
        if (year is not null)
        {
            Assert.Equal(year, OnrcHistory.YearOfKey(key));
        }
    }

    [Theory]
    // Real pairs: the same CUI under its old code in 2021-12-09 and its new one in 2026-12-03.
    [InlineData("J13/1572/2014", "J2014001572130")]
    [InlineData("F10/481/2014", "F2014000481101")]
    [InlineData("F30/505/2014", "F2014000505300")]
    public void Both_forms_of_a_registration_code_give_one_key(string old, string recoded)
    {
        Assert.True(OnrcHistory.TryCodeKey(old, out var a));
        Assert.True(OnrcHistory.TryCodeKey(recoded, out var b));
        Assert.Equal(a, b);
        Assert.True(OnrcHistory.TryCodeKey("J23/1572/2014", out var otherCounty));
        Assert.NotEqual(a, otherCounty);
    }

    [Theory]
    [InlineData("https://data.gov.ro/x/download/4opendata-radiatecusediu-31.01.2018.001.csv", true, true)]
    [InlineData("https://data.gov.ro/x/download/3opendata-neradiatecusediu-31.01.2018.001.csv", false, true)]
    [InlineData("http://data.gov.ro/storage/f/2014-02-03T07%3A33%3A39.987Z/radiate-fara-sediu-03-02-2014.csv", true, false)]
    [InlineData("https://data.gov.ro/x/download/1firme_neradiate_fara_sediu_18-12-2024.csv", false, false)]
    [InlineData("https://data.gov.ro/x/download/4radiatecusediu-31.01.2017.002.txt", true, true)]
    public void File_kinds_come_from_the_download_name(string url, bool removed, bool withSeat) =>
        Assert.Equal((removed, withSeat), OnrcHistoryFiles.KindOf(url));

    [Fact]
    public void Code_lists_are_not_snapshot_files() =>
        Assert.Null(OnrcHistoryFiles.KindOf("https://data.gov.ro/x/download/5nomenclator_stari_firma.csv"));

    [Theory]
    [InlineData("firme-inregistrate-la-registrul-comertului-pana-la-data-de-03-februarie-2014", "Firme înregistrate la Registrul Comerţului până la data de 03 februarie 2014", "2014-02-03")]
    [InlineData("februarie2019", "Firme înregistrate la Registrul Comerțului până la data de 01 februarie 2019", "2019-02-01")]
    [InlineData("firme-registrul-comertului-pana-la-data-de-02-06-2025", "Firme înregistrate la Registrul Comerțului până la data de 02.06.2025", "2025-06-02")]
    [InlineData("firme-09-01-2026", "Firme înregistrate la Registrul Comerțului până la data de 09.01.2026", "2026-01-09")]
    [InlineData("nomenclatoare-09-01-2026", "Nomenclatoare utilizate în decodificarea stării firmei", null)]
    [InlineData("buget-registrul-comertului-2013", "Bugetul Registrului Comerțului 2013", null)]
    public void Snapshot_dates_come_from_the_title_or_the_name(string name, string title, string? date) =>
        Assert.Equal(date is null ? null : DateOnly.Parse(date, System.Globalization.CultureInfo.InvariantCulture), OnrcHistory.SnapshotDate(new CkanPackage(name, title, "CC-BY-4.0", null, [])));

    [Fact]
    public void The_package_closest_to_each_first_of_January_is_chosen_and_the_newest_is_added()
    {
        var packages = new[]
        {
            Old("a", "21 octombrie 2013"), Old("b", "03 februarie 2014"), Old("c", "31 octombrie 2014"), Old("d", "31 ianuarie 2015"),
            Old("e", "08 decembrie 2020"), Old("f", "08 februarie 2021"), New("firme-09-01-2026"), New("firme-08-12-2025"), New("firme-03-12-2026"),
            // An incomplete package (only the not-removed files) is never chosen.
            new CkanPackage("g", "Firme înregistrate la Registrul Comerțului până la data de 01 ianuarie 2022", "CC-BY-4.0", null, [Resource("3neradiatecusediu.csv")]),
        };

        var chosen = OnrcHistory.Choose(packages).Select(c => (c.Date.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture), c.Boundary, c.Latest, c.StockYear)).ToList();

        // 2013-10-21 is 72 days before 1 January 2014 (outside the 70-day window); 2020-12-08 is closer to 2021 than 2021-02-08.
        Assert.Equal(
            [("2014-02-03", 2014, false, 2013), ("2015-01-31", 2015, false, 2014), ("2020-12-08", 2021, false, 2020), ("2026-01-09", 2026, false, 2025), ("2026-12-03", null, true, 2026)],
            chosen);
    }

    [Fact]
    public void Closures_follow_codes_between_two_snapshots()
    {
        var earlier = Table(new DateOnly(2020, 2, 3),
            ("J01/1/2010", false, "RO_1017", null, null),   // closes, and moves to Ciugud
            ("J01/2/2010", true, "RO_1017", null, null),    // removed before: not again
            ("J01/3/2010", true, "RO_1017", null, null),    // reinstated in the later one
            ("F01/4/2010", false, "RO_1017", null, null),   // vanishes
            ("J01/6/2015", false, "RO_1017", null, null));  // stays
        var later = Table(new DateOnly(2021, 1, 31),
            ("J01/1/2010", true, "RO_1071", null, null),
            ("J01/2/2010", true, "RO_1017", null, null),
            ("J01/3/2010", false, "RO_1017", null, null),
            ("J01/5/2020", true, "county:RO121", null, null), // registered and removed in the interval (by the reference's date)
            ("J01/7/2009", true, "RO_1017", null, null),      // registered before the earlier snapshot but absent from it
            ("J01/6/2015", false, "RO_1017", null, null));
        var reference = Table(new DateOnly(2026, 12, 3),
            ("J01/1/2010", true, "RO_1071", OnrcFormGroup.Companies, new DateOnly(2010, 1, 5)),
            ("J01/5/2020", true, "county:RO121", OnrcFormGroup.Cooperatives, new DateOnly(2020, 6, 1)),
            ("J01/7/2009", true, "RO_1017", OnrcFormGroup.Companies, new DateOnly(2009, 3, 1)));

        var tally = new OnrcIntervalTally();
        var closed = OnrcHistory.Closures(earlier, later, reference, tally);

        Assert.Equal([1, 0, 0, 0], closed["RO_1071"]);
        Assert.Equal([0, 0, 1, 0], closed["county:RO121"]);
        Assert.False(closed.ContainsKey("RO_1017"));
        Assert.Equal((2L, 1L, 1L, 1L, 1L, 0L), (tally.Closed, tally.RegisteredAndClosed, tally.MissingEarlier, tally.Vanished, tally.Reinstated, tally.FormUnknown));
    }

    [Fact]
    public void A_removal_undone_and_done_again_counts_again()
    {
        var first = Table(new DateOnly(2019, 2, 1), ("J01/1/2010", true, "RO_1017", OnrcFormGroup.Companies, null));
        var second = Table(new DateOnly(2020, 2, 3), ("J01/1/2010", false, "RO_1017", OnrcFormGroup.Companies, null));
        var third = Table(new DateOnly(2021, 1, 31), ("J01/1/2010", true, "RO_1017", OnrcFormGroup.Companies, null));

        Assert.Empty(OnrcHistory.Closures(first, second, null, new OnrcIntervalTally()));
        Assert.Equal([1, 0, 0, 0], OnrcHistory.Closures(second, third, null, new OnrcIntervalTally())["RO_1017"]);
    }

    [Fact]
    public void Without_a_date_the_code_year_decides_whether_an_absent_code_was_registered_in_the_interval()
    {
        var earlier = Table(new DateOnly(2019, 2, 1));
        var later = Table(new DateOnly(2020, 2, 3), ("F01/1/2019", true, "RO_1017", null, null), ("F01/2/2020", true, "RO_1017", null, null));
        var tally = new OnrcIntervalTally();

        var closed = OnrcHistory.Closures(earlier, later, null, tally);

        // 2019 is the earlier snapshot's year (registered before or after 1 February: unknown): not counted.
        Assert.Equal([0, 0, 0, 1], closed["RO_1017"]);
        Assert.Equal((1L, 1L, 1L), (tally.Closed, tally.MissingEarlier, tally.FormUnknown));
    }

    [Fact]
    public void Stock_counts_firms_not_removed_by_form_group_with_rows_without_a_code()
    {
        var builder = new OnrcSnapshotTableBuilder();
        builder.Add("J01/1/2010", false, null, null, "RO_1017");
        builder.Add("F01/2/2010", false, null, null, "RO_1017");
        builder.Add("J01/3/2010", true, null, null, "RO_1017");
        builder.Add("", false, OnrcFormGroup.Companies, null, "RO_1017");
        builder.Add("J01/1/2010", true, null, null, "RO_1071"); // repeated: first seat, removed by any row
        var table = builder.Build(new DateOnly(2020, 2, 3));
        var reference = Table(new DateOnly(2026, 12, 3), ("F01/2/2010", true, "RO_1017", OnrcFormGroup.SoleTraders, null));

        var stock = OnrcHistory.Stock(table, reference, out var unknown);

        Assert.Equal([1, 1, 0, 0], stock["RO_1017"]);
        Assert.Equal(0L, unknown);
        Assert.Equal((1L, 1L), (builder.Repeated, builder.Blank));
    }

    [Fact]
    public void A_table_survives_the_disk_cache()
    {
        var table = Table(new DateOnly(2024, 1, 7),
            ("J40/14758/1991", true, "RO_179132", OnrcFormGroup.Companies, new DateOnly(1991, 3, 1)),
            ("F2024016377002", false, "none", OnrcFormGroup.SoleTraders, null),
            ("XYZ", false, "county:RO121", null, null));

        var back = OnrcSnapshotTable.FromBytes(table.ToBytes());

        Assert.Equal(table.Date, back.Date);
        Assert.Equal(table.Places, back.Places);
        Assert.Equal(table.Keys.ToArray(), back.Keys.ToArray());
        Assert.Equal(table.Entries.ToArray(), back.Entries.ToArray());
        Assert.True(back.TryGet("XYZ", out var text) && text.Place == table.Places.ToList().IndexOf("county:RO121"));
    }

    [Fact]
    public void An_older_package_is_reduced_with_headerless_parts_and_seats_placed()
    {
        var files = new[]
        {
            File("3neradiatecusediu-01.02.2016.001.csv", PipeHeader + "\r\nFIRMA TEST SRL|0|J01/1/2010|1048|Alba|Ciugud\r\n"),
            File("3neradiatecusediu-01.02.2016.002.csv", "FIRMA TEST SRL|0|J01/2/2010|1048,2080|Alba|Alba Iulia"),
            File("4radiatecusediu-01.02.2016.001.csv", PipeHeader + "\r\nFIRMA TEST SRL|0|J01/3/2010|1084|Alba|***localitatea negasita***\r\nFIRMA | TEST|0|J01/4/2010|1084|Alba|Ciugud\r\n"),
            File("2radiatefarasediu-01.02.2016.csv", PipeNoSeatHeader + "\r\nFIRMA TEST SRL|0|J01/5/2010|1084\r\n"),
            File("5nomenclatorstarifirma.csv", "COD|DENUMIRE\r\n1084|radiata\r\n"),
        };

        var reduction = OnrcSnapshotReader.ReduceOld("p", new DateOnly(2016, 2, 1), files, new OnrcPlacer(Fixture.Geography, Fixture.Localities));
        var table = OnrcSnapshotTable.FromBytes(reduction.Table);

        Assert.Equal(5L, reduction.Rows);
        Assert.Equal(4, table.Count); // the row with an extra '|' in its name is not counted
        Assert.True(table.TryGet("J01/1/2010", out var ciugud) && table.Places[ciugud.Place] == "RO_1071" && !ciugud.Removed);
        Assert.True(table.TryGet("J01/2/2010", out var alba) && table.Places[alba.Place] == "RO_1017");
        Assert.True(table.TryGet("J01/3/2010", out var notFound) && table.Places[notFound.Place] == "county:RO121" && notFound.Removed);
        Assert.True(table.TryGet("J01/5/2010", out var noSeat) && table.Places[noSeat.Place] == "none");
        Assert.Contains(reduction.Issues, i => i.Message.Contains("1 parts without a header line", StringComparison.Ordinal));
        Assert.Contains(reduction.Issues, i => i.Severity == "warning" && i.Message.Contains("1 rows have another number of fields", StringComparison.Ordinal));
    }

    [Fact]
    public void A_part_cut_short_fails()
    {
        var files = new[]
        {
            File("3neradiatecusediu-01.02.2016.001.csv", PipeHeader + "\r\nFIRMA TEST SRL|0|J01/1/2010|1048|Alba|Ciu"),
            File("4radiatecusediu-01.02.2016.001.csv", PipeHeader + "\r\n"),
        };

        // Cut inside the last field still has six fields; cut before it does not.
        _ = OnrcSnapshotReader.ReduceOld("p", new DateOnly(2016, 2, 1), files, new OnrcPlacer(Fixture.Geography, Fixture.Localities));
        files[0] = File("3neradiatecusediu-01.02.2016.001.csv", PipeHeader + "\r\nFIRMA TEST SRL|0|J01/1/2010|10");
        Assert.Throws<InvalidDataException>(() => OnrcSnapshotReader.ReduceOld("p", new DateOnly(2016, 2, 1), files, new OnrcPlacer(Fixture.Geography, Fixture.Localities)));
    }

    [Fact]
    public void An_open_data_package_keeps_form_group_and_registration_date()
    {
        const string firms = "﻿DENUMIRE^CUI^COD_INMATRICULARE^DATA_INMATRICULARE^EUID^FORMA_JURIDICA^ADR_TARA^ADR_JUDET^ADR_LOCALITATE^ADR_DEN_STRADA^ADR_NR_STRADA^ADR_BLOC^ADR_SCARA^ADR_ETAJ^ADR_APARTAMENT^ADR_COD_POSTAL^ADR_SECTOR^ADR_COMPLETARE^WEB^TARA_FIRMA_MAMA\r\n"
            + "FIRMA TEST SRL^0^J2023001221018^29/11/2023^^SRL^România^Alba^Sat Limba, Comuna Ciugud^Str. X^1^^^^^000000^^^^\r\n"
            + "FIRMA TEST SRL^0^F1/365/2017^20/04/2017^^II^România^Alba^Sat Limba, Comuna Ciugud^Str. X^1^^^^^000000^^^^\r\n";
        const string states = "COD_INMATRICULARE^COD\r\nJ2023001221018^1084\r\nF1/365/2017^1048\r\nF1/365/2017^2080\r\n";

        var reduction = OnrcSnapshotReader.ReduceOpenData("firme-03-12-2026", new DateOnly(2026, 12, 3),
            new MemoryStream(Encoding.UTF8.GetBytes(firms)), new MemoryStream(Encoding.UTF8.GetBytes(states)), new OnrcPlacer(Fixture.Geography, Fixture.Localities));
        var table = OnrcSnapshotTable.FromBytes(reduction.Table);

        Assert.True(table.TryGet("J2023001221018", out var company));
        Assert.Equal((true, OnrcFormGroup.Companies, new DateOnly(2023, 11, 29), "RO_1071"), (company.Removed, company.Group, company.RegisteredOn, table.Places[company.Place]));
        Assert.True(table.TryGet("F1/365/2017", out var trader));
        Assert.Equal((false, OnrcFormGroup.SoleTraders), (trader.Removed, trader.Group));
    }

    [Fact]
    public void Observations_sum_UATs_counties_with_their_unplaced_firms_and_the_country()
    {
        var result = new OnrcHistoryResult(
            [new("2014-02-03", "a", 2014, 2013, "OGL-ROU-1.0"), new("2015-01-31", "b", 2015, 2014, "OGL-ROU-1.0")],
            [new(2014, "2014-02-03", "2015-01-31")],
            new Dictionary<string, int[]> { ["RO_1071"] = [2, 1, 0, 0], ["county:RO121"] = [1, 0, 0, 0], ["none"] = [0, 0, 0, 5] },
            new Dictionary<string, int[]>(),
            0);

        var observations = OnrcHistoryDatasets.Observations(OnrcHistoryDatasets.Closures, result, Fixture.Geography);
        double Value(string indicator, string geo) => observations.Single(o => o.IndicatorId == indicator && o.GeoId == geo && o.Period == "2014").Value;

        Assert.Equal(3, Value("onrc_closures", "RO_1071"));
        Assert.Equal(0, Value("onrc_closures", "RO_1017"));
        Assert.Equal(4, Value("onrc_closures", "RO121"));
        Assert.Equal(1, Value("onrc_closures_sole_traders", "RO121"));
        Assert.Equal(9, Value("onrc_closures", Fixture.Geography.CountryCode));
    }

    private static OnrcSnapshotTable Table(DateOnly date, params (string Code, bool Removed, string Place, OnrcFormGroup? Group, DateOnly? Registered)[] rows)
    {
        var builder = new OnrcSnapshotTableBuilder();
        foreach (var (code, removed, place, group, registered) in rows)
        {
            builder.Add(code, removed, group, registered, place);
        }

        return builder.Build(date);
    }

    private static CkanPackage Old(string name, string date) =>
        new(name, $"Firme înregistrate la Registrul Comerțului până la data de {date}", "uk-ogl", null, [Resource("3neradiatecusediu.csv"), Resource("4radiatecusediu.csv")]);

    private static CkanPackage New(string name) =>
        new(name, "Firme", "CC-BY-4.0", null, [new CkanResource("OD_FIRME.CSV", "CSV", "https://data.gov.ro/x/od_firme.csv", null), new CkanResource("OD_STARE_FIRMA.CSV", "CSV", "https://data.gov.ro/x/od_stare_firma.csv", null)]);

    private static CkanResource Resource(string file) => new(file, "CSV", "https://data.gov.ro/x/download/" + file, null);

    private static OnrcSnapshotFile File(string name, string text) =>
        new("https://data.gov.ro/x/download/" + name, () => new MemoryStream(Encoding.UTF8.GetBytes(text)));
}
