using System.Text.Json;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>What an observations file says besides its values: a manifest's yearly files and coverage.</summary>
/// <param name="Parts">The yearly files a manifest lists; null when the file holds the values itself.</param>
/// <param name="Coverage">(indicator, level) → the periods with a value there; empty when the file is no manifest.</param>
public sealed record ObservationFile(
    IReadOnlyList<(string Year, string Path)>? Parts, IReadOnlyDictionary<(string Indicator, string Level), IReadOnlyList<string>> Coverage);

/// <summary>
/// Some values of one indicator and period, as <see cref="ObservationDecoder.Read"/> hands them over. The object is used
/// again for the next ones: take what is needed, do not keep it.
/// </summary>
public sealed class ObservationBlock
{
    internal int[] PlaceAt { get; set; } = [];

    internal double[] ValueAt { get; set; } = [];

    /// <summary>Index into <see cref="FlagCodes"/> per value; -1 for none.</summary>
    internal int[] FlagAt { get; set; } = [];

    internal IReadOnlyList<string> PlaceIds { get; set; } = [];

    internal IReadOnlyList<string> FlagCodes { get; set; } = [];

    public string Indicator { get; internal set; } = "";

    public string Period { get; internal set; } = "";

    /// <summary>Number of values.</summary>
    public int Count { get; internal set; }

    /// <summary>The place id of a value.</summary>
    public string Place(int i) => PlaceIds[PlaceAt[i]];

    public double Value(int i) => ValueAt[i];

    /// <summary>The source's status code of a value, or null.</summary>
    public string? Flag(int i) => FlagAt[i] is >= 0 and var f ? FlagCodes[f] : null;
}

/// <summary>
/// The one decoder of published observations (ADR-0009, 2026-12-21 amendment), for a whole dataset's file, a yearly file
/// or a manifest. It streams: one series is held at a time. Files of the contract before (<c>columns</c> and <c>rows</c>) are
/// read for one release (ADR-0063), one row at a time. Whatever does not fit the layout throws: an index outside its
/// list, lists of different lengths, a series twice, ids out of order.
/// </summary>
public static class ObservationDecoder
{
    private const int IndicatorCell = 0;
    private const int PlaceCell = 1;
    private const int PeriodCell = 2;
    private const int ValueCell = 3;
    private const int FlagCell = 4;

    /// <param name="file">The file's path, for the errors.</param>
    /// <param name="wanted">Which indicators and periods to hand over; the others are skipped unread. Null for all.</param>
    /// <param name="each">Gets each series with a value (or, of the contract before, each row).</param>
    /// <exception cref="InvalidDataException">Another contract version, or a file that breaks the layout.</exception>
    /// <exception cref="JsonException">Not JSON, or cut short.</exception>
    public static ObservationFile Read(byte[] bytes, string file, Func<string, string, bool>? wanted, Action<ObservationBlock> each)
    {
        ArgumentNullException.ThrowIfNull(bytes);
        ArgumentNullException.ThrowIfNull(each);
        List<(string Year, string Path)>? parts = null;
        var coverage = new Dictionary<(string, string), IReadOnlyList<string>>();
        List<string>? columns = null, indicators = null, places = null, periods = null, flags = null;
        var (versioned, hasValues) = (false, false);
        var reader = new Utf8JsonReader(bytes, new JsonReaderOptions { MaxDepth = 16 });
        Expect(reader.Read() && reader.TokenType == JsonTokenType.StartObject, file, "not a JSON object");
        while (reader.Read() && reader.TokenType == JsonTokenType.PropertyName)
        {
            var name = reader.GetString();
            reader.Read();
            switch (name)
            {
                case PublishedFileVersion.Member:
                    PublishedFileVersion.Check(ref reader, file);
                    versioned = true;
                    break;
                case "parts":
                    parts = ReadParts(ref reader);
                    break;
                case "coverage":
                    ReadCoverage(ref reader, coverage);
                    break;
                case "columns":
                    columns = ReadStrings(ref reader, file, name);
                    break;
                case "rows":
                    Expect(!hasValues && columns is not null, file, "rows without columns, or beside series");
                    hasValues = true;
                    ReadRows(ref reader, file, columns!, wanted, each);
                    break;
                case ObservationLayout.Indicators:
                    indicators = ReadIds(ref reader, file, name);
                    break;
                case ObservationLayout.Places:
                    places = ReadIds(ref reader, file, name);
                    break;
                case ObservationLayout.Periods:
                    periods = ReadIds(ref reader, file, name);
                    break;
                case ObservationLayout.Flags:
                    flags = ReadIds(ref reader, file, name);
                    break;
                case ObservationLayout.Series:
                    Expect(!hasValues && indicators is not null && places is not null && periods is not null, file,
                        "series before the indicators, places and periods they point to, or beside rows");
                    hasValues = true;
                    new SeriesReader(file, indicators!, places!, periods!, flags ?? [], wanted, each).ReadAll(ref reader);
                    break;
                default:
                    reader.Skip();
                    break;
            }
        }

        Expect(reader.TokenType == JsonTokenType.EndObject && !reader.Read(), file, "not one whole JSON object");
        if (!versioned)
        {
            ContractVersion.Check(null, file);
        }

        Expect(hasValues != (parts is not null), file, "neither values nor yearly files, or both");
        return new ObservationFile(parts, coverage);
    }

    /// <summary>
    /// Adds a file's observations to <paramref name="into"/>, sorted by indicator, place and period (a file of the contract
    /// before: in its own order, which is the same), and returns what the file says besides them.
    /// </summary>
    public static ObservationFile ReadObservations(byte[] bytes, string file, List<Observation> into)
    {
        ArgumentNullException.ThrowIfNull(into);
        // Series come by indicator, then period: one indicator's values are put back in place order at a time.
        var indicator = new List<(string Place, string Period, double Value, string? Flag)>();
        string? current = null;
        void Flush()
        {
            // Both orders of a file are ordinal, and a place has one value a period: the sort has no ties.
            indicator.Sort((a, b) => string.CompareOrdinal(a.Place, b.Place) is not 0 and var c ? c : string.CompareOrdinal(a.Period, b.Period));
            into.AddRange(indicator.Select(v => new Observation(current!, v.Place, v.Period, v.Value, v.Flag)));
            indicator.Clear();
        }

        var read = Read(bytes, file, null, block =>
        {
            if (current != block.Indicator)
            {
                Flush();
                current = block.Indicator;
            }

            for (var i = 0; i < block.Count; i++)
            {
                indicator.Add((block.Place(i), block.Period, block.Value(i), block.Flag(i)));
            }
        });
        Flush();
        return read;
    }

    private static List<(string, string)> ReadParts(ref Utf8JsonReader reader)
    {
        using var doc = JsonDocument.ParseValue(ref reader);
        return [.. doc.RootElement.EnumerateArray().Select(p => (p.GetProperty("year").GetString()!, p.GetProperty("path").GetString()!))];
    }

    private static void ReadCoverage(ref Utf8JsonReader reader, Dictionary<(string, string), IReadOnlyList<string>> coverage)
    {
        using var doc = JsonDocument.ParseValue(ref reader);
        foreach (var indicator in doc.RootElement.EnumerateObject())
        {
            foreach (var level in indicator.Value.EnumerateObject())
            {
                coverage[(indicator.Name, level.Name)] = [.. level.Value.EnumerateArray().Select(p => p.GetString()!)];
            }
        }
    }

    private static List<string> ReadStrings(ref Utf8JsonReader reader, string file, string name)
    {
        var list = new List<string>();
        Expect(reader.TokenType == JsonTokenType.StartArray, file, $"{name} is not a list");
        while (reader.Read() && reader.TokenType == JsonTokenType.String)
        {
            list.Add(reader.GetString()!);
        }

        Expect(reader.TokenType == JsonTokenType.EndArray, file, $"{name} holds something else than texts");
        return list;
    }

    /// <summary>A list the series point into: ascending (ordinal), so no id is there twice.</summary>
    private static List<string> ReadIds(ref Utf8JsonReader reader, string file, string name)
    {
        var ids = ReadStrings(ref reader, file, name);
        for (var i = 1; i < ids.Count; i++)
        {
            if (string.CompareOrdinal(ids[i - 1], ids[i]) >= 0)
            {
                throw Unreadable(file, $"{name} out of order or repeated at '{ids[i]}'");
            }
        }

        return ids;
    }

    private static void ReadRows(
        ref Utf8JsonReader reader, string file, List<string> columns, Func<string, string, bool>? wanted, Action<ObservationBlock> each)
    {
        Expect(columns.SequenceEqual(ObservationRows.Columns) || columns.SequenceEqual(ObservationRows.FlaggedColumns), file,
            $"unexpected observation columns {string.Join(", ", columns)}");
        Expect(reader.TokenType == JsonTokenType.StartArray, file, "rows is not a list");
        // A cell mostly repeats the row before (indicator, place, flag): its string is used again, not made anew.
        var cells = new string?[columns.Count];
        var place = new string[1];
        var flag = new string[1];
        var block = new ObservationBlock { Count = 1, PlaceAt = [0], ValueAt = [0], FlagAt = [-1], PlaceIds = place, FlagCodes = flag };
        while (reader.Read() && reader.TokenType == JsonTokenType.StartArray)
        {
            var column = 0;
            var flagged = false;
            while (reader.Read() && reader.TokenType != JsonTokenType.EndArray)
            {
                Expect(column < cells.Length, file, "a row longer than the columns");
                if (column == ValueCell)
                {
                    Expect(reader.TokenType == JsonTokenType.Number, file, "a row without a number as its value");
                    block.ValueAt[0] = reader.GetDouble();
                }
                else if (column != FlagCell || reader.TokenType != JsonTokenType.Null)
                {
                    Expect(reader.TokenType == JsonTokenType.String, file, "a row without a text as its indicator, place, period or flag");
                    if (cells[column] is not { } same || !reader.ValueTextEquals(same))
                    {
                        cells[column] = reader.GetString();
                    }

                    flagged |= column == FlagCell;
                }

                column++;
            }

            Expect(column > ValueCell, file, "a row shorter than the columns");
            if (wanted?.Invoke(cells[IndicatorCell]!, cells[PeriodCell]!) == false)
            {
                continue;
            }

            (block.Indicator, block.Period, place[0]) = (cells[IndicatorCell]!, cells[PeriodCell]!, cells[PlaceCell]!);
            flag[0] = flagged ? cells[FlagCell]! : "";
            block.FlagAt[0] = flagged ? 0 : -1;
            each(block);
        }

        Expect(reader.TokenType == JsonTokenType.EndArray, file, "rows holds something else than rows");
    }

    private static void Expect(bool condition, string file, string what)
    {
        if (!condition)
        {
            throw Unreadable(file, what);
        }
    }

    // Thrown directly where the words are put together per value: Expect would build them for every good one too.
    private static InvalidDataException Unreadable(string file, string what) => new($"{file}: published observations unreadable: {what}.");

    /// <summary>Reads the <c>series</c> list, one series at a time into the same arrays.</summary>
    private sealed class SeriesReader(
        string file, List<string> indicators, List<string> places, List<string> periods, List<string> flags,
        Func<string, string, bool>? wanted, Action<ObservationBlock> each)
    {
        private readonly HashSet<(int, int)> _seen = [];
        private readonly double[] _values = new double[places.Count];
        private readonly int[] _gaps = new int[places.Count];
        private readonly int[] _flags = new int[places.Count];
        private readonly ObservationBlock _block = new()
        {
            PlaceIds = places,
            FlagCodes = flags,
            PlaceAt = new int[places.Count],
            ValueAt = new double[places.Count],
            FlagAt = new int[places.Count],
        };

        public void ReadAll(ref Utf8JsonReader reader)
        {
            Expect(reader.TokenType == JsonTokenType.StartArray, file, "series is not a list");
            while (reader.Read() && reader.TokenType == JsonTokenType.StartObject)
            {
                ReadOne(ref reader);
            }

            Expect(reader.TokenType == JsonTokenType.EndArray, file, "series holds something else than series");
        }

        private void ReadOne(ref Utf8JsonReader reader)
        {
            int indicator = -1, period = -1, valueCount = -1, gapCount = -1, flagCount = -1, sharedFlag = -1;
            var skip = false;
            while (reader.Read() && reader.TokenType == JsonTokenType.PropertyName)
            {
                var name = reader.GetString();
                reader.Read();
                if (name is "indicator" or "period")
                {
                    if (name == "indicator")
                    {
                        indicator = Index(ref reader, indicators.Count, name);
                    }
                    else
                    {
                        period = Index(ref reader, periods.Count, name);
                    }

                    skip = wanted is not null && indicator >= 0 && period >= 0 && !wanted(indicators[indicator], periods[period]);
                }
                else if (skip)
                {
                    reader.Skip();
                }
                else if (name == ObservationLayout.Places)
                {
                    gapCount = Fill(ref reader, _gaps, places.Count + 1, name, allowNull: false);
                }
                else if (name == "values")
                {
                    valueCount = Values(ref reader);
                }
                else if (name == ObservationLayout.Flags && reader.TokenType == JsonTokenType.Number)
                {
                    sharedFlag = Index(ref reader, flags.Count, "flag");
                }
                else if (name == ObservationLayout.Flags)
                {
                    flagCount = Fill(ref reader, _flags, flags.Count, name, allowNull: true);
                }
                else
                {
                    throw Unreadable(file, $"a series with an unknown member '{name}'");
                }
            }

            Expect(indicator >= 0 && period >= 0, file, "a series without its indicator or period");
            InvalidDataException Bad(string what) => Unreadable(file, $"{indicators[indicator]}, {periods[period]}: {what}");
            if (!_seen.Add((indicator, period)))
            {
                throw Bad("two series");
            }

            if (skip)
            {
                return;
            }

            if (valueCount != (gapCount >= 0 ? gapCount : places.Count))
            {
                throw Bad("not as many values as places");
            }

            if (flagCount >= 0 && flagCount != valueCount)
            {
                throw Bad("not as many flags as values");
            }

            var (count, place) = (0, 0);
            for (var i = 0; i < valueCount; i++)
            {
                if (gapCount >= 0)
                {
                    if (i > 0 && _gaps[i] == 0)
                    {
                        throw Bad("a place twice");
                    }

                    place += _gaps[i];
                    if (place >= places.Count)
                    {
                        throw Bad("a place outside the list");
                    }
                }
                else
                {
                    place = i;
                }

                var flag = flagCount >= 0 ? _flags[i] : -1;
                if (double.IsNaN(_values[i]))
                {
                    if (gapCount >= 0 || flag >= 0)
                    {
                        throw Bad("a place or flag without a value");
                    }

                    continue;
                }

                _block.PlaceAt[count] = place;
                _block.ValueAt[count] = _values[i];
                _block.FlagAt[count++] = flagCount >= 0 ? flag : sharedFlag;
            }

            (_block.Indicator, _block.Period, _block.Count) = (indicators[indicator], periods[period], count);
            if (count > 0)
            {
                each(_block);
            }
        }

        private int Index(ref Utf8JsonReader reader, int count, string what)
        {
            if (reader.TokenType == JsonTokenType.Number && reader.TryGetInt32(out var index) && index >= 0 && index < count)
            {
                return index;
            }

            throw Unreadable(file, $"a series' {what} outside its list");
        }

        /// <summary>Reads a list of whole numbers from 0 up to <paramref name="limit"/>; null as -1. Returns its length.</summary>
        private int Fill(ref Utf8JsonReader reader, int[] into, int limit, string name, bool allowNull)
        {
            Expect(reader.TokenType == JsonTokenType.StartArray, file, $"a series' {name} is not a list");
            var count = 0;
            while (reader.Read() && reader.TokenType != JsonTokenType.EndArray)
            {
                if (count == into.Length)
                {
                    throw Unreadable(file, $"a series with more {name} than places");
                }

                into[count++] = allowNull && reader.TokenType == JsonTokenType.Null ? -1 : Index(ref reader, limit, name);
            }

            return count;
        }

        /// <summary>Reads the values; null as NaN. Returns how many there are.</summary>
        private int Values(ref Utf8JsonReader reader)
        {
            Expect(reader.TokenType == JsonTokenType.StartArray, file, "a series' values are not a list");
            var count = 0;
            while (reader.Read() && reader.TokenType != JsonTokenType.EndArray)
            {
                Expect(count < _values.Length, file, "a series with more values than places");
                Expect(reader.TokenType is JsonTokenType.Number or JsonTokenType.Null, file, "a value that is not a number");
                var value = reader.TokenType == JsonTokenType.Null ? double.NaN : reader.GetDouble();
                Expect(!double.IsInfinity(value), file, "a value that is not a finite number");
                _values[count++] = value;
            }

            return count;
        }
    }
}
