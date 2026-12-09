using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Text;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mf;

/// <summary>
/// One column of the MF statements (the 21 lines the column specifications name, 2008–2025), in the order Locatrix
/// keeps them. Not every year and filer type has every line: <see cref="StatePatrimony"/> and <see cref="PublicPatrimony"/>
/// are in some layouts only.
/// </summary>
public enum MfMeasure
{
    FixedAssets,
    CurrentAssets,
    Stocks,
    Receivables,
    Cash,
    PrepaidExpenses,
    Debts,
    DeferredIncome,
    Provisions,
    Equity,
    SubscribedCapital,
    StatePatrimony,
    PublicPatrimony,
    NetTurnover,
    TotalRevenue,
    TotalExpenses,
    GrossProfit,
    GrossLoss,
    NetProfit,
    NetLoss,
    Employees,
}

/// <summary>
/// A statement file's columns: the measure of each <c>I&lt;n&gt;</c> column, read from the column specification (the
/// <c>.csv</c> MF publishes next to every data file, "label;iN"), never guessed from a position.
/// </summary>
/// <param name="Columns">Index n-1 → the measure of column In.</param>
/// <param name="Notes">What the reader corrected in the specification (reported).</param>
public sealed partial record MfStatementLayout(IReadOnlyList<MfMeasure> Columns, IReadOnlyList<string> Notes)
{
    /// <summary>The number of measures (array length of a statement's values).</summary>
    public static readonly int MeasureCount = Enum.GetValues<MfMeasure>().Length;

    private static readonly (string Label, MfMeasure Measure)[] Labels =
    [
        ("ACTIVE IMOBILIZATE TOTAL", MfMeasure.FixedAssets),
        ("ACTIVE CIRCULANTE TOTAL", MfMeasure.CurrentAssets),
        ("STOCURI", MfMeasure.Stocks),
        ("STOCURI TOTAL", MfMeasure.Stocks),
        ("CREANTE", MfMeasure.Receivables),
        ("CASA SI CONTURI LA BANCI", MfMeasure.Cash),
        ("CHELTUIELI IN AVANS", MfMeasure.PrepaidExpenses),
        ("DATORII", MfMeasure.Debts),
        ("VENITURI IN AVANS", MfMeasure.DeferredIncome),
        ("PROVIZIOANE", MfMeasure.Provisions),
        ("CAPITALURI TOTAL", MfMeasure.Equity),
        ("CAPITAL SUBSCRIS VARSAT", MfMeasure.SubscribedCapital),
        ("CAPITAL", MfMeasure.SubscribedCapital),
        ("PATRIMONIUL REGIEI", MfMeasure.StatePatrimony),
        ("PATRIMONIUL PUBLIC", MfMeasure.PublicPatrimony),
        ("CIFRA DE AFACERI NETA", MfMeasure.NetTurnover),
        ("VENITURI TOTALE", MfMeasure.TotalRevenue),
        ("CHELTUIELI TOTALE", MfMeasure.TotalExpenses),
        ("PROFIT BRUT", MfMeasure.GrossProfit),
        ("PROFITUL BRUT", MfMeasure.GrossProfit),
        ("PIERDERE BRUTA", MfMeasure.GrossLoss),
        ("PROFIT NET", MfMeasure.NetProfit),
        ("PROFITUL NET", MfMeasure.NetProfit),
        ("PIERDERE NETA", MfMeasure.NetLoss),
        ("NUMAR MEDIU DE SALARIATI", MfMeasure.Employees),
    ];

    /// <summary>
    /// Reads a column specification ("label;i1;" per line; cp1250; the CUI and CAEN lines first). Every label must be
    /// known; a line whose code lost its "i" ("Patrimoniul regiei;12", IR 2018) is read by its number. The UU 2014
    /// specification names i16 "Pierdere neta" right after "Profit brut" and again i18: the first is the gross loss
    /// (corrected, noted). Public for tests.
    /// </summary>
    public static MfStatementLayout Parse(string text)
    {
        ArgumentNullException.ThrowIfNull(text);
        var byIndex = new SortedDictionary<int, MfMeasure>();
        var notes = new List<string>();
        foreach (var raw in text.Split('\n'))
        {
            var cells = raw.Trim().TrimEnd(';').Split(';');
            if (cells.Length < 2)
            {
                continue;
            }

            var code = cells[1].Trim();
            var number = CodeRegex().Match(code);
            if (!number.Success)
            {
                continue; // "cui;cui", "caen;caen", NGO's "CAENO".
            }

            var index = int.Parse(number.Groups["n"].Value, CultureInfo.InvariantCulture);
            if (!code.StartsWith('i') && !code.StartsWith('I'))
            {
                notes.Add($"the specification writes the code of '{cells[0].Trim()}' as '{code}'; read as i{index}");
            }

            var key = LabelKey(cells[0]);
            var found = Labels.Where(l => l.Label == key).Select(l => (MfMeasure?)l.Measure).FirstOrDefault()
                ?? throw new InvalidDataException($"MF statements: the column specification names an unknown line '{cells[0].Trim()}' ({code}); the layout changed.");
            if (!byIndex.TryAdd(index, found))
            {
                throw new InvalidDataException($"MF statements: the column specification lists i{index} twice.");
            }
        }

        var columns = new List<MfMeasure>();
        for (var i = 1; i <= byIndex.Count; i++)
        {
            if (!byIndex.TryGetValue(i, out var measure))
            {
                throw new InvalidDataException($"MF statements: the column specification has no i{i} (it lists {byIndex.Count} columns).");
            }

            columns.Add(measure);
        }

        // A second "net loss" right after the gross profit is the gross loss the specification mislabelled.
        var losses = columns.Select((m, i) => (m, i)).Where(x => x.m == MfMeasure.NetLoss).Select(x => x.i).ToList();
        if (losses.Count == 2 && losses[0] > 0 && columns[losses[0] - 1] == MfMeasure.GrossProfit && !columns.Contains(MfMeasure.GrossLoss))
        {
            columns[losses[0]] = MfMeasure.GrossLoss;
            notes.Add($"the specification names i{losses[0] + 1} 'Pierdere neta' right after 'Profit brut' and again i{losses[1] + 1}; i{losses[0] + 1} read as the gross loss");
        }

        var repeated = columns.GroupBy(m => m).Where(g => g.Count() > 1).Select(g => g.Key).ToList();
        return repeated.Count > 0
            ? throw new InvalidDataException($"MF statements: the column specification names {string.Join(", ", repeated)} more than once.")
            : new MfStatementLayout(columns, notes);
    }

    /// <summary>Upper case, no diacritics, punctuation and "din care" dropped, spaces collapsed.</summary>
    public static string LabelKey(string label)
    {
        ArgumentNullException.ThrowIfNull(label);
        var key = NameNormalizer.Key(label);
        var sb = new StringBuilder(key.Length);
        foreach (var ch in key)
        {
            sb.Append(char.IsAsciiLetterOrDigit(ch) ? ch : ' ');
        }

        var words = sb.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries).ToList();
        if (words.Count > 2 && words[^2] == "DIN" && words[^1] == "CARE")
        {
            words.RemoveRange(words.Count - 2, 2);
        }

        return string.Join(' ', words);
    }

    [GeneratedRegex(@"^[iI]?(?<n>\d{1,2})$", RegexOptions.CultureInvariant)]
    private static partial Regex CodeRegex();
}
