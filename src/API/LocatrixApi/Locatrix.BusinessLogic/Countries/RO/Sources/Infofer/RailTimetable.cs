using System.Globalization;
using System.Xml;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;

/// <summary>One calendar entry of a train (<c>CalendarTren</c>): the dates it covers and the weekdays bitmask.</summary>
/// <param name="Runs">True for <c>Tip="Da"</c> (the train runs on these days), the only type the timetables use.</param>
/// <param name="Days">
/// The <c>Zile</c> value. Bits 0–6 are Monday to Sunday (read from the timetables themselves: entries of one day each
/// fall on Sundays for bit 6 and on Fridays for bit 4); the higher bits are not documented and are not read.
/// </param>
public sealed record RailCalendar(DateOnly From, DateOnly To, bool Runs, int Days)
{
    /// <summary>Bit 7 of <see cref="Days"/>: undocumented, on trains that seem to run on public holidays too; not read.</summary>
    public const int HolidayBit = 1 << 7;

    /// <summary>
    /// The entry carries <see cref="HolidayBit"/> but not every weekday, so reading the bit would change its days
    /// (reported by the timetable step, not applied).
    /// </summary>
    public bool HolidayBitMatters => (Days & HolidayBit) != 0 && (Days & 0x7F) != 0x7F;

    /// <summary>Whether the entry says the train runs on <paramref name="date"/>.</summary>
    public bool Covers(DateOnly date) =>
        Runs && date >= From && date <= To && (Days & (1 << RailTimetable.WeekdayIndex(date))) != 0;
}

/// <summary>A station a train calls at, by the timetable's code and name, with its scheduled times.</summary>
/// <param name="Arrival">
/// Seconds after midnight of the train's first departure day when it arrives (the previous stretch's <c>OraS</c>); null
/// at the first call and where the file gives no time. A train running past midnight keeps counting: 01:00 the next
/// day is 90,000 (<see cref="RailTimetable.Unwrap"/>).
/// </param>
/// <param name="Departure">The same for its departure (the stretch's <c>OraP</c>); null at the last call.</param>
public sealed record RailCall(string Code, string Name, int? Arrival = null, int? Departure = null);

/// <summary>A stretch between two consecutive timing points of a train, with its length in metres (<c>Km</c>).</summary>
public sealed record RailSegment(string From, string To, int Metres);

/// <summary>
/// A timing point a train goes through, in running order: every end of its stretches, whether passengers can board there
/// or not, with its times as a <see cref="RailCall"/> has them.
/// </summary>
/// <param name="Stops">Whether it is one of the train's <see cref="RailTrain.Stops"/>.</param>
/// <param name="Metres">The metres of railway from the point before it (<c>Km</c>); 0 at the first.</param>
public sealed record RailPoint(string Code, string Name, int? Arrival, int? Departure, bool Stops, int Metres);

/// <summary>
/// One train (<c>Tren</c>) of a timetable: its number, category, the stations where passengers can board or alight
/// (<see cref="Calls"/>, each once), every stretch it runs and its calendar.
/// </summary>
/// <param name="Routes">How many <c>Trasa</c> elements the train has (all trains of 2026-27 have one).</param>
/// <param name="Stops">
/// Every passenger call in order, a station the train calls at twice (6 trains of 2026-27 turn back through one) each
/// time; <see cref="Calls"/> keeps each station once, at its first call. Null when not read.
/// </param>
/// <param name="Points">
/// Every timing point in order, the stops and those it passes; null when a stretch does not start where the one before
/// ended (none in 2026-27), as then its way is not known.
/// </param>
public sealed record RailTrain(
    string Number, string Category, IReadOnlyList<RailCall> Calls, IReadOnlyList<RailSegment> Segments,
    IReadOnlyList<RailCalendar> Calendars, int Routes, IReadOnlyList<RailCall>? Stops = null,
    IReadOnlyList<RailPoint>? Points = null)
{
    /// <summary>Whether a station appears more than once in <see cref="Stops"/>.</summary>
    public bool CallsTwiceAtAStation => Stops is { } stops && stops.Count > Calls.Count;

    /// <summary>A road vehicle replacing a train (number "Auto…"), not a train.</summary>
    public bool IsReplacementBus => Number.StartsWith("Auto", StringComparison.OrdinalIgnoreCase);

    public bool RunsOn(DateOnly date)
    {
        foreach (var calendar in Calendars)
        {
            if (calendar.Covers(date))
            {
                return true;
            }
        }

        return false;
    }
}

/// <summary>A timetable file (<c>Mt</c>): its validity and trains.</summary>
public sealed record RailTimetableFile(DateOnly ValidFrom, DateOnly ValidTo, IReadOnlyList<RailTrain> Trains)
{
    /// <summary>Monday to Friday dates of the validity period.</summary>
    public IEnumerable<DateOnly> Weekdays()
    {
        for (var d = ValidFrom; d <= ValidTo; d = d.AddDays(1))
        {
            if (RailTimetable.WeekdayIndex(d) < 5)
            {
                yield return d;
            }
        }
    }
}

/// <summary>
/// Reads the yearly passenger timetables S.C. Informatică Feroviară S.A. publishes on data.gov.ro for each railway
/// operator (XML, schema <c>trnIfSchema_v4.xsd</c>: <c>XmlIf/XmlMts/Mt/Trenuri/Tren</c>). Every <c>ElementTrasa</c> is a
/// stretch from <c>CodStaOrigine</c> to <c>CodStaDest</c>; its <c>TipOprire</c> and <c>StationareSecunde</c> describe the
/// stop at the origin (checked against the times: the dwell equals the departure (<c>OraP</c>) minus the previous
/// stretch's arrival (<c>OraS</c>)). <c>TipOprire</c> "C" is a commercial (passenger) stop, "N" no stop, "T" a technical
/// stop; "A" is not documented and occurs only at large passenger stations with long dwells, so it is read as a passenger
/// stop. A train calls at its first origin, at every intermediate origin with a passenger stop and at its last destination.
/// <c>OraP</c> is the departure from the stretch's origin and <c>OraS</c> the arrival at its destination, in seconds after
/// midnight. A stretch that crosses midnight keeps counting in its <c>OraS</c> (87,000), but the next stretch's
/// <c>OraP</c> starts again from 0 (600): 84 such wraps in the 2026-27 files, and no time ever goes back by less than
/// half a day, so a time more than 12 hours before the previous one is read as the next day (<see cref="Unwrap"/>).
/// </summary>
public static class RailTimetable
{
    /// <summary>Stop types read as passenger stops.</summary>
    public static readonly IReadOnlySet<string> PassengerStops = new HashSet<string>(StringComparer.Ordinal) { "C", "A" };

    /// <summary>Seconds in a day.</summary>
    public const int Day = 86_400;

    /// <summary>
    /// A time of the file in a train's running order, after <paramref name="previous"/> (null for the train's first):
    /// a time more than half a day before the previous one is the next day's, so a day is added until it is not.
    /// </summary>
    public static int Unwrap(int time, int? previous)
    {
        if (previous is not { } before)
        {
            return time;
        }

        while (time < before - (Day / 2))
        {
            time += Day;
        }

        return time;
    }

    /// <summary>Monday 0 … Sunday 6.</summary>
    public static int WeekdayIndex(DateOnly date) => ((int)date.DayOfWeek + 6) % 7;

    public static RailTimetableFile Parse(Stream xml)
    {
        ArgumentNullException.ThrowIfNull(xml);
        var settings = new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, IgnoreWhitespace = true, IgnoreComments = true };
        using var reader = XmlReader.Create(xml, settings);
        DateOnly? from = null, to = null;
        var trains = new List<RailTrain>();
        TrainBuilder? current = null;
        while (reader.Read())
        {
            if (reader.NodeType == XmlNodeType.EndElement && reader.LocalName == "Tren" && current is not null)
            {
                trains.Add(current.Build());
                current = null;
                continue;
            }

            if (reader.NodeType != XmlNodeType.Element)
            {
                continue;
            }

            switch (reader.LocalName)
            {
                case "Mt":
                    if (from is not null)
                    {
                        throw new InvalidDataException("The timetable file holds more than one timetable (Mt).");
                    }

                    from = Date(reader, "MtValabilDeLa");
                    to = Date(reader, "MtValabilPinaLa");
                    break;
                case "Tren":
                    current = new TrainBuilder(Required(reader, "Numar"), reader.GetAttribute("CategorieTren") ?? "");
                    if (reader.IsEmptyElement)
                    {
                        trains.Add(current.Build());
                        current = null;
                    }

                    break;
                case "Trasa" when current is not null:
                    current.Routes++;
                    break;
                case "ElementTrasa" when current is not null:
                    current.Add(
                        Required(reader, "CodStaOrigine"), reader.GetAttribute("DenStaOrigine") ?? "",
                        Required(reader, "CodStaDest"), reader.GetAttribute("DenStaDestinatie") ?? "",
                        reader.GetAttribute("TipOprire") ?? "", Int(reader, "Km"),
                        OptionalInt(reader, "OraP"), OptionalInt(reader, "OraS"));
                    break;
                case "CalendarTren" when current is not null:
                    current.Calendars.Add(new RailCalendar(
                        Date(reader, "DeLa"), Date(reader, "PinaLa"),
                        string.Equals(reader.GetAttribute("Tip"), "Da", StringComparison.Ordinal), Int(reader, "Zile")));
                    break;
                default:
                    break;
            }
        }

        if (from is null || to is null)
        {
            throw new InvalidDataException("No timetable (Mt with MtValabilDeLa and MtValabilPinaLa) in the file.");
        }

        return new RailTimetableFile(from.Value, to.Value, trains);
    }

    private static string Required(XmlReader reader, string name) =>
        reader.GetAttribute(name) is { Length: > 0 } value
            ? value.Trim()
            : throw new InvalidDataException($"{reader.LocalName} without {name}.");

    private static int Int(XmlReader reader, string name) =>
        int.TryParse(reader.GetAttribute(name), NumberStyles.Integer, CultureInfo.InvariantCulture, out var value)
            ? value
            : throw new InvalidDataException($"{reader.LocalName}: {name} '{reader.GetAttribute(name)}' is not a whole number.");

    private static int? OptionalInt(XmlReader reader, string name) =>
        reader.GetAttribute(name) is not { Length: > 0 } text ? null
        : int.TryParse(text, NumberStyles.Integer, CultureInfo.InvariantCulture, out var value) ? value
        : throw new InvalidDataException($"{reader.LocalName}: {name} '{text}' is not a whole number.");

    private static DateOnly Date(XmlReader reader, string name) =>
        DateOnly.TryParseExact(reader.GetAttribute(name), "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
            ? date
            : throw new InvalidDataException($"{reader.LocalName}: {name} '{reader.GetAttribute(name)}' is not a date (yyyyMMdd).");

    private sealed class TrainBuilder(string number, string category)
    {
        private readonly List<RailCall> _calls = [];
        private readonly List<RailCall> _stops = [];
        private readonly HashSet<string> _called = new(StringComparer.Ordinal);
        private readonly List<RailSegment> _segments = [];
        private readonly List<RailPoint> _points = [];
        private bool _broken;
        private (string Code, string Name)? _last;
        private int? _arrival;
        private int? _latest;

        public List<RailCalendar> Calendars { get; } = [];

        public int Routes { get; set; }

        public void Add(
            string origin, string originName, string destination, string destinationName, string stopType, int metres,
            int? departure, int? arrival)
        {
            var departs = Time(departure);
            var stops = _segments.Count == 0 || PassengerStops.Contains(stopType);
            if (stops)
            {
                Call(origin, originName, _segments.Count == 0 ? null : _arrival, departs);
            }

            _broken |= _last is { } last && last.Code != origin;
            _points.Add(new RailPoint(origin, originName.Trim(), _arrival, departs, stops, _segments.Count == 0 ? 0 : _segments[^1].Metres));
            _segments.Add(new RailSegment(origin, destination, metres));
            _last = (destination, destinationName);
            _arrival = Time(arrival);
        }

        public RailTrain Build()
        {
            if (_last is { } last)
            {
                Call(last.Code, last.Name, _arrival, null);
                _points.Add(new RailPoint(last.Code, last.Name.Trim(), _arrival, null, true, _segments[^1].Metres));
            }

            return new RailTrain(number, category, _calls, _segments, Calendars, Routes, _stops, _broken ? null : _points);
        }

        /// <summary>A time in running order (<see cref="Unwrap"/>); null when the file gives none.</summary>
        private int? Time(int? raw)
        {
            if (raw is not { } time)
            {
                return null;
            }

            _latest = Unwrap(time, _latest);
            return _latest;
        }

        private void Call(string code, string name, int? arrival, int? departure)
        {
            var call = new RailCall(code, name.Trim(), arrival, departure);
            _stops.Add(call);
            if (_called.Add(code))
            {
                _calls.Add(call);
            }
        }
    }
}
