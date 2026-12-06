using System.Text;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Geography;

/// <summary>One row of the INS SIRUTA register (columns verified on the 2026-S1 edition).</summary>
public sealed record SirutaRecord(
    string Siruta,
    string Name,
    string CountyCode,
    string ParentSiruta,
    int Type,
    int Level,
    int Environment,
    string Nuts,
    string Lau);

/// <summary>
/// Romanian adapter that turns the SIRUTA register into generic <see cref="GeoEntity"/> records
/// (country, nuts3 counties, lau UATs). Localities (level 3) are parsed but not published in Milestone 1.
/// </summary>
public static partial class SirutaRegister
{
    public const string CountryCode = "RO";

    /// <summary>The register's source entry (INS, via data.gov.ro): cited by every artifact matched by SIRUTA code.</summary>
    public static SourceInfo Source => SourceRegistry.ById("ins-siruta");

    /// <summary>
    /// Ids published until 2026-12-03, when a UAT's id was copied from SIRUTA's LAU column, which is malformed for
    /// these three rows (ADR-0023). SIRUTA code → former ids. Kept so that links naming them still open the place.
    /// </summary>
    public static readonly IReadOnlyDictionary<string, string[]> FormerUatIds = new Dictionary<string, string[]>(StringComparer.Ordinal)
    {
        ["16365"] = ["RO__16365"], // Dârmănești, Argeș (SIRSUP 38)
        ["93370"] = ["RO93370"], // Dor Mărunt, Călărași
        ["104635"] = ["RO104635"], // Plătărești, Călărași
    };
    private static readonly string[] RequiredColumns = ["SIRUTA", "DENLOC", "JUD", "SIRSUP", "TIP", "NIV", "MED", "NUTS", "LAU"];

    public static IReadOnlyList<SirutaRecord> Parse(byte[] csvBytes)
    {
        var text = Encoding.UTF8.GetString(csvBytes).TrimStart('﻿');
        var rows = CsvReader.Parse(text, ';');
        if (rows.Count < 2)
        {
            throw new InvalidDataException("SIRUTA file is empty.");
        }

        var header = rows[0].Select(h => h.Trim().ToUpperInvariant()).ToArray();
        var missing = RequiredColumns.Where(c => !header.Contains(c)).ToList();
        if (missing.Count > 0)
        {
            throw new InvalidDataException($"SIRUTA schema changed; missing columns: {string.Join(", ", missing)}");
        }

        int Col(string name) => Array.IndexOf(header, name);
        var (iSir, iName, iJud, iSup, iTip, iNiv, iMed, iNuts, iLau) =
            (Col("SIRUTA"), Col("DENLOC"), Col("JUD"), Col("SIRSUP"), Col("TIP"), Col("NIV"), Col("MED"), Col("NUTS"), Col("LAU"));

        var records = new List<SirutaRecord>(rows.Count);
        foreach (var r in rows.Skip(1))
        {
            if (r.Length < header.Length || string.IsNullOrWhiteSpace(r[iSir]))
            {
                continue;
            }

            records.Add(new SirutaRecord(
                r[iSir].Trim(), r[iName].Trim(), r[iJud].Trim(), r[iSup].Trim(),
                int.Parse(r[iTip], System.Globalization.CultureInfo.InvariantCulture),
                int.Parse(r[iNiv], System.Globalization.CultureInfo.InvariantCulture),
                int.Parse(r[iMed], System.Globalization.CultureInfo.InvariantCulture),
                r[iNuts].Trim(), r[iLau].Trim()));
        }

        return records;
    }

    /// <summary>A UAT's canonical id: "RO_" + its SIRUTA code (ADR-0003).</summary>
    public static string UatId(string siruta) => $"{CountryCode}_{siruta}";

    /// <summary>
    /// Builds the entities. A UAT's id comes from its SIRUTA code, never from the LAU column: where that column
    /// differs, the difference is reported as a source defect (when <paramref name="issues"/> is given).
    /// </summary>
    public static IReadOnlyList<GeoEntity> ToEntities(IReadOnlyList<SirutaRecord> records, IssueLog? issues = null)
    {
        var entities = new List<GeoEntity>
        {
            new(CountryCode, CountryCode, GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: CountryCode)),
        };

        var counties = records.Where(r => r.Level == 1).ToList();
        var countyIdByJud = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var c in counties)
        {
            if (string.IsNullOrEmpty(c.Nuts))
            {
                throw new InvalidDataException($"County {c.Siruta} {c.Name} has no NUTS code.");
            }

            countyIdByJud[c.CountyCode] = c.Nuts;
            entities.Add(new GeoEntity(c.Nuts, CountryCode, GeoLevels.Nuts3, CountyDisplayName(c.Name), CountryCode,
                RomanianCodes.Of(siruta: c.Siruta, nuts: c.Nuts, countyCode: c.CountyCode)));
        }

        var lauMismatches = new List<string>();
        var sirutaCodes = new HashSet<string>(StringComparer.Ordinal);
        foreach (var u in records.Where(r => r.Level == 2))
        {
            var id = UatId(u.Siruta);
            var name = NameNormalizer.ToDisplayName(u.Name);
            if (u.Lau.Length > 0 && !string.Equals(u.Lau, id, StringComparison.Ordinal))
            {
                lauMismatches.Add($"{u.Siruta} {name}: '{u.Lau}'");
            }

            sirutaCodes.Add(u.Siruta);
            countyIdByJud.TryGetValue(u.CountyCode, out var parent);
            entities.Add(new GeoEntity(id, CountryCode, GeoLevels.Lau, name, parent,
                RomanianCodes.Of(siruta: u.Siruta, nuts: u.Nuts, lau: id, countyCode: u.CountyCode),
                Kind: UatKind(u.Type), Urban: u.Environment == 1, FormerIds: FormerUatIds.GetValueOrDefault(u.Siruta)));
        }

        if (issues is not null && lauMismatches.Count > 0)
        {
            issues.Info("geo.lau_code",
                $"SIRUTA's LAU column does not read RO_<SIRUTA> for {lauMismatches.Count} UATs ({string.Join("; ", lauMismatches)}); "
                + "their ids are built from the SIRUTA code, as for every UAT.");
        }

        var lost = FormerUatIds.Where(f => !sirutaCodes.Contains(f.Key)).Select(f => $"{string.Join(", ", f.Value)} (SIRUTA {f.Key})").ToList();
        if (issues is not null && lost.Count > 0)
        {
            issues.Warning("geo.former_id",
                $"Former ids whose UAT is not in this SIRUTA edition: {string.Join("; ", lost)}. Links naming them no longer open a place.");
        }

        return entities;
    }

    /// <summary>
    /// Ids that break the contract: a UAT id that is not RO_&lt;SIRUTA&gt; (or not its own SIRUTA code), a former id
    /// that is also a current id, or a former id given to two places. Empty when every id is well formed.
    /// </summary>
    public static IReadOnlyList<string> InvalidIds(IReadOnlyList<GeoEntity> entities)
    {
        var problems = new List<string>();
        var current = entities.Select(e => e.Id).ToHashSet(StringComparer.Ordinal);
        foreach (var e in entities.Where(e => e.Level == GeoLevels.Lau))
        {
            var siruta = e.Codes.Code(RomanianCodes.Siruta);
            if (!UatIdRegex().IsMatch(e.Id) || siruta is null || e.Id != UatId(siruta))
            {
                problems.Add($"'{e.Id}' ({e.Name}, SIRUTA {siruta ?? "none"}) is not RO_<SIRUTA>");
            }
        }

        var formerOwners = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var e in entities)
        {
            foreach (var former in e.FormerIds ?? [])
            {
                if (current.Contains(former))
                {
                    problems.Add($"former id '{former}' of {e.Id} is also a current id");
                }
                else if (!formerOwners.TryAdd(former, e.Id))
                {
                    problems.Add($"former id '{former}' is given to both {formerOwners[former]} and {e.Id}");
                }
            }
        }

        return problems;
    }

    /// <summary>Locality (level 3) SIRUTA code → SIRUTA code of its UAT (SIRSUP). Bucharest sectors are localities.</summary>
    public static IReadOnlyDictionary<string, string> LocalityParents(IReadOnlyList<SirutaRecord> records)
    {
        var parents = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var r in records.Where(r => r.Level == 3 && r.ParentSiruta.Length > 0))
        {
            parents.TryAdd(r.Siruta, r.ParentSiruta);
        }

        return parents;
    }

    /// <summary>"JUDEŢUL BISTRIŢA-NĂSĂUD" → "Bistrița-Năsăud"; "MUNICIPIUL BUCUREŞTI" → "București".</summary>
    public static string CountyDisplayName(string sirutaName)
    {
        var name = sirutaName.Trim();
        foreach (var prefix in new[] { "JUDEŢUL ", "JUDEȚUL ", "JUDETUL ", "MUNICIPIUL " })
        {
            if (name.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
            {
                name = name[prefix.Length..];
                break;
            }
        }

        return NameNormalizer.ToDisplayName(name);
    }

    private static string UatKind(int tip) => tip switch
    {
        1 or 4 or 9 => "municipiu",
        2 or 5 => "oraș",
        3 => "comună",
        _ => "other",
    };

    [GeneratedRegex("^RO_[1-9][0-9]*$", RegexOptions.CultureInvariant)]
    private static partial Regex UatIdRegex();
}
