using System.Text;
using Locatrix.BusinessLogic.Core.Text;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mf;

/// <summary>One filer's statement: its CUI, its main activity (CAEN code as written) and its values by <see cref="MfMeasure"/> (0 when empty).</summary>
public sealed record MfStatement(long Cui, string Caen, double[] Values);

/// <summary>A data row the reader could not read, kept for the build report (never published).</summary>
public sealed record MfBadRow(int Line, string Reason);

/// <summary>
/// Streams an MF statements data file (<c>CUI,CAEN,I1,…,In</c>, one filer per line, ASCII digits, an empty cell for a
/// line the filer left blank) through its <see cref="MfStatementLayout"/>. The header must list exactly the
/// specification's columns. Values are lei (whole numbers; negatives where the source has them); the last measure the
/// layout gives is the average number of employees.
/// </summary>
public static class MfStatementReader
{
    private static readonly string[] Key = ["CUI", "CAEN"];

    /// <summary>Reads every row of a file's text lines; bad rows go to <paramref name="bad"/>. Public for tests.</summary>
    public static IEnumerable<MfStatement> Read(IEnumerable<string> lines, MfStatementLayout layout, List<MfBadRow> bad)
    {
        ArgumentNullException.ThrowIfNull(lines);
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(bad);
        var n = 0;
        string[]? header = null;
        foreach (var line in lines)
        {
            n++;
            if (line.Length == 0)
            {
                continue;
            }

            var cells = line.TrimEnd('\r').Split(',');
            if (header is null)
            {
                header = [.. cells.Select(c => c.Trim().TrimStart('﻿').ToUpperInvariant())];
                var expected = Key.Concat(Enumerable.Range(1, layout.Columns.Count).Select(i => $"I{i}"));
                if (!header.SequenceEqual(expected))
                {
                    throw new InvalidDataException(
                        $"MF statements: the header '{string.Join(",", header)}' does not list CUI, CAEN and the {layout.Columns.Count} columns of its specification; the layout changed.");
                }

                continue;
            }

            if (cells.Length != header.Length)
            {
                bad.Add(new MfBadRow(n, $"{cells.Length} cells, the header has {header.Length}"));
                continue;
            }

            if (!long.TryParse(cells[0].Trim(), out var cui) || cui <= 0)
            {
                bad.Add(new MfBadRow(n, "no CUI"));
                continue;
            }

            var values = new double[MfStatementLayout.MeasureCount];
            var ok = true;
            for (var i = 0; i < layout.Columns.Count; i++)
            {
                var text = cells[i + 2].Trim();
                if (text.Length == 0)
                {
                    continue;
                }

                if (!Numbers.TryParseFinite(text, out var value))
                {
                    bad.Add(new MfBadRow(n, $"column I{i + 1} is not a number"));
                    ok = false;
                    break;
                }

                values[(int)layout.Columns[i]] = value;
            }

            if (ok)
            {
                yield return new MfStatement(cui, cells[1].Trim(), values);
            }
        }

        if (header is null)
        {
            throw new InvalidDataException("MF statements: the data file is empty.");
        }
    }

    /// <summary>
    /// Above this many average employees a value is a placeholder or a typo (the files hold 999999999999999,
    /// 666666666666666, 9999999 and values near 900,000; Romania's largest employers have tens of thousands).
    /// </summary>
    public const double MaxEmployees = 100_000;

    /// <summary>A money line at or above this many lei (in absolute value) is not a firm's figure: it is more than half of Romania's GDP.</summary>
    public const double MaxLei = 1e12;

    /// <summary>
    /// Checks a statement against the limits above: a money line of <see cref="MaxLei"/> or more leaves the whole
    /// statement out (returns false); a negative average number of employees or one above <see cref="MaxEmployees"/> is
    /// set to 0 (<paramref name="employeesDropped"/>). Public for tests.
    /// </summary>
    public static bool Plausible(MfStatement statement, out bool employeesDropped)
    {
        ArgumentNullException.ThrowIfNull(statement);
        employeesDropped = false;
        for (var i = 0; i < statement.Values.Length; i++)
        {
            if (i != (int)MfMeasure.Employees && Math.Abs(statement.Values[i]) >= MaxLei)
            {
                return false;
            }
        }

        var employees = statement.Values[(int)MfMeasure.Employees];
        if (employees < 0 || employees > MaxEmployees)
        {
            statement.Values[(int)MfMeasure.Employees] = 0;
            employeesDropped = true;
        }

        return true;
    }

    /// <summary>Throws when a file does not end with a line break: a download cut short (data.gov.ro has cut large files).</summary>
    public static void RequireComplete(string path, string label)
    {
        ArgumentNullException.ThrowIfNull(path);
        using var stream = File.OpenRead(path);
        if (stream.Length == 0)
        {
            throw new InvalidDataException($"{label}: the downloaded file is empty.");
        }

        stream.Seek(-1, SeekOrigin.End);
        if (stream.ReadByte() != '\n')
        {
            throw new InvalidDataException($"{label}: the downloaded file ({stream.Length:N0} bytes) does not end with a line break; it was cut short. Delete it from data/raw and build again.");
        }
    }

    /// <summary>The lines of a data file, streamed (ASCII; read as Latin-1 so a stray byte never fails the read).</summary>
    public static IEnumerable<string> Lines(string path)
    {
        using var reader = new StreamReader(path, Encoding.Latin1);
        while (reader.ReadLine() is { } line)
        {
            yield return line;
        }
    }
}
