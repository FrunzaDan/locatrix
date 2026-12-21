using System.Globalization;
using System.Text.Json.Serialization;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

/// <summary>
/// The schools of a Bacalaureat file that names them by the exam application's internal number (SCOALA; session 2 of
/// 2015), linked to SIIIR codes through the candidates who are also in the session 1 file of the same year, which gives
/// the SIIIR code: the pseudonymised candidate codes are the same in both files. The Ministry publishes no list of these
/// numbers, so this is the only public link. It may be used only when it is one-to-one (<see cref="IsOneToOne"/>): every
/// number linked to exactly one SIIIR code that no other number is linked to. Candidate codes stay inside
/// <see cref="Link"/>; only counts per school leave it (ADR-0020).
/// </summary>
/// <param name="Candidates">Internal school number → candidates in the file.</param>
/// <param name="Links">Internal school number → SIIIR code → candidates found with that code in the linked file.</param>
public sealed record ExamSchoolCodeMap(
    IReadOnlyDictionary<string, int> Candidates,
    IReadOnlyDictionary<string, IReadOnlyDictionary<string, int>> Links)
{
    /// <summary>Numbers none of whose candidates is in the linked file.</summary>
    [JsonIgnore]
    public IReadOnlyList<string> Unlinked =>
        [.. Candidates.Keys.Where(k => !Links.ContainsKey(k)).OrderByDescending(k => Candidates[k]).ThenBy(k => k, StringComparer.Ordinal)];

    /// <summary>Numbers whose candidates have more than one SIIIR code in the linked file.</summary>
    [JsonIgnore]
    public IReadOnlyList<string> Ambiguous =>
        [.. Links.Where(l => l.Value.Count > 1).Select(l => l.Key).Order(StringComparer.Ordinal)];

    /// <summary>SIIIR codes reached from more than one number, with those numbers.</summary>
    [JsonIgnore]
    public IReadOnlyDictionary<string, IReadOnlyList<string>> Shared =>
        Links.SelectMany(l => l.Value.Keys.Select(siiir => (Siiir: siiir, Number: l.Key)))
            .GroupBy(p => p.Siiir, StringComparer.Ordinal)
            .Where(g => g.Count() > 1)
            .ToDictionary(g => g.Key, g => (IReadOnlyList<string>)[.. g.Select(p => p.Number).Order(StringComparer.Ordinal)], StringComparer.Ordinal);

    [JsonIgnore]
    public bool IsOneToOne => Candidates.Count > 0 && Unlinked.Count == 0 && Ambiguous.Count == 0 && Shared.Count == 0;

    /// <summary>Internal number → SIIIR code for the numbers that map one-to-one (all of them when <see cref="IsOneToOne"/>).</summary>
    [JsonIgnore]
    public IReadOnlyDictionary<string, string> OneToOne
    {
        get
        {
            var shared = Shared;
            return Links.Where(l => l.Value.Count == 1 && !shared.ContainsKey(l.Value.Keys.Single()))
                .ToDictionary(l => l.Key, l => l.Value.Keys.Single(), StringComparer.Ordinal);
        }
    }

    /// <summary>The outcome with counts and, for the build report, examples (at most <paramref name="examples"/> of each kind; none when 0).</summary>
    public string Describe(int examples = 10)
    {
        var oneToOne = OneToOne;
        var unlinked = Unlinked;
        var ambiguous = Ambiguous;
        var shared = Shared;
        var parts = new List<string>
        {
            string.Create(CultureInfo.InvariantCulture,
                $"{Candidates.Count} school numbers ({Candidates.Values.Sum()} candidates): {oneToOne.Count} map one-to-one ({oneToOne.Keys.Sum(k => Candidates[k])} candidates)"),
        };
        if (unlinked.Count > 0)
        {
            parts.Add(string.Create(CultureInfo.InvariantCulture,
                $"{unlinked.Count} have no candidate in the linked file ({unlinked.Sum(k => Candidates[k])} candidates){Examples("number (candidates)", ", ", unlinked.Select(k => $"{k} ({Candidates[k]})"))}"));
        }

        if (ambiguous.Count > 0)
        {
            parts.Add($"{ambiguous.Count} are linked to more than one SIIIR code{Examples("number → SIIIR code (candidates linked)", "; ", ambiguous.Select(k => $"{k} → {LinksOf(k)}"))}");
        }

        if (shared.Count > 0)
        {
            parts.Add($"{shared.Count} SIIIR codes are linked from more than one number{Examples("SIIIR code ← number (candidates linked)", "; ",
                shared.OrderBy(s => s.Key, StringComparer.Ordinal).Select(s => $"{s.Key} ← {string.Join(", ", s.Value.Select(n => $"{n} ({Links[n][s.Key]})"))}"))}");
        }

        return string.Join("; ", parts);

        string Examples(string heading, string separator, IEnumerable<string> items) =>
            examples > 0 ? $" [{heading}: {string.Join(separator, items.Take(examples))}]" : "";

        string LinksOf(string number) => string.Join(", ",
            Links[number].OrderByDescending(l => l.Value).ThenBy(l => l.Key, StringComparer.Ordinal).Select(l => $"{l.Key} ({l.Value})"));
    }

    /// <summary>
    /// Links the internal school numbers of <paramref name="rows"/> (a table in the
    /// <see cref="ExamFileParser.BaccalaureateInternalSchoolLayout"/>) to SIIIR codes through the first of
    /// <paramref name="linkedTables"/> in one of the <see cref="ExamFileParser.BaccalaureateLayouts"/>. Null when
    /// <paramref name="rows"/> has another layout.
    /// </summary>
    public static ExamSchoolCodeMap? Link(IEnumerable<string[]> rows, IEnumerable<IEnumerable<string[]>> linkedTables)
    {
        var schoolOf = new Dictionary<string, string>(StringComparer.Ordinal);
        var candidates = new Dictionary<string, int>(StringComparer.Ordinal);
        using (var enumerator = rows.GetEnumerator())
        {
            if (ExamFileParser.FindHeader(enumerator, [ExamFileParser.BaccalaureateInternalSchoolLayout]) is not { } header)
            {
                return null;
            }

            while (enumerator.MoveNext())
            {
                var (candidate, school) = (Cell(enumerator.Current, header.Index[0]), Cell(enumerator.Current, header.Index[1]));
                if (candidate.Length == 0 || school.Length == 0 || !schoolOf.TryAdd(candidate, school))
                {
                    continue;
                }

                candidates[school] = candidates.GetValueOrDefault(school) + 1;
            }
        }

        var links = new Dictionary<string, Dictionary<string, int>>(StringComparer.Ordinal);
        foreach (var table in linkedTables)
        {
            using var enumerator = table.GetEnumerator();
            if (ExamFileParser.FindHeader(enumerator, ExamFileParser.BaccalaureateLayouts) is not { } header)
            {
                continue;
            }

            while (enumerator.MoveNext())
            {
                var (candidate, siiir) = (Cell(enumerator.Current, header.Index[0]), ExamFileParser.SchoolCode(Cell(enumerator.Current, header.Index[1])));
                if (siiir.Length == 0 || !schoolOf.TryGetValue(candidate, out var number))
                {
                    continue;
                }

                var counts = links.TryGetValue(number, out var c) ? c : links[number] = new Dictionary<string, int>(StringComparer.Ordinal);
                counts[siiir] = counts.GetValueOrDefault(siiir) + 1;
            }

            break;
        }

        return new ExamSchoolCodeMap(candidates,
            links.ToDictionary(l => l.Key, l => (IReadOnlyDictionary<string, int>)l.Value, StringComparer.Ordinal));
    }

    private static string Cell(string[] row, int index) => index < row.Length ? row[index].Trim() : "";
}
