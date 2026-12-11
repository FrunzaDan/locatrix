using System.Text;
using Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Items;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Infofer;

/// <summary>
/// The railway timetables of Informatică Feroviară (data.gov.ro, 2026-27, downloaded 2026-12-04) and the GTFS exporter's
/// station positions. The XML lines are the files' own (Transferoviar Călători's R 10340, shortened to its first two and
/// last three stretches; the calendars of CFR Călători's IC 572 and IC 573), the stops the exporter's.
/// </summary>
public sealed class RailTimetableTests
{
    private const string Header = """
        <?xml version="1.0" encoding="UTF-8"?>
        <XmlIf encoding="UTF-8" version="1.0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="trnIfSchema_v4.xsd">
            <XmlMts>
                <Mt DataExport="20261202" MtValabilDeLa="20261213" MtValabilPinaLa="20271211" Versiune="1">
                    <Trenuri>
        """;

    private const string Footer = """
                    </Trenuri>
                </Mt>
            </XmlMts>
        </XmlIf>
        """;

    /// <summary>R 10340 Târgu Bujor → Galați, Sundays (Zile 320): first two stretches and the last three.</summary>
    internal const string Sunday10340 = """
                <Tren CategorieTren="R" KmCum="53067.0" Lungime="300" Numar="10340" Operator="228389" Proprietar="228389" Putere="" Rang="4"
                    Servicii="2" Tonaj="600">
                    <Trase>
                        <Trasa CodStatieFinala="71059" CodStatieInitiala="61884" Id="1" Tip="Implicita">
                            <ElementTrasa Ajustari="0" CodStaDest="61872" CodStaOrigine="61884" DenStaDestinatie="Umbrăreşti Sat h."
                                DenStaOrigine="Târgu Bujor" Km="2117" Lungime="300" OraP="8880" OraS="9090" Rci="R" Rco="R" Restrictie="0"
                                Secventa="1" StationareSecunde="0" TipOprire="N" Tonaj="600" VitezaLivret="70"/>
                            <ElementTrasa Ajustari="0" CodStaDest="61860" CodStaOrigine="61872" DenStaDestinatie="Băleni h."
                                DenStaOrigine="Umbrăreşti Sat h." Km="4470" Lungime="300" OraP="9120" OraS="9450" Rci="R" Rco="R" Restrictie="0"
                                Secventa="2" StationareSecunde="30" TipOprire="C" Tonaj="600" VitezaLivret="70"/>
                            <ElementTrasa Ajustari="0" CodStaDest="72948" CodStaOrigine="61755" DenStaDestinatie="Km.3+000 h."
                                DenStaOrigine="Tuluceşti Hm." Km="10573" Lungime="300" OraP="12240" OraS="13200" Rci="R" Rco="R" Restrictie="0"
                                Secventa="10" StationareSecunde="60" TipOprire="C" Tonaj="600" VitezaLivret="60"/>
                            <ElementTrasa Ajustari="0" CodStaDest="71059" CodStaOrigine="72948" DenStaDestinatie="Galaţi" DenStaOrigine="Km.3+000 h."
                                Km="3000" Lungime="300" OraP="13200" OraS="13620" Rci="R" Rco="R" Restrictie="0" Secventa="11" StationareSecunde="0"
                                TipOprire="N" Tonaj="600" VitezaLivret="60"/>
                            <ElementTrasa Ajustari="0" CodStaDest="71059" CodStaOrigine="71059" DenStaDestinatie="Galaţi" DenStaOrigine="Galaţi"
                                Km="0" Lungime="300" OraP="13620" OraS="13620" Rci="R" Rco="R" Restrictie="0" Secventa="12" StationareSecunde="0"
                                TipOprire="N" Tonaj="600" VitezaLivret="0"/>
                            <ModificariInParcurs/>
                        </Trasa>
                    </Trase>
                    <Grupe/>
                    <RestrictiiTren>
                        <CalendarTren DeLa="20261213" Id="1" PinaLa="20271211" Tip="Da" Zile="320"/>
                    </RestrictiiTren>
                </Tren>
        """;

    /// <summary>
    /// CFR Călători's IR-N 1644 Cluj Napoca → Brașov (every day but 31 December), shortened to stretches 24–28 and 38: it
    /// leaves Sighișoara at 23:39, waits at Albești Târnava for a technical stop ("T") and reaches Vânători after midnight.
    /// </summary>
    internal const string Night1644 = """
                <Tren CategorieTren="IR-N" KmCum="327518.0" Lungime="300" Numar="1644" Operator="6100826" Proprietar="6100826" Putere="" Rang="3"
                    Servicii="22" Tonaj="600">
                    <Trase>
                        <Trasa CodStatieFinala="30691" CodStatieInitiala="32015" Id="1" Tip="Implicita">
                            <ElementTrasa Ajustari="0" CodStaDest="31217" CodStaOrigine="31243" DenStaDestinatie="Sighişoara"
                                DenStaOrigine="Daneş Hm." Km="7235" Lungime="600" OraP="84420" OraS="84840" Rci="IR-N" Rco="IR-N" Restrictie="120"
                                Secventa="24" StationareSecunde="0" TipOprire="N" Tonaj="800" VitezaLivret="140"/>
                            <ElementTrasa Ajustari="-60" CodStaDest="31190" CodStaOrigine="31217" DenStaDestinatie="Albeşti Târnava Hm."
                                DenStaOrigine="Sighişoara" Km="4785" Lungime="600" OraP="85140" OraS="85620" Rci="IR-N" Rco="IR-N" Restrictie="0"
                                Secventa="25" StationareSecunde="300" TipOprire="C" Tonaj="800" VitezaLivret="120"/>
                            <ElementTrasa Ajustari="0" CodStaDest="31164" CodStaOrigine="31190" DenStaDestinatie="Vânători Hm."
                                DenStaOrigine="Albeşti Târnava Hm." Km="5116" Lungime="600" OraP="85920" OraS="86460" Rci="IR-N" Rco="IR-N"
                                Restrictie="0" Secventa="26" StationareSecunde="300" TipOprire="T" Tonaj="800" VitezaLivret="120"/>
                            <ElementTrasa Ajustari="0" CodStaDest="31140" CodStaOrigine="31164" DenStaDestinatie="Mureni Hm."
                                DenStaOrigine="Vânători Hm." Km="6832" Lungime="600" OraP="120" OraS="840" Rci="IR-N" Rco="IR-N" Restrictie="0"
                                Secventa="27" StationareSecunde="60" TipOprire="C" Tonaj="800" VitezaLivret="100"/>
                            <ElementTrasa Ajustari="0" CodStaDest="31102" CodStaOrigine="31140" DenStaDestinatie="Beia Hm." DenStaOrigine="Mureni Hm."
                                Km="18343" Lungime="600" OraP="840" OraS="2520" Rci="IR-N" Rco="IR-N" Restrictie="120" Secventa="28"
                                StationareSecunde="0" TipOprire="N" Tonaj="800" VitezaLivret="50"/>
                            <ElementTrasa Ajustari="0" CodStaDest="30691" CodStaOrigine="30691" DenStaDestinatie="Braşov" DenStaOrigine="Braşov"
                                Km="0" Lungime="600" OraP="11700" OraS="11700" Rci="IR-N" Rco="IR-N" Restrictie="0" Secventa="38"
                                StationareSecunde="0" TipOprire="N" Tonaj="800" VitezaLivret="0"/>
                        </Trasa>
                    </Trase>
                    <RestrictiiTren>
                        <CalendarTren DeLa="20261213" Id="1" PinaLa="20261230" Tip="Da" Zile="383"/>
                        <CalendarTren DeLa="20270101" Id="2" PinaLa="20271211" Tip="Da" Zile="383"/>
                    </RestrictiiTren>
                </Tren>
        """;

    internal static RailTimetableFile Parse(string trains) =>
        RailTimetable.Parse(new MemoryStream(Encoding.UTF8.GetBytes(Header + trains + Footer)));

    /// <summary>A train with the given calendar and stops (Bucharest, Galați: codes of the timetables).</summary>
    internal static string Train(string number, string calendar, string firstStop = "10017", string lastStop = "71059", string number2Prefix = "") => $"""
                <Tren CategorieTren="IC" Numar="{number2Prefix}{number}" Operator="6100826">
                    <Trase><Trasa Id="1" Tip="Implicita">
                        <ElementTrasa CodStaDest="{lastStop}" CodStaOrigine="{firstStop}" DenStaDestinatie="Galaţi" DenStaOrigine="Bucureşti Nord Gr.A" Km="229000" TipOprire="N"/>
                    </Trasa></Trase>
                    <RestrictiiTren>{calendar}</RestrictiiTren>
                </Tren>
        """;

    [Fact]
    public void Reads_the_departure_and_arrival_times_of_each_call()
    {
        var train = Assert.Single(Parse(Sunday10340).Trains);

        // Departure (OraP) from each call's stretch, arrival (OraS) of the stretch before; none before the first or after the last.
        Assert.Equal(
            [(null, 8880), (9090, 9120), (9450, 12240), ((int?)13620, (int?)null)],
            train.Calls.Select(c => (c.Arrival, c.Departure)));
        Assert.Equal(train.Calls, train.Stops);
        Assert.False(train.CallsTwiceAtAStation);
    }

    [Fact]
    public void A_train_over_midnight_keeps_counting_past_a_day()
    {
        var train = Assert.Single(Parse(Night1644).Trains);

        // Daneș (first origin, no stop), Sighișoara (C), Vânători (C, after the technical stop at Albești), Brașov (last).
        Assert.Equal(["31243", "31217", "31164", "30691"], train.Calls.Select(c => c.Code));
        // The arrival at Vânători is 86,460 in the file; its departure is written 120 and read as 86,520 (00:02 next day).
        Assert.Equal(
            [(null, 84420), (84840, 85140), (86460, 86520), ((int?)RailTimetable.Day + 11700, (int?)null)],
            train.Calls.Select(c => (c.Arrival, c.Departure)));
        Assert.False(train.RunsOn(new DateOnly(2026, 12, 31)));
        Assert.True(train.RunsOn(new DateOnly(2027, 1, 1)));
    }

    [Theory]
    [InlineData(600, null, 600)]
    [InlineData(600, 87000, 87000)]
    [InlineData(84000, 84420, 84000)]
    [InlineData(120, 86460, 86520)]
    [InlineData(100, 200_000, 100 + (2 * 86_400))]
    public void Unwrap_adds_a_day_to_a_time_more_than_half_a_day_before_the_previous(int time, int? previous, int expected) =>
        Assert.Equal(expected, RailTimetable.Unwrap(time, previous));

    [Fact]
    public void Reads_the_validity_the_calls_and_the_stretches_of_a_train()
    {
        var file = Parse(Sunday10340);

        Assert.Equal((new DateOnly(2026, 12, 13), new DateOnly(2027, 12, 11)), (file.ValidFrom, file.ValidTo));
        var train = Assert.Single(file.Trains);
        Assert.Equal(("10340", "R", 1), (train.Number, train.Category, train.Routes));
        // The first origin, every origin with a passenger stop ("C") and the last destination; "Km.3+000 h." (N) is passed.
        Assert.Equal(["61884", "61872", "61755", "71059"], train.Calls.Select(c => c.Code));
        Assert.Equal(["Târgu Bujor", "Umbrăreşti Sat h.", "Tuluceşti Hm.", "Galaţi"], train.Calls.Select(c => c.Name));
        Assert.Equal(5, train.Segments.Count);
        Assert.Equal(new RailSegment("61884", "61872", 2117), train.Segments[0]);
        var calendar = Assert.Single(train.Calendars);
        Assert.Equal((true, 320), (calendar.Runs, calendar.Days));
    }

    [Fact]
    public void Calendar_bits_are_monday_to_sunday_as_the_timetables_single_dates_show()
    {
        // IC 572 (Zile 320, bit 6) is listed on single dates that are Sundays; IC 573 (Zile 272, bit 4) on Fridays.
        var sundays = new RailCalendar(new DateOnly(2026, 12, 13), new DateOnly(2026, 12, 13), true, 320);
        var fridays = new RailCalendar(new DateOnly(2026, 12, 18), new DateOnly(2026, 12, 18), true, 272);

        Assert.Equal(DayOfWeek.Sunday, new DateOnly(2026, 12, 13).DayOfWeek);
        Assert.True(sundays.Covers(new DateOnly(2026, 12, 13)));
        Assert.True(fridays.Covers(new DateOnly(2026, 12, 18)));
        Assert.False(new RailCalendar(new DateOnly(2026, 12, 13), new DateOnly(2027, 12, 11), true, 320).Covers(new DateOnly(2026, 12, 19)));
        // Monday–Friday (Zile 287 = bits 0–4 and the undocumented bit 8).
        var weekdays = new RailCalendar(new DateOnly(2026, 12, 13), new DateOnly(2027, 12, 11), true, 287);
        Assert.True(weekdays.Covers(new DateOnly(2026, 12, 14)));
        Assert.False(weekdays.Covers(new DateOnly(2026, 12, 19)));
        Assert.False(weekdays.Covers(new DateOnly(2027, 12, 13)));
        Assert.Equal(0, RailTimetable.WeekdayIndex(new DateOnly(2026, 12, 14)));
    }

    [Fact]
    public void Counts_trains_per_weekday_as_the_share_of_weekdays_each_train_runs()
    {
        var file = Parse(
            Train("1", """<CalendarTren DeLa="20261213" Id="1" PinaLa="20271211" Tip="Da" Zile="383"/>""") +   // every day
            Train("2", """<CalendarTren DeLa="20261213" Id="1" PinaLa="20271211" Tip="Da" Zile="287"/>""") +   // Mon–Fri
            Train("3", """<CalendarTren DeLa="20261213" Id="1" PinaLa="20271211" Tip="Da" Zile="320"/>""") +   // Sundays
            Train("4", """<CalendarTren DeLa="20270614" Id="1" PinaLa="20270912" Tip="Da" Zile="799"/>""") +   // summer, Mon–Fri
            Train("5", """<CalendarTren DeLa="20261213" Id="1" PinaLa="20271211" Tip="Da" Zile="256"/>""") +   // no weekday bit
            Train("6", "") +
            Train("7", """<CalendarTren DeLa="20261213" Id="1" PinaLa="20271211" Tip="Nu" Zile="383"/>""") +
            Train("10037", """<CalendarTren DeLa="20261213" Id="1" PinaLa="20271211" Tip="Da" Zile="383"/>""", number2Prefix: "Auto"));
        Assert.Equal(260, file.Weekdays().Count());

        var (stations, summary) = RailStations.Aggregate(
            [new RailOperatorTimetable("SNTFC \"CFR Calatori\" S.A.", "infofer-timetables", "x", file)],
            new Dictionary<string, RailStopPoint> { ["10017"] = new("10017", "Bucureşti Nord Gr.A", "normal", 26.073465, 44.446652) });

        Assert.Equal((8, 4), (summary.TrainsRead, summary.TrainsCounted));
        Assert.Equal(["IC Auto10037 (SNTFC \"CFR Calatori\" S.A.)"], summary.ReplacementBuses);
        Assert.Equal(["IC 6 (SNTFC \"CFR Calatori\" S.A.)"], summary.WithoutCalendar);
        Assert.Equal(["IC 7 (SNTFC \"CFR Calatori\" S.A.)"], summary.UnknownCalendar);
        Assert.Equal(["IC 5 (SNTFC \"CFR Calatori\" S.A.)"], summary.NoRunningDay);
        var bucharest = stations.Single(s => s.Code == "10017");
        // 1 + 1 + 0 + 65/260 (14 June – 10 September 2027: 13 weeks) = 2.25 → 2.3.
        Assert.Equal((4, 2.3), (bucharest.Trains, bucharest.TrainsPerWeekday));
        Assert.Equal("Bucureşti Nord Gr.A", bucharest.Point!.Name);
        Assert.Equal("Galați", stations.Single(s => s.Code == "71059").Name);
        Assert.Null(stations.Single(s => s.Code == "71059").Point);
    }

    [Fact]
    public void Reads_the_exporters_stops_and_keeps_the_first_of_a_repeated_code()
    {
        var geojson = """
            {"type": "FeatureCollection", "features": [
              {"type": "Feature", "properties": {"station_id": "11059", "name": "Prunişor Hm.", "type": "normal", "platform": "", "metadata": ""},
               "geometry": { "type": "Point", "coordinates": [22.922368, 44.606259] }},
              {"type": "Feature", "properties": {"station_id": "10079", "name": "Bucureşti Basarab h.", "type": "normal", "platform": "", "metadata": ""},
               "geometry": { "type": "Point", "coordinates": [26.055546, 44.45889] }},
              {"type": "Feature", "properties": {"station_id": "10079", "name": "Bucureşti Basarab h.", "type": "normal", "platform": "", "metadata": ""},
               "geometry": { "type": "Point", "coordinates": [26.055381, 44.458753] }}
            ]}
            """;

        var stops = RailStations.ParseStops(Encoding.UTF8.GetBytes(geojson), out var duplicates);

        Assert.Equal(2, stops.Count);
        Assert.Equal(["10079"], duplicates);
        Assert.Equal((26.055546, 44.45889), (stops["10079"].Longitude, stops["10079"].Latitude));
        Assert.Throws<InvalidDataException>(() => RailStations.ParseStops(
            Encoding.UTF8.GetBytes("""{"features": [{"properties": {"name": "x"}, "geometry": {"type": "Point", "coordinates": [1, 2]}}]}"""), out _));
    }

    [Fact]
    public void Flags_stretches_whose_positions_are_further_apart_than_the_railway()
    {
        // Vişeu de Jos – Bocicoel h.: 2.73 km by rail in CFR Călători's R 4112, 8.4 km apart in the exporter's file;
        // Bocicoel h. – Leordina h.: 6.2 km by rail, 5.1 km apart (both stretches as in the 2026-27 timetable).
        var trains = Parse("""
                <Tren CategorieTren="R" Numar="4112" Operator="6100826">
                    <Trase><Trasa Id="1" Tip="Implicita">
                            <ElementTrasa Ajustari="0" CodStaDest="43624" CodStaOrigine="43612" DenStaDestinatie="Bocicoel h."
                                DenStaOrigine="Vişeu de Jos" Km="2732" Lungime="250" OraP="29880" OraS="30090" Rci="R" Rco="R" Restrictie="0"
                                Secventa="15" StationareSecunde="60" TipOprire="C" Tonaj="500" VitezaLivret="60"/>
                            <ElementTrasa Ajustari="0" CodStaDest="43636" CodStaOrigine="43624" DenStaDestinatie="Leordina h."
                                DenStaOrigine="Bocicoel h." Km="6195" Lungime="250" OraP="71040" OraS="71490" Rci="R" Rco="R" Restrictie="0"
                                Secventa="2" StationareSecunde="30" TipOprire="C" Tonaj="500" VitezaLivret="60"/>
                    </Trasa></Trase>
                    <RestrictiiTren><CalendarTren DeLa="20261213" Id="1" PinaLa="20271211" Tip="Da" Zile="383"/></RestrictiiTren>
                </Tren>
            """).Trains;
        var stops = new Dictionary<string, RailStopPoint>
        {
            ["43612"] = new("43612", "Vişeu de Jos", "normal", 24.374476, 47.661581),
            ["43624"] = new("43624", "Bocicoel h.", "normal", 24.334837, 47.731869),
            ["43636"] = new("43636", "Leordina h.", "normal", 24.28584, 47.765703),
        };

        var suspect = RailStations.SuspectStretches(trains, stops);

        var only = Assert.Single(suspect);
        Assert.Equal(("43612", "43624"), (only.From.Code, only.To.Code));
        Assert.InRange(only.StraightKm, 8.3, 8.4);
    }

    [Theory]
    [InlineData("Mers tren - Softrans 2026-2027", 2026)]
    [InlineData("trenuri_2026-2027_astratranscarpatic.xml", 2026)]
    [InlineData("s.c.-softrans-calatori-s.r.l_16-tr_2025.xml", null)]
    [InlineData("Mers tren - Calea Ferata din Moldova 2024-2025", 2024)]
    [InlineData("2024-2026", null)]
    public void Reads_the_timetable_year_from_a_resource_name(string text, int? year) =>
        Assert.Equal(year, RailStations.TimetableYear(text));

    [Theory]
    [InlineData("Sibiu Triaj Hm.", "Sibiu Triaj")]
    [InlineData("Lalaşinţ P.O.", "Lalaşinţ h.")]
    [InlineData("Pajura PM. (700)", "Pajura Hm. (IIIK)")]
    [InlineData("Mărunţişu P.mac.", "Mărunţişu hcv.")]
    public void Compares_station_names_without_the_words_for_the_kind_of_stop(string timetable, string exporter) =>
        Assert.Equal(RailStations.BaseName(timetable), RailStations.BaseName(exporter));

    [Fact]
    public void Names_operators_and_stations_as_published_with_romanian_letters()
    {
        Assert.Equal("Softrans S.R.L.", RailStations.OperatorName("Mers tren - Softrans S.R.L."));
        Assert.Equal("FEROTRAFIC - TFI S.R.L.", RailStations.OperatorName("Mers tren - FEROTRAFIC - TFI S.R.L."));
        Assert.Equal("Brașov", RailStations.DisplayName("Braşov"));
        Assert.NotEqual(RailStations.BaseName("Clondiru h."), RailStations.BaseName("Pietroasele hc."));
    }

    [Fact]
    public void Gives_every_uat_both_values_with_zero_where_no_station_lies()
    {
        var geography = TestGeography.Create();
        // Fixture values (not the timetable's) to check the sums; codes and names are the timetables'.
        var station = new RailStationService("23038", "Alba Iulia", ["SNTFC"], 120, 61.2, null);
        var halt = new RailStationService("23002", "Bărăbanț Hm.", ["SNTFC"], 30, 14.5, null);

        var observations = RailPerUatBuilder.PerUat([("RO_1017", station), ("RO_1017", halt)], geography, "2026-2027");

        var uats = geography.AtLevel(GeoLevels.Lau).Count();
        Assert.Equal(2 * uats, observations.Count);
        Assert.Equal(2, observations.Single(o => o.GeoId == "RO_1017" && o.IndicatorId == RailPerUatBuilder.Stations.Id).Value);
        Assert.Equal(75.7, observations.Single(o => o.GeoId == "RO_1017" && o.IndicatorId == RailPerUatBuilder.CallsPerWeekday.Id).Value);
        Assert.Equal(0, observations.Single(o => o.GeoId == "RO_1213" && o.IndicatorId == RailPerUatBuilder.Stations.Id).Value);
        Assert.All(observations, o => Assert.Equal("2026-2027", o.Period));
    }

    [Fact]
    public void Lists_the_stations_behind_both_counts_with_weights_that_add_up_to_the_values()
    {
        var geography = TestGeography.Create();
        var station = new RailStationService("23038", "Alba Iulia", ["SNTFC"], 120, 61.2, null);
        var halt = new RailStationService("23002", "Bărăbanț Hm.", ["SNTFC", "Softrans S.R.L."], 30, 14.5, null);
        var weekendOnly = new RailStationService("23099", "Vințu h.", ["SNTFC"], 4, 0, null);
        var placed = new[] { ("RO_1017", station), ("RO_1017", halt), ("RO_1017", weekendOnly) };

        var observations = RailPerUatBuilder.PerUat(placed, geography, "2026-2027");
        var entries = RailPerUatBuilder.Items(placed, "2026-2027");

        var stations = entries.Single(e => e.Indicator == RailPerUatBuilder.Stations.Id);
        var calls = entries.Single(e => e.Indicator == RailPerUatBuilder.CallsPerWeekday.Id);
        Assert.Equal(["23002", "23038", "23099"], stations.Items.Select(i => i.Ref));
        Assert.Equal(["23002", "23038"], calls.Items.Select(i => i.Ref));
        Assert.Equal(observations.Single(o => o.GeoId == "RO_1017" && o.IndicatorId == RailPerUatBuilder.Stations.Id).Value, stations.Items.Sum(i => i.Weight ?? 1));
        Assert.Equal(observations.Single(o => o.GeoId == "RO_1017" && o.IndicatorId == RailPerUatBuilder.CallsPerWeekday.Id).Value, calls.Items.Sum(i => i.Weight ?? 1), 6);
        Assert.Equal("Hm.", stations.Items[0].Fields![ItemFields.Kind]);
        Assert.Equal("SNTFC, Softrans S.R.L.", stations.Items[0].Fields![ItemFields.Operator]);
        Assert.Null(stations.Items[1].Fields!.GetValueOrDefault(ItemFields.Kind));
        Assert.All(entries, e => Assert.Equal("RO_1017", e.Place));
    }

    [Theory]
    [InlineData("Sibiu Triaj Hm.", "Hm.")]
    [InlineData("Brașov h.", "h.")]
    [InlineData("Atelier Zona h. (Tj.)", "h.")]
    [InlineData("Sibiu h.(203)", "h.")]
    [InlineData("Sadu", null)]
    [InlineData("Cisnădie", null)]
    public void Reads_the_kind_mark_a_timetable_name_ends_with(string name, string? expected) =>
        Assert.Equal(expected, RailStations.KindMark(name));
}
