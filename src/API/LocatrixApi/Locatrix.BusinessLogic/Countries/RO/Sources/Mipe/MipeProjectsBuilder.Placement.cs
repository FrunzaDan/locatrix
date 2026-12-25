using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Items;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mipe;

/// <summary>Placing projects on UATs and counties, and the build-report ledger of what happened to each project.</summary>
public sealed partial class MipeProjectsBuilder
{
    /// <summary>
    /// Counties the POR list writes as vehicle-registration codes (all twelve are in Muntenia and Oltenia; "NV" and other
    /// codes outside this list stay unmatched and are reported).
    /// </summary>
    private static readonly Dictionary<string, string> CountyCodes = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["AG"] = "ARGES",
        ["CL"] = "CALARASI",
        ["DB"] = "DAMBOVITA",
        ["DJ"] = "DOLJ",
        ["GJ"] = "GORJ",
        ["GR"] = "GIURGIU",
        ["IL"] = "IALOMITA",
        ["MH"] = "MEHEDINTI",
        ["OT"] = "OLT",
        ["PH"] = "PRAHOVA",
        ["TR"] = "TELEORMAN",
        ["VL"] = "VALCEA",
    };

    private static readonly HashSet<string> NationalKeys = new(StringComparer.Ordinal)
    {
        "RO", "ROMANIA", "NATIONAL", "NIVEL NATIONAL", "TOATE REGIUNILE", "TOATE JUDETELE",
    };

    private static readonly HashSet<string> RegionKeys = new(StringComparer.Ordinal)
    {
        "NORD VEST", "CENTRU", "NORD EST", "SUD EST", "SUD MUNTENIA", "BUCURESTI ILFOV", "SUD VEST OLTENIA", "SUD VEST", "VEST",
    };

    /// <summary>What happened to a project: placed on a UAT, or the reason it is on no place.</summary>
    public enum Fate
    {
        Placed,
        Duplicate,
        NoLocalityColumn,
        National,
        Regional,
        MultiCounty,
        CountyUnmatched,
        LocalityMissing,
        LocalityUnmatched,
    }

    private sealed class Tally
    {
        public int Projects { get; set; }

        public double Funds { get; set; }

        public double Paid { get; set; }

        public Dictionary<string, int> Samples { get; } = new(StringComparer.Ordinal);

        public void Add(ProjectRow row, string? sample = null)
        {
            Projects++;
            Funds += row.EuFunds;
            Paid += row.Paid;
            if (sample is not null && (Samples.Count < 400 || Samples.ContainsKey(sample)))
            {
                Samples[sample] = Samples.GetValueOrDefault(sample) + 1;
            }
        }
    }

    /// <summary>
    /// Places every programme's projects and returns the observations of the four indicators (UAT, county, country).
    /// Every project lands in exactly one <see cref="Fate"/>; the build report gets a line per programme with the counts and
    /// sums of each, which add up to the file's rows (duplicates by SMIS are the file's own repeats, kept out). With
    /// <paramref name="items"/>, adds the records behind the project counts: one per placed project (<see cref="Item"/>).
    /// Public for tests.
    /// </summary>
    public static List<Observation> Place(IReadOnlyList<ProgrammeFile> files, string period, BuildContext context, UatLocalities? localities = null, List<ItemEntry>? items = null)
    {
        var perUat = new Dictionary<string, (int Projects, double Funds, double? Contracted, double Paid)>(StringComparer.Ordinal);
        var records = new SortedDictionary<string, List<CountedItem>>(StringComparer.Ordinal);
        var fuzzy = new HashSet<string>(StringComparer.Ordinal);
        foreach (var file in files)
        {
            var ledger = new Dictionary<Fate, Tally>();
            var seen = new HashSet<string>(StringComparer.Ordinal);
            var all = new Tally();
            foreach (var row in file.Sheet.Rows)
            {
                Tally For(Fate fate) => ledger.TryGetValue(fate, out var t) ? t : ledger[fate] = new Tally();
                if (!seen.Add(row.Smis))
                {
                    For(Fate.Duplicate).Add(row);
                    continue;
                }

                all.Add(row);
                var (fate, uat, sample) = Classify(row, file.Sheet.HasLocality, context, fuzzy, localities);
                For(fate).Add(row, sample);
                if (uat is not null)
                {
                    // Without the national part of one project the place has no contracted total, never a smaller one (null + a number is null).
                    var current = perUat.GetValueOrDefault(uat.Id, (0, 0, 0, 0));
                    perUat[uat.Id] = (current.Projects + 1, current.Funds + row.EuFunds, current.Contracted + row.EuFunds + row.National, current.Paid + row.Paid);
                    if (!records.TryGetValue(uat.Id, out var list))
                    {
                        records[uat.Id] = list = [];
                    }

                    list.Add(Item(file.Programme, row, uat));
                }
            }

            Report(file, ledger, all, context.Issues);
        }

        var observations = new List<Observation>();
        void AddContracted(string place, double? value)
        {
            if (value is { } lei)
            {
                observations.Add(new Observation(Contracted.Id, place, period, lei));
            }
        }

        static double? Total(IEnumerable<double?> values) => values.Aggregate((double?)0, (sum, v) => sum + v);
        foreach (var (id, v) in perUat.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            observations.Add(new Observation(Projects.Id, id, period, v.Projects));
            observations.Add(new Observation(Funds.Id, id, period, v.Funds));
            AddContracted(id, v.Contracted);
            observations.Add(new Observation(Paid.Id, id, period, v.Paid));
        }

        foreach (var group in perUat.GroupBy(p => context.Geography.Matcher.ById(p.Key)!.ParentId!, StringComparer.Ordinal).OrderBy(g => g.Key, StringComparer.Ordinal))
        {
            observations.Add(new Observation(Projects.Id, group.Key, period, group.Sum(p => p.Value.Projects)));
            observations.Add(new Observation(Funds.Id, group.Key, period, group.Sum(p => p.Value.Funds)));
            AddContracted(group.Key, Total(group.Select(p => p.Value.Contracted)));
            observations.Add(new Observation(Paid.Id, group.Key, period, group.Sum(p => p.Value.Paid)));
        }

        var country = context.Geography.CountryCode;
        observations.Add(new Observation(Projects.Id, country, period, perUat.Values.Sum(v => v.Projects)));
        observations.Add(new Observation(Funds.Id, country, period, perUat.Values.Sum(v => v.Funds)));
        AddContracted(country, Total(perUat.Values.Select(v => v.Contracted)));
        observations.Add(new Observation(Paid.Id, country, period, perUat.Values.Sum(v => v.Paid)));
        if (items is not null)
        {
            items.AddRange(records.Select(r => new ItemEntry(Projects.Id, r.Key, period, r.Value)));
            var all = records.Values.Sum(l => l.Count);
            var nameless = records.Values.Sum(l => l.Count(i => i.Name is null));
            context.Issues.Info("items.not_given",
                string.Create(CultureInfo.InvariantCulture, $"{Projects.Id}: {all:N0} project records; {nameless:N0} have no title (a company's project, or a title that names a beneficiary or partner or holds a company form: beneficiaries are never shown). {Funds.Id} and {Paid.Id} have no record list (each project's EU funds are a field of its record)."),
                Projects.Id);
        }

        if (fuzzy.Count > 0)
        {
            context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"{fuzzy.Count} localities matched through the renamed-UAT list: {string.Join("; ", fuzzy.OrderBy(f => f, StringComparer.Ordinal).Take(20))}.", period);
        }

        return observations;
    }

    /// <summary>
    /// The county of a list's "Județ" cell: <see cref="Fate.Placed"/> with the county when it names one county, else why it
    /// names none (national, a development region, several counties, unmatched) with a sample for the report. Shared with
    /// <see cref="MipePoimCountyBuilder"/>. Public for tests.
    /// </summary>
    public static (Fate Fate, GeoEntity? County, string? Sample) ClassifyCounty(GeographyReference geography, string county)
    {
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(county);
        if (MatchCounty(geography, county) is { } match)
        {
            return (Fate.Placed, match, null);
        }

        var countyKey = NameNormalizer.KeyWithoutPrefix(county);
        if (NationalKeys.Contains(countyKey) || countyKey.StartsWith("NIVEL NATIONAL", StringComparison.Ordinal))
        {
            return (Fate.National, null, null);
        }

        if (RegionKeys.Contains(countyKey))
        {
            return (Fate.Regional, null, county);
        }

        return IsMultiCounty(geography, county) ? (Fate.MultiCounty, null, null) : (Fate.CountyUnmatched, null, $"'{county}'");
    }

    private static (Fate Fate, GeoEntity? Uat, string? Sample) Classify(ProjectRow row, bool hasLocality, BuildContext context, HashSet<string> fuzzy, UatLocalities? localities)
    {
        var (countyFate, county, countySample) = ClassifyCounty(context.Geography, row.County);
        if (county is null)
        {
            return (countyFate, null, countySample);
        }

        if (!hasLocality)
        {
            return (Fate.NoLocalityColumn, null, null);
        }

        if (NameNormalizer.Key(row.Locality).Length == 0)
        {
            return (Fate.LocalityMissing, null, county.Name);
        }

        var uat = MatchLocality(context, county, row.Locality, fuzzy, localities);
        return uat is not null ? (Fate.Placed, uat, null) : (Fate.LocalityUnmatched, null, $"{county.Name}: '{row.Locality}'");
    }

    /// <summary>
    /// The one place where a locality of a list is matched to a UAT of its county: by name through the shared matcher, and
    /// Bucharest's sectors to the municipality. With <paramref name="localities"/> (the build always passes them) a village
    /// or other locality of exactly one UAT goes to that UAT (the shared village-aware overload, ADR-0046); else it
    /// matches nothing and is reported.
    /// </summary>
    private static GeoEntity? MatchLocality(BuildContext context, GeoEntity county, string locality, HashSet<string> fuzzy, UatLocalities? localities)
    {
        var key = NameNormalizer.Key(locality);
        if (key.StartsWith("SECTOR", StringComparison.Ordinal))
        {
            return context.Geography.AtLevel(GeoLevels.Lau).FirstOrDefault(u => u.ParentId == county.Id && NameNormalizer.KeyWithoutPrefix(u.Name) == "BUCURESTI");
        }

        foreach (var candidate in LocalityCandidates(locality))
        {
            var match = UatNameMatcher.Resolve(context.Geography, county, candidate, localities);
            if (match.Uat is null)
            {
                continue;
            }

            if (match.Kind != UatMatchKind.Exact)
            {
                _ = fuzzy.Add($"'{candidate}' ({county.Name}) is {match.Uat.Id} ({match.Uat.Name}): {match.Detail}");
            }

            if (!string.Equals(candidate, locality, StringComparison.Ordinal))
            {
                _ = fuzzy.Add($"'{locality}' read as '{candidate}'");
            }

            return match.Uat;
        }

        return null;
    }

    // The default engine (NonBacktracking has no lookarounds) without a match timeout: a timeout measures wall time and
    // fires on a CPU-starved machine; these patterns have no nested quantifiers, so matching stays linear in the text.
    [GeneratedRegex(@"\bTG\.?\s*(?=\p{L})", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)]
    private static partial Regex TargAbbreviation();

    [GeneratedRegex(@"\bRM\.?\s*(?=\p{L})", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)]
    private static partial Regex RamnicuAbbreviation();

    /// <summary>The text as written, then with "Tg."/"Rm." spelled out, then the part before a street address ("Drobeta-Turnu Severin, str. …").</summary>
    public static IEnumerable<string> LocalityCandidates(string locality)
    {
        var text = locality.Trim();
        yield return text;
        var spelled = RamnicuAbbreviation().Replace(TargAbbreviation().Replace(text, "Targu "), "Ramnicu ");
        if (!string.Equals(spelled, text, StringComparison.Ordinal))
        {
            yield return spelled;
        }

        // A street address after the locality is cut; a list of localities ("Aiud, Brașov, Sibiu") is never cut to its first.
        var comma = text.IndexOf(',', StringComparison.Ordinal);
        if (comma > 0 && StreetMarkers.Any(m => NameNormalizer.Key(text[(comma + 1)..]).StartsWith(m, StringComparison.Ordinal)))
        {
            yield return text[..comma].Trim();
        }
    }

    private static readonly string[] StreetMarkers = ["STR ", "STRADA ", "BD ", "BULEVARDUL ", "CALEA ", "NR "];

    /// <summary>The county of a text such as "BACAU", "Județul Mureș" or "DJ" (a vehicle-registration code), or null.</summary>
    private static GeoEntity? MatchCounty(GeographyReference geography, string text)
    {
        var key = NameNormalizer.KeyWithoutPrefix(text);
        if (key.Length == 0)
        {
            return null;
        }

        var name = CountyCodes.TryGetValue(key, out var code) ? code : text;
        var match = geography.Matcher.MatchName(GeoLevels.Nuts3, name);
        return match.IsMatch ? match.Entity : null;
    }

    /// <summary>True when a county text names two or more counties, written with separators or only spaces.</summary>
    private static bool IsMultiCounty(GeographyReference geography, string text)
    {
        var parts = text.Split([',', ';', '/', '&', '\n', '\r'], StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length >= 2)
        {
            return true;
        }

        var tokens = NameNormalizer.Key(text).Split(' ', StringSplitOptions.RemoveEmptyEntries);
        return tokens.Count(t => geography.Matcher.MatchName(GeoLevels.Nuts3, t).IsMatch) >= 2;
    }

    private static void Report(ProgrammeFile file, Dictionary<Fate, Tally> ledger, Tally all, IssueLog issues)
    {
        string Lei(double v) => string.Create(CultureInfo.InvariantCulture, $"{v:N0}");
        var parts = new List<string>();
        var reportedProjects = 0;
        var reportedFunds = 0.0;
        var reportedPaid = 0.0;
        foreach (var fate in Enum.GetValues<Fate>().Where(f => f != Fate.Duplicate))
        {
            if (!ledger.TryGetValue(fate, out var t))
            {
                continue;
            }

            parts.Add($"{Describe(fate)}: {t.Projects} ({Lei(t.Funds)} lei EU funds, {Lei(t.Paid)} lei paid)");
            if (fate != Fate.Placed)
            {
                reportedProjects += t.Projects;
                reportedFunds += t.Funds;
                reportedPaid += t.Paid;
            }
        }

        var placed = ledger.GetValueOrDefault(Fate.Placed);
        var duplicates = ledger.GetValueOrDefault(Fate.Duplicate);
        issues.Info("eu_projects.programme",
            $"{file.Programme} (cut-off {file.CutOff.Text}, {file.Sheet.Rows.Count} rows with a SMIS code, {file.Sheet.NonDataRows} header or total rows skipped): {all.Projects} projects, {Lei(all.Funds)} lei EU funds, {Lei(all.Paid)} lei paid; placed on a UAT {placed?.Projects ?? 0} ({Lei(placed?.Funds ?? 0)} lei, {Lei(placed?.Paid ?? 0)} lei paid); not on any place {reportedProjects} ({Lei(reportedFunds)} lei, {Lei(reportedPaid)} lei paid)"
            + (duplicates is { Projects: > 0 } ? $"; {duplicates.Projects} repeated SMIS codes left out ({Lei(duplicates.Funds)} lei EU funds)" : "") + ". " + string.Join("; ", parts) + ".",
            file.Url);
        if (Math.Abs((placed?.Projects ?? 0) + reportedProjects - all.Projects) > 0 || Math.Abs((placed?.Funds ?? 0) + reportedFunds - all.Funds) > 0.5 || Math.Abs((placed?.Paid ?? 0) + reportedPaid - all.Paid) > 0.5)
        {
            issues.Error(IssueCodes.ValueOutOfRange, $"{file.Programme}: placed and reported projects do not add up to the file's rows.", file.Url);
        }

        foreach (var (fate, t) in ledger.Where(l => l.Key is not (Fate.Placed or Fate.Duplicate)).OrderBy(l => l.Key))
        {
            var samples = t.Samples.OrderByDescending(s => s.Value).ThenBy(s => s.Key, StringComparer.Ordinal).Take(12).Select(s => $"{s.Key} x{s.Value}");
            issues.Warning(fate is Fate.CountyUnmatched or Fate.LocalityUnmatched or Fate.LocalityMissing ? IssueCodes.GeoUnmatched : "eu_projects.not_on_a_place",
                $"{file.Programme}: {t.Projects} projects {Describe(fate)} ({Lei(t.Funds)} lei EU funds, {Lei(t.Paid)} lei paid) are not on any place; they stay out of the county and national values."
                + (t.Samples.Count > 0 ? $" Most frequent: {string.Join("; ", samples)}." : ""),
                file.Url);
        }
    }

    private static string Describe(Fate fate) => fate switch
    {
        Fate.Placed => "placed on a UAT",
        Fate.Duplicate => "repeated SMIS code",
        Fate.NoLocalityColumn => "in one county, the list has no locality column (POIM's are published per county in ro-eu-projects-poim-county)",
        Fate.National => "at national level",
        Fate.Regional => "in a development region",
        Fate.MultiCounty => "in several counties",
        Fate.CountyUnmatched => "whose county matches none",
        Fate.LocalityMissing => "with no locality",
        Fate.LocalityUnmatched => "whose locality is no UAT of the county (a village, or a name the matcher does not know)",
        _ => fate.ToString(),
    };
}
