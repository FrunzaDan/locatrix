using System.Text;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Onrc;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Countries.RO.Geography;

namespace Locatrix.Tests.Countries.RO.Sources.Onrc;

/// <summary>
/// The ONRC trade register (wave 24, ADR-0077). The sample rows are real rows of <c>OD_FIRME.CSV</c> of
/// <c>firme-03-12-2026</c> (registration code, date, legal form, county, locality, sector and parent's country as
/// published) with the name, CUI, EUID, street, number, block, staircase, floor, flat, postcode, supplement and web site
/// replaced (Research 13); their state codes are the real lines of <c>OD_STARE_FIRMA.CSV</c>. Two rows are made up and
/// say so. <c>Fixtures/OnrcNStareFirma-2026-12-03.csv</c> is the public state code list as published.
/// </summary>
public class OnrcTests
{
    private const string Header = "﻿DENUMIRE^CUI^COD_INMATRICULARE^DATA_INMATRICULARE^EUID^FORMA_JURIDICA^ADR_TARA^ADR_JUDET^ADR_LOCALITATE^ADR_DEN_STRADA^ADR_NR_STRADA^ADR_BLOC^ADR_SCARA^ADR_ETAJ^ADR_APARTAMENT^ADR_COD_POSTAL^ADR_SECTOR^ADR_COMPLETARE^WEB^TARA_FIRMA_MAMA";

    private static readonly string[] Rows =
    [
        "FIRMA TEST SRL^0^J2023001221018^29/11/2023^^SRL^România^Alba^Sat Limba, Comuna Ciugud^Str. X^1^^^^^000000^^^^",
        "FIRMA TEST SRL^0^F1/365/2017^20/04/2017^^II^România^Alba^Sat Limba, Comuna Ciugud^Str. X^1^^^^^000000^^^^",
        "FIRMA TEST SRL^0^F01/146/1992^13/05/1992^^AF^România^Alba^Municipiul Alba Iulia^Str. X^1^^^^^000000^0^^^",
        "FIRMA TEST SRL^0^J01/451/1991^31/05/1991^^SRL^România^Alba^Municipiul Alba Iulia^Str. X^1^^^^^000000^0^^^",
        "FIRMA TEST SRL^0^F40/91/1993^26/07/1993^^PF^România^Bucureşti^Bucureşti Sectorul 2^Str. X^1^^^^^000000^2^^^",
        "FIRMA TEST SRL^0^J40/2066/1991^19/04/1991^^SRL^România^Bucureşti^Bucureşti Sectorul 2^Str. X^1^^^^^000000^2^^^România",
        "FIRMA TEST SRL^0^F2021000104235^15/02/2021^^PFA^România^Ilfov^Comuna 1 Decembrie^Str. X^1^^^^^000000^^^^",
        "FIRMA TEST SRL^0^J23/379/2002^11/03/2002^^SRL^România^Ilfov^Comuna 1 Decembrie^Str. X^1^^^^^000000^7^^^",
        "FIRMA TEST SRL^0^F1/923/2014^20/11/2014^^PFA^România^Alba^Loc. Câmpeni, Oraş Câmpeni^Str. X^1^^^^^000000^^^^",
        "FIRMA TEST SRL^0^J29/957/2007^13/04/2007^^SRL^România^Prahova^***localitatea negasita***^Str. X^1^^^^^000000^0^^^",
        "FIRMA TEST SRL^0^J2026058001008^14/10/2026 08:28:12^^SRL^România^Alba^Municipiul Alba Iulia^Str. X^1^^^^^000000^^^^",
        "FIRMA TEST SRL^0^J1991015421401^11/12/1991^^SRL^România^Bucureşti^Bucureşti Sectorul 4^Str. X^1^^^^^000000^4^^^",
        "FIRMA TEST SRL^0^J40/6007/1997^25/07/1997^^SRL^România^Bucureşti^Bucureşti Sectorul 3^Str. X^1^^^^^000000^3^^^",
        "FIRMA TEST SRL^0^J40/3307/2011^21/03/2011^^SRL^România^Bucureşti^Bucureşti Sectorul 2^Str. X^1^^^^^000000^2^^^",
        "FIRMA TEST SRL^0^J40/10029/2018^13/07/2018^^N/A^România^Bucureşti^Bucureşti Sectorul 1^Str. X^1^^^^^000000^1^^^Italia",
        "FIRMA TEST SRL^0^J2023008198401^03/05/2023^^SRL^România^Bucureşti^Bucureşti Sectorul 6^Str. X^1^^^^^000000^6^^^",
        // Made up: the code of row 6 again with an Ilfov seat (ONRC lists 4,773 repeated codes so), and a row with no county.
        "FIRMA TEST SRL^0^J40/2066/1991^19/04/1991^^SRL^România^Ilfov^Comuna 1 Decembrie^Str. X^1^^^^^000000^^^^",
        "FIRMA TEST SRL^0^J40/99999/1999^01/02/1999^^SRL^^^^^^^^^^^^^^",
    ];

    private const string States = """
        COD_INMATRICULARE^COD
        J2023001221018^1084
        F1/365/2017^1084
        F01/146/1992^1084
        J01/451/1991^1084
        F40/91/1993^1084
        J40/2066/1991^1048
        F2021000104235^1048
        J23/379/2002^1084
        F1/923/2014^1084
        J29/957/2007^1084
        J2026058001008^1048
        J1991015421401^1074
        J40/6007/1997^1049
        J40/3307/2011^1070
        J40/3307/2011^1139
        J40/3307/2011^2069
        J40/10029/2018^1048
        J2023008198401^1048
        J2023008198401^1074
        J2023008198401^2065
        """;

    // Made up (the real list holds other firms): one branch of a sample firm, one of a code OD_FIRME does not have.
    private const string Branches = "COD_INMATRICULARE^TIP_UNITATE^DENUMIRE_SUCURSALA^EUID^COD_FISCAL^TARA\r\nJ40/3307/2011^Sucursală^[removed]^^^Italia\r\nJ99/1/2000^Sucursală^[removed]^^^Grecia\r\n";

    private static readonly DateOnly Snapshot = new(2026, 12, 3);

    private static readonly (GeographyReference Geography, UatLocalities Localities) Fixture = MatcherGeography.WithLocalities();

    private static MemoryStream Text(string text) => new(Encoding.UTF8.GetBytes(text.Replace("\r\n", "\n", StringComparison.Ordinal).Replace("\n", "\r\n", StringComparison.Ordinal)));

    private static FileStream StateNames() => File.OpenRead(Path.Combine(AppContext.BaseDirectory, "Fixtures", "OnrcNStareFirma-2026-12-03.csv"));

    private static OnrcReduction Reduce()
    {
        using var firms = Text(Header + "\n" + string.Join("\n", Rows) + "\n");
        using var states = Text(States + "\n");
        using var names = StateNames();
        using var branches = Text(Branches);
        return OnrcReduction.Reduce(firms, states, names, branches, Snapshot, new OnrcPlacer(Fixture.Geography, Fixture.Localities));
    }

    private static OnrcPlaceCounts At(OnrcReduction reduction, string key) => reduction.Places.Single(p => p.Key == key);

    private static int State(OnrcPlaceCounts counts, OnrcState state) =>
        Enumerable.Range(0, OnrcReduction.Groups).Sum(g => counts.States[((int)state * OnrcReduction.Groups) + g]);

    [Fact]
    public void Registration_codes_get_distinct_exact_keys()
    {
        string[] codes = ["J40/2066/1991", "J40/2066/199", "J4/02066/1991", "F40/2066/1991", "J2023001221018", "J0", "J00", "C99/9/9999"];
        var keys = codes.Select(c => OnrcFiles.TryKey(c, out var k) ? k : throw new InvalidOperationException(c)).ToList();

        Assert.Equal(codes.Length, keys.Distinct().Count());
        Assert.False(OnrcFiles.TryKey("J40-2066", out _));
        Assert.False(OnrcFiles.TryKey("", out _));
    }

    [Theory]
    [InlineData("13/02/1991", 1991, 2, 13)]
    [InlineData("22/04/2026 10:20:15", 2026, 4, 22)]
    public void Reads_both_date_shapes(string text, int year, int month, int day) =>
        Assert.Equal(new DateOnly(year, month, day), OnrcFiles.ParseDate(text));

    [Theory]
    [InlineData("")]
    [InlineData("31/02/2020")]
    public void A_blank_or_impossible_date_is_none(string text) => Assert.Null(OnrcFiles.ParseDate(text));

    [Theory]
    [InlineData("Sat Limba, Comuna Ciugud", new[] { "Comuna Ciugud", "Limba" })]
    [InlineData("Loc. Câmpeni, Oraş Câmpeni", new[] { "Oraş Câmpeni", "Câmpeni" })]
    [InlineData("Municipiul Alba Iulia", new[] { "Municipiul Alba Iulia" })]
    [InlineData("Bucureşti Sectorul 2", new[] { "Bucureşti Sectorul 2" })]
    public void Locality_candidates_put_the_uat_first(string locality, string[] expected) =>
        Assert.Equal(expected, OnrcPlacer.Candidates(locality));

    [Fact]
    public void Every_code_of_the_state_list_is_a_state_or_a_mention()
    {
        using var stream = StateNames();
        var names = OnrcFiles.ReadStateNames(stream);
        var bits = names.Keys.GroupBy(OnrcStates.BitOf).ToDictionary(g => g.Key, g => g.Count());

        Assert.Equal(197, names.Count);
        Assert.DoesNotContain(OnrcStates.UnknownBit, bits.Keys);
        Assert.Equal(1, bits[OnrcStates.RemovedBit]);
        Assert.Equal(22, bits[OnrcStates.InsolvencyBit]);
        Assert.Equal(12, bits[OnrcStates.DissolutionBit]);
        Assert.Equal(5, bits[OnrcStates.InactiveBit]);
        Assert.Equal(2, bits[OnrcStates.OperatingBit]);
        Assert.Equal(155, bits[0]);
        Assert.Equal("funcțiune", names[1048]);
        Assert.Equal(OnrcStates.UnknownBit, OnrcStates.BitOf(9999));
    }

    [Theory]
    [InlineData(new[] { 1084, 1048 }, OnrcState.Removed)]
    [InlineData(new[] { 1070, 1139, 2069 }, OnrcState.Insolvency)]
    [InlineData(new[] { 1049, 1074, 2120 }, OnrcState.Dissolution)]
    [InlineData(new[] { 1048, 1074, 2065 }, OnrcState.Inactive)]
    [InlineData(new[] { 1048, 2069 }, OnrcState.Operating)]
    [InlineData(new[] { 1050 }, OnrcState.Other)]
    [InlineData(new int[0], OnrcState.Other)]
    public void A_firm_with_several_codes_gets_the_first_state_by_precedence(int[] codes, OnrcState expected) =>
        Assert.Equal(expected, OnrcStates.StateOf((byte)codes.Aggregate(0, (mask, c) => mask | OnrcStates.BitOf(c))));

    [Theory]
    [InlineData("SRL", OnrcFormGroup.Companies, true)]
    [InlineData("PFA", OnrcFormGroup.SoleTraders, true)]
    [InlineData("AF", OnrcFormGroup.SoleTraders, true)]
    [InlineData("OCR", OnrcFormGroup.Cooperatives, true)]
    [InlineData("N/A", OnrcFormGroup.Other, true)]
    [InlineData("XYZ", OnrcFormGroup.Other, false)]
    public void Legal_forms_fall_in_four_groups(string form, OnrcFormGroup group, bool known) =>
        Assert.Equal((group, known), OnrcForms.GroupOf(form));

    [Fact]
    public void The_reader_never_keeps_a_name_or_an_address()
    {
        // Research 13: the firm record holds six fields; the name, CUI, EUID, street … web columns are never read.
        Assert.Equal(["Code", "RegisteredOn", "Form", "County", "Locality", "ParentCountry"],
            typeof(OnrcFirm).GetProperties().Select(p => p.Name).ToArray());
        string[] never = ["DENUMIRE", "CUI", "EUID", "ADR_DEN_STRADA", "ADR_NR_STRADA", "ADR_BLOC", "ADR_SCARA", "ADR_ETAJ", "ADR_APARTAMENT", "ADR_COD_POSTAL", "ADR_COMPLETARE", "WEB"];
        Assert.Empty(OnrcFiles.FirmColumns.Intersect(never));

        var header = Header.TrimStart('﻿');
        var columns = OnrcFiles.Columns(header, OnrcFiles.FirmColumns, "OD_FIRME");
        var firm = OnrcFiles.ParseFirm(Rows[5], columns, header.Split('^').Length);
        Assert.Equal(new OnrcFirm("J40/2066/1991", "19/04/1991", "SRL", "Bucureşti", "Bucureşti Sectorul 2", "România"), firm);
        Assert.DoesNotContain(new object?[] { firm!.Code, firm.RegisteredOn, firm.Form, firm.County, firm.Locality, firm.ParentCountry },
            v => v is string s && (s.Contains("FIRMA", StringComparison.Ordinal) || s.Contains("Str.", StringComparison.Ordinal)));
    }

    [Fact]
    public void Reduces_the_sample_to_counts_per_place()
    {
        var reduction = Reduce();

        Assert.Equal(18, reduction.FirmsRead);
        var all = reduction.Places.Select(p => p.States.Sum()).Sum();
        Assert.Equal(17, all); // the repeated code is counted once
        var bucharest = At(reduction, "RO_179132");
        Assert.Equal(7, bucharest.States.Sum());
        Assert.Equal(2, State(bucharest, OnrcState.Operating));
        Assert.Equal(2, State(bucharest, OnrcState.Inactive));
        Assert.Equal(1, State(bucharest, OnrcState.Dissolution));
        Assert.Equal(1, State(bucharest, OnrcState.Insolvency));
        Assert.Equal(1, State(bucharest, OnrcState.Removed));
        Assert.Equal(1, bucharest.ForeignParent[0]); // Italia, not România
        Assert.Equal(1, bucharest.EuBranches[0]);
        Assert.Equal(2, At(reduction, "RO_1071").States.Sum()); // "Sat Limba, Comuna Ciugud"
        Assert.Equal(1, At(reduction, "RO_1455").States.Sum()); // "Loc. Câmpeni, Oraş Câmpeni"
        Assert.Equal(2, At(reduction, "RO_102543").States.Sum()); // "Comuna 1 Decembrie", the repeat left out
        Assert.Equal(1, At(reduction, OnrcReduction.CountyKey("RO316")).States.Sum()); // "***localitatea negasita***"
        Assert.Equal(1, State(At(reduction, OnrcReduction.NoCountyKey), OnrcState.Other)); // no state line
        var albaIulia = At(reduction, "RO_1017");
        Assert.Equal(1, albaIulia.Ages[0]); // registered 14/10/2026, in operation
        Assert.Equal(1, albaIulia.Registrations[((1991 - 1990) * 4) + (int)OnrcFormGroup.Companies]);
        Assert.Equal(1, albaIulia.Registrations[((1992 - 1990) * 4) + (int)OnrcFormGroup.SoleTraders]); // AF

        var messages = reduction.Issues.Select(i => i.Message).ToList();
        Assert.Contains(messages, m => m.Contains("1 rows repeat an earlier row's registration code", StringComparison.Ordinal));
        Assert.Contains(messages, m => m.StartsWith("ONRC seats: 17 firms, 15 placed on a UAT", StringComparison.Ordinal));
        Assert.Contains(reduction.Issues, i => i.Code == "geo.unmatched" && i.Message.Contains("localitatea negasita", StringComparison.Ordinal) && i.Message.Contains("RO316 1", StringComparison.Ordinal));
        Assert.Contains(reduction.Issues, i => i.Code == "geo.unmatched" && i.Message.Contains("blank county", StringComparison.Ordinal));
        Assert.Contains(messages, m => m.Contains("1 branches of 1 registration codes that OD_FIRME does not have", StringComparison.Ordinal));
    }

    [Fact]
    public void Counties_hold_their_firms_on_no_uat_and_the_country_holds_every_firm()
    {
        var reduction = Reduce();

        var observations = OnrcDatasetBuilder.Observations(OnrcDatasets.ByState, reduction, Fixture.Geography);
        double Value(string indicator, string geo) => observations.Single(o => o.IndicatorId == indicator && o.GeoId == geo).Value;

        Assert.Equal(0, Value("onrc_firms_registered", "RO_1213")); // Aiud: in the register's list of UATs, no firm
        Assert.Equal(1, Value("onrc_firms_registered", "RO316")); // Prahova: only the firm on no UAT
        Assert.Equal(6, Value("onrc_firms_registered", "RO121")); // Alba: Ciugud 2 + Alba Iulia 3 + Câmpeni 1
        Assert.Equal(17, Value("onrc_firms_registered", "RO"));
        Assert.Equal(4, Value("onrc_firms_operating", "RO"));
        Assert.Equal(1, Value("onrc_operating_sole_traders", "RO"));
        Assert.All(observations, o => Assert.Equal("2026", o.Period));
    }

    [Fact]
    public void Registrations_run_from_1991_to_the_year_before_the_register()
    {
        var observations = OnrcDatasetBuilder.Observations(OnrcDatasets.Registrations, Reduce(), Fixture.Geography);
        var periods = observations.Select(o => o.Period).Distinct().Order(StringComparer.Ordinal).ToList();

        Assert.Equal("1991", periods[0]);
        Assert.Equal("2025", periods[^1]);
        Assert.Equal(3, observations.Single(o => o.IndicatorId == "onrc_registrations" && o.GeoId == "RO" && o.Period == "1991").Value);
        Assert.Equal(3, observations.Single(o => o.IndicatorId == "onrc_registrations_companies" && o.GeoId == "RO" && o.Period == "1991").Value);
    }

    [Fact]
    public void The_median_age_is_the_lower_median_of_each_level()
    {
        var observations = OnrcDatasetBuilder.Observations(OnrcDatasets.Age, Reduce(), Fixture.Geography);
        Observation? Median(string geo) => observations.SingleOrDefault(o => o.IndicatorId == "onrc_median_age" && o.GeoId == geo);

        // Bucharest in operation: 19/04/1991 (35 years) and 13/07/2018 (8): the value at position ⌈2/2⌉ is 8.
        Assert.Equal(8, Median("RO_179132")!.Value);
        // The country: 0 (14/10/2026), 5 (15/02/2021), 8, 35: position 2 → 5.
        Assert.Equal(5, Median("RO")!.Value);
        Assert.Null(Median("RO_1213")); // no firm in operation
        Assert.Equal(1, observations.Single(o => o.IndicatorId == "onrc_age_20_plus" && o.GeoId == "RO").Value);
        Assert.Equal(1, observations.Single(o => o.IndicatorId == "onrc_age_under_1" && o.GeoId == "RO").Value);
    }

    [Fact]
    public void Picks_the_newest_pair_of_packages_by_the_date_in_their_names()
    {
        static CkanPackage P(string name) => new(name, name, "CC-BY-4.0", null, []);
        var (firms, codes, snapshot) = OnrcDatasetBuilder.Newest([P("firme-04-11-2026"), P("nomenclatoare-04-11-2026"), P("firme-03-12-2026"), P("nomenclatoare-03-12-2026"), P("firme-09-12-2026"), P("alt-set")]);

        Assert.Equal("firme-03-12-2026", firms.Name); // 09-12 has no code list of its date
        Assert.Equal("nomenclatoare-03-12-2026", codes.Name);
        Assert.Equal(new DateOnly(2026, 12, 3), snapshot);
    }

    [Fact]
    public void A_newer_onrc_package_is_noticed_by_the_catalogue_answer_without_a_refresh()
    {
        // ADR-0034: build --changed asks the live package_search of organisation onrc and compares "N packages, latest <modified>".
        // The answers are trimmed (names and dates as served on 2026-12-09; the fourth package is made up).
        const string Url = "https://data.gov.ro/api/3/action/package_search?q=%2A%3A%2A&rows=100&fq=organization%3Aonrc";
        static byte[] Answer(int count, params (string Name, string Modified)[] packages) => Encoding.UTF8.GetBytes(
            "{\"success\": true, \"result\": {\"count\": " + count + ", \"results\": [" +
            string.Join(",", packages.Select(p => $"{{\"name\": \"{p.Name}\", \"metadata_modified\": \"{p.Modified}\", \"resources\": []}}")) + "]}}");
        var recorded = Answer(84, ("firme-03-12-2026", "2026-12-09T05:01:09.721273"), ("nomenclatoare-03-12-2026", "2026-12-09T04:53:56.825010"));
        var live = Answer(86, ("firme-14-01-2027", "2027-01-15T05:01:09.000000"), ("nomenclatoare-14-01-2027", "2027-01-15T04:53:56.000000"), ("firme-03-12-2026", "2026-12-09T05:01:09.721273"));
        var now = DateTimeOffset.Parse("2027-01-16T05:00:00Z", System.Globalization.CultureInfo.InvariantCulture);
        Assert.Equal(SourceKinds.CkanSearch, SourceVersions.KindOf(Url, null));
        var version = new SourceVersion(
            SourceKinds.CkanSearch, Url, Url, SourceVersions.MarkerOf(SourceKinds.CkanSearch, recorded));
        var previous = new BuildStepResult("ro-onrc-firms-by-state", "dataset", DatasetStatus.Published, now, 1, 1, 1, [])
        {
            Sources = new StepSources([version], 0, []),
        };

        var same = SourceFreshness.Decide(previous,
            [SourceFreshness.Compare(version, SourceVersions.MarkerOf(SourceKinds.CkanSearch, recorded), null)],
            ChangedMode.Strict, now);
        var newer = SourceFreshness.Decide(previous,
            [SourceFreshness.Compare(version, SourceVersions.MarkerOf(SourceKinds.CkanSearch, live), null)],
            ChangedMode.Strict, now);

        Assert.False(same.Ran);
        Assert.True(newer.Ran);
        Assert.Contains("86 packages, latest 2027-01-15T05:01:09.000000", newer.Reason, StringComparison.Ordinal);
    }

    [Fact]
    public void Every_onrc_step_records_its_catalogue_request_as_a_dated_source()
    {
        // The two searches the builders make (100 and 200 rows) are both dated by SourceVersions, so --changed can probe them.
        foreach (var rows in new[] { 100, 200 })
        {
            var url = $"https://data.gov.ro/api/3/action/package_search?q=%2A%3A%2A&rows={rows}&fq=organization%3Aonrc";
            Assert.Equal(SourceKinds.CkanSearch, SourceVersions.KindOf(url, null));
        }
    }

    [Fact]
    public void Every_firm_count_says_its_firms_are_not_listed_and_the_median_has_no_listing()
    {
        // ADR-0084, owner 2026-12-11: ONRC firms are shown as totals only, never with a list (no related list either).
        var indicators = OnrcDatasets.All.SelectMany(d => d.Indicators).Concat(OnrcHistoryDatasets.All.SelectMany(d => d.Indicators)).ToList();
        Assert.All(indicators.Where(i => i.Aggregation == Locatrix.Domain.Catalog.Aggregation.Sum), i => Assert.Equal(new Locatrix.Domain.Catalog.IndicatorListing(), i.Listing));
        Assert.Null(OnrcDatasets.MedianAgeIndicator.Listing);
    }

    [Theory]
    [InlineData(1991, 4, 19, 35)]
    [InlineData(2025, 12, 3, 1)]
    [InlineData(2025, 12, 4, 0)]
    public void Age_is_counted_in_completed_years(int year, int month, int day, int age) =>
        Assert.Equal(age, OnrcReduction.AgeOn(new DateOnly(year, month, day), Snapshot));
}
