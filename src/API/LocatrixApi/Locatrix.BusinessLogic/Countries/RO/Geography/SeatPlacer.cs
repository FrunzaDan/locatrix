using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Geography;

/// <summary>Where a seat goes: its county and its UAT, null when the text names none.</summary>
public sealed record Seat(string? CountyId, string? UatId, bool OtherCounty = false);

/// <summary>
/// Places seats and addresses written as free text ("SAT DANCU, COM. HOLBOCA", "TG JIU, STR. …", "Mun. Buzău, B-dul …,
/// jud. Buzău": the Ministry of Justice's register, the lists of power plants and of CO2 sites), through the shared <see cref="UatNameMatcher"/>: the UAT named by
/// its type first, then the text before the first comma, then its village. Never guessed: a text that names no place of its
/// county is counted there and on no UAT, unless it is the name of a municipality elsewhere (a seat that moved).
/// </summary>
public sealed partial class SeatPlacer(GeographyReference geography, UatLocalities? localities)
{
    private readonly Dictionary<(string County, string Locality), Seat> _cache = [];

    /// <summary>The municipalities and their counties by name; a name two counties share is in neither.</summary>
    private readonly Dictionary<string, GeoEntity> _municipalities = geography.AtLevel(GeoLevels.Lau).Where(u => NameNormalizer.Key(u.Name).StartsWith("MUNICIPIUL ", StringComparison.Ordinal))
        .GroupBy(u => NameNormalizer.KeyWithoutPrefix(u.Name), StringComparer.Ordinal).Where(g => g.Count() == 1)
        .ToDictionary(g => g.Key, g => g.Single(), StringComparer.Ordinal);

    /// <summary>
    /// How the Ministry of Justice's register shortens or misspells a few towns, by county and key (read 2026-12-26; each on ten lines or more).
    /// </summary>
    private static readonly Dictionary<(string County, string Key), string> Spellings = new()
    {
        [("RO114", "BAIA AMRE")] = "Baia Mare",
        [("RO123", "SF GHEORGHE")] = "Sfântu Gheorghe",
        [("RO124", "M CIUC")] = "Miercurea Ciuc",
        [("RO124", "ODORHEIUL SECUIESC")] = "Odorheiu Secuiesc",
        [("RO413", "DR TR SEVERIN")] = "Drobeta-Turnu Severin",
    };

    /// <summary>The counties that are one UAT (Bucharest): any seat there is that UAT's.</summary>
    private readonly Dictionary<string, string> _onlyUat = geography.AtLevel(GeoLevels.Lau).GroupBy(u => u.ParentId!, StringComparer.Ordinal)
        .Where(g => g.Count() == 1).ToDictionary(g => g.Key, g => g.Single().Id, StringComparer.Ordinal);

    public Seat Place(string county, string locality)
    {
        ArgumentNullException.ThrowIfNull(county);
        ArgumentNullException.ThrowIfNull(locality);
        if (!_cache.TryGetValue((county, locality), out var seat))
        {
            _cache[(county, locality)] = seat = Resolve(county, Clean(locality));
        }

        return seat;
    }

    /// <summary>
    /// The text without line breaks and with the Romanian letters an old encoding turned into others ("DESEºTI", "MÃXINENI").
    /// Public for tests.
    /// </summary>
    public static string Clean(string text)
    {
        ArgumentNullException.ThrowIfNull(text);
        var letters = text.Replace("_x000D_", " ", StringComparison.Ordinal).Replace('º', 'ș').Replace('ª', 'Ș').Replace('þ', 'ț').Replace('Þ', 'Ț').Replace('ã', 'ă').Replace('Ã', 'Ă');
        return Spaces().Replace(letters, " ").Trim();
    }

    /// <summary>The names to try, in order. Public for tests.</summary>
    public static IReadOnlyList<string> Candidates(string locality)
    {
        ArgumentNullException.ThrowIfNull(locality);
        var names = new List<string>();
        names.AddRange(TypedUat().Matches(locality).Select(m => $"{m.Groups["type"].Value} {m.Groups["name"].Value}"));
        names.AddRange(TypedUat().Matches(locality).Select(m => m.Groups["name"].Value));
        var plain = Address().Split(locality)[0];
        names.Add(LocalityWord().Replace(plain, ""));
        names.AddRange(Village().Matches(locality).Select(m => m.Groups["name"].Value));
        return [.. names.Select(n => n.Trim(' ', '.', ',', '-', ';', ':', '"')).Where(n => n.Length > 1).Distinct(StringComparer.OrdinalIgnoreCase)];
    }

    private Seat Resolve(string countyText, string locality)
    {
        var county = County(countyText) ?? CountyOf(locality);
        if (county is null)
        {
            return new Seat(null, null);
        }

        var candidates = Candidates(locality);
        foreach (var name in candidates)
        {
            var known = Spellings.GetValueOrDefault((county.Id, NameNormalizer.KeyWithoutPrefix(name)), name);
            if (UatNameMatcher.Resolve(geography, county, known, localities).Uat is { } uat)
            {
                return new Seat(county.Id, uat.Id);
            }
        }

        // The register keeps the court's county when a seat moves: "SIBIU" under Vâlcea is Sibiu.
        foreach (var name in candidates)
        {
            var key = NameNormalizer.KeyWithoutPrefix(name);
            var city = _municipalities.GetValueOrDefault(key) ?? (key.StartsWith("SECTOR", StringComparison.Ordinal) ? _municipalities.GetValueOrDefault("BUCURESTI") : null);
            if (city is not null)
            {
                return new Seat(city.ParentId, city.Id, OtherCounty: true);
            }
        }

        return new Seat(county.Id, _onlyUat.GetValueOrDefault(county.Id));
    }

    private GeoEntity? County(string text) => text.Trim().Length == 0 ? null
        : geography.Matcher.MatchName(GeoLevels.Nuts3, text.Trim()).Entity ?? geography.Matcher.MatchName(GeoLevels.Nuts3, NameNormalizer.KeyWithoutPrefix(text)).Entity;

    /// <summary>The county a locality text names itself when the register's county is blank: "BUFTEA, JUD. ILFOV", "BUCUREŞTI".</summary>
    private GeoEntity? CountyOf(string locality)
    {
        if (CountyPart().Match(locality) is { Success: true } part && County(part.Groups["name"].Value) is { } named)
        {
            return named;
        }

        return Candidates(locality).Select(c => NameNormalizer.KeyWithoutPrefix(c))
            .Select(k => k.StartsWith("SECTOR", StringComparison.Ordinal) ? "BUCURESTI" : k)
            .Select(k => _municipalities.GetValueOrDefault(k)).FirstOrDefault(m => m is not null) is { ParentId: { } id } ? geography.Matcher.ById(id) : null;
    }

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();

    /// <summary>"COM. HOLBOCA", "comuna Șieu - Măgheruș", "ORAŞ SALCEA", "Mun. Buzău": a type and the name after it.</summary>
    [GeneratedRegex(@"\b(?<type>comuna|com|ora[sșş](ul)?|municipiul|mun)\b\s*[.:]?\s*(?<name>[^,;()0-9]+?)(?=\s*([,;()0-9]|\b(sat|satul|str|strada|nr|jud|jude[tțţ](ul)?|b-dul|bd|bdul|bl|cod)\b|$))",
        RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.ExplicitCapture)]
    private static partial Regex TypedUat();

    [GeneratedRegex(@"\b(satul|sat|loc|localitatea)\b\s*[.:]?\s*(?<name>[^,;()0-9]+?)(?=\s*([,;()0-9]|\b(com|comuna|str|strada|nr|jud|jude[tțţ](ul)?)\b|$))",
        RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.ExplicitCapture)]
    private static partial Regex Village();

    [GeneratedRegex(@"^\s*(satul|sat|loc|localitatea|or|ors)\b\s*\.?\s*", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.ExplicitCapture)]
    private static partial Regex LocalityWord();

    /// <summary>Where an address starts after a bare name.</summary>
    [GeneratedRegex(@"[,;(]|\b(str|strada|nr|jud|jude[tțţ](ul)?|b-dul|bd|bdul|bl|cod|com|comuna)\b", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.ExplicitCapture)]
    private static partial Regex Address();

    [GeneratedRegex(@"\bjud(e[tțţ](ul)?)?\b\s*\.?\s*(?<name>[^,;()0-9.]+)", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.ExplicitCapture)]
    private static partial Regex CountyPart();
}
