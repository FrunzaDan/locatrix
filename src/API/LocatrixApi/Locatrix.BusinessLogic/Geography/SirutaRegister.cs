using System.Text;
using Locatrix.BusinessLogic.Text;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Geography;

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
public static class SirutaRegister
{
    public const string CountryCode = "RO";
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

    public static IReadOnlyList<GeoEntity> ToEntities(IReadOnlyList<SirutaRecord> records)
    {
        var entities = new List<GeoEntity>
        {
            new(CountryCode, CountryCode, GeoLevels.Country, "Romania", null, new GeoCodes(Nuts: CountryCode)),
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
                new GeoCodes(Siruta: c.Siruta, Nuts: c.Nuts, CountyCode: c.CountyCode)));
        }

        foreach (var u in records.Where(r => r.Level == 2))
        {
            var lau = string.IsNullOrEmpty(u.Lau) ? $"{CountryCode}_{u.Siruta}" : u.Lau;
            countyIdByJud.TryGetValue(u.CountyCode, out var parent);
            entities.Add(new GeoEntity(lau, CountryCode, GeoLevels.Lau, NameNormalizer.ToDisplayName(u.Name), parent,
                new GeoCodes(Siruta: u.Siruta, Nuts: u.Nuts, Lau: lau, CountyCode: u.CountyCode),
                Kind: UatKind(u.Type), Urban: u.Environment == 1));
        }

        return entities;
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
}
