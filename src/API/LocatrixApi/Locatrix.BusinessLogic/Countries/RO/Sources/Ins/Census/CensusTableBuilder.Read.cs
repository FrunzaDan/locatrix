using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;

/// <summary>The three layouts of a census table read into rows: by county and locality, by urban and rural, by region.</summary>
public sealed partial class CensusTableBuilder
{
    /// <summary>Reads the table's rows into the national row, the county blocks and the subtotals to check.</summary>
    public static CensusTableData Read(IReadOnlyList<string[]> rows, CensusTableSpec spec, GeographyReference geography)
    {
        var start = DataStart(rows, spec);
        var data = rows.Skip(start).TakeWhile(r => !IsFooter(Cell(r, 0))).Where(r => !r.All(string.IsNullOrWhiteSpace)).ToList();
        return spec.Layout switch
        {
            CensusTableLayout.CountyRows => ReadCountyRows(data, spec, geography),
            CensusTableLayout.Regions => ReadRegions(data, spec, geography),
            _ => ReadUrbanRural(data, spec, geography),
        };
    }

    /// <summary>
    /// The first block of a <see cref="CensusTableLayout.Regions"/> table: the national row, "ROMANIA", or for a table by
    /// sex "ROMANIA" without values and then "Ambele sexe"; then macroregions (skipped), regions and their counties, up to the
    /// second block, the first sex or the urban places.
    /// </summary>
    private static CensusTableData ReadRegions(List<string[]> rows, CensusTableSpec spec, GeographyReference geography)
    {
        var bySex = rows.Count > 1 && NameNormalizer.Key(Cell(rows[1], 0)) == "AMBELE SEXE";
        if (rows.Count < 2 || Compact(Cell(rows[0], 0)) != "ROMANIA" || (!bySex && Cell(rows[0], 1).Length == 0))
        {
            throw new InvalidDataException($"Census table {spec.Table}: the first rows are not ROMANIA with its values, or ROMANIA and 'Ambele sexe'.");
        }

        var national = ParseRow(rows[bySex ? 1 : 0], 1, spec);
        var regions = new List<(CensusRow Row, List<CensusRow> Counties)>();
        foreach (var row in rows.Skip(bySex ? 2 : 1).TakeWhile(r => NameNormalizer.Key(Cell(r, 0)) is not ("MASCULIN" or "URBAN")))
        {
            var label = Cell(row, 0);
            if (NameNormalizer.Key(label).StartsWith("MACROREGIUNEA", StringComparison.Ordinal))
            {
                continue;
            }

            if (geography.Matcher.MatchName(GeoLevels.Nuts2, label).Entity is not null)
            {
                regions.Add((ParseRow(row, 1, spec), []));
                continue;
            }

            if (regions.Count == 0)
            {
                throw new InvalidDataException($"Census table {spec.Table}: '{label}' comes before any development region.");
            }

            regions[^1].Counties.Add(ParseRow(row, 1, spec));
        }

        return new CensusTableData(
            national,
            [.. regions.SelectMany(r => r.Counties).Select(c => new CensusBlock(c, []))],
            [
                .. regions.Select(r => new CensusSubtotal(r.Row.Label, r.Row, r.Counties)),
                new CensusSubtotal("ROMANIA regions", national, [.. regions.Select(r => r.Row)]),
            ],
            [.. regions.Select(r => r.Row)]);
    }

    private static CensusTableData ReadCountyRows(List<string[]> rows, CensusTableSpec spec, GeographyReference geography)
    {
        if (rows.Count == 0 || Compact(Cell(rows[0], 0)) != "ROMANIA")
        {
            throw new InvalidDataException($"Census table {spec.Table}: the first row is not ROMANIA.");
        }

        var national = ParseRow(rows[0], 1, spec);
        var blocks = new List<CensusBlock>();
        CensusRow? county = null;
        var localities = new List<CensusRow>();
        for (var i = 1; i < rows.Count; i++)
        {
            var row = rows[i];
            var label = Cell(row, 0);
            // A county that is one UAT (Bucharest) may be listed twice, as the county row and as its one locality row.
            var repeatsCounty = county is not null && localities.Count == 0 && label == county.Label;
            if (!repeatsCounty && IsCountyRow(label, i + 1 < rows.Count ? Cell(rows[i + 1], 0) : null, geography))
            {
                if (county is not null)
                {
                    blocks.Add(new CensusBlock(county, localities));
                }

                (county, localities) = (ParseRow(row, 1, spec), []);
            }
            else
            {
                localities.Add(county is null
                    ? throw new InvalidDataException($"Census table {spec.Table}: '{label}' comes before any county row.")
                    : ParseRow(row, 1, spec));
            }
        }

        if (county is not null)
        {
            blocks.Add(new CensusBlock(county, localities));
        }

        return new CensusTableData(national, blocks, [.. blocks.Where(b => b.Localities.Count > 0).Select(b => new CensusSubtotal(b.County.Label, b.County, b.Localities))]);
    }

    /// <summary>
    /// A county row of a <see cref="CensusTableLayout.CountyRows"/> table: a county's name without an administrative
    /// prefix ("ALBA") followed by the county's first city or town (INS lists municipalities and towns first, so a commune
    /// named like a county, such as Călărași in Botoșani, is not taken for one), or the one row of a county that is a
    /// single UAT ("MUNICIPIUL BUCURESTI").
    /// </summary>
    private static bool IsCountyRow(string label, string? next, GeographyReference geography)
    {
        if (geography.Matcher.MatchName(GeoLevels.Nuts3, label).Entity is not { } county)
        {
            return false;
        }

        if (geography.AtLevel(GeoLevels.Lau).Count(e => e.ParentId == county.Id) == 1)
        {
            return true;
        }

        var nextKey = NameNormalizer.Key(next);
        return NameNormalizer.KeyWithoutPrefix(label) == NameNormalizer.Key(label)
               && (nextKey.StartsWith("MUNICIPIUL ", StringComparison.Ordinal) || nextKey.StartsWith("ORAS ", StringComparison.Ordinal));
    }

    /// <summary>
    /// The rows of a <see cref="CensusTableLayout.UrbanRuralColumns"/> table. One slip of INS's is repaired: in table 5.30
    /// Galați's row is labelled "b" and its name stands on the "Urban" row below it (read 2026-12-26).
    /// </summary>
    private static CensusTableData ReadUrbanRural(List<string[]> rows, CensusTableSpec spec, GeographyReference geography)
    {
        var repairs = new List<string>();
        CensusRow? national = null;
        var blocks = new List<CensusBlock>();
        var subtotals = new List<CensusSubtotal>();
        CensusRow? county = null;
        var countyParts = new List<CensusRow>(); // its Urban and Rural rows
        var localities = new List<CensusRow>();
        CensusRow? area = null;
        var areaParts = new List<CensusRow>();

        void CloseArea()
        {
            if (area is not null && areaParts.Count > 0)
            {
                subtotals.Add(new CensusSubtotal($"{county?.Label ?? "ROMANIA"} {area.Label}", area, areaParts));
            }

            (area, areaParts) = (null, []);
        }

        void CloseCounty()
        {
            CloseArea();
            if (county is not null)
            {
                blocks.Add(new CensusBlock(county, localities));
                if (countyParts.Count > 0)
                {
                    subtotals.Add(new CensusSubtotal($"{county.Label} urban + rural", county, countyParts));
                }
            }
            else if (national is not null && countyParts.Count > 0)
            {
                subtotals.Add(new CensusSubtotal("ROMANIA urban + rural", national, countyParts));
            }

            (county, countyParts, localities) = (null, [], []);
        }

        foreach (var row in rows)
        {
            var (place, areaLabel, locality) = (Cell(row, 0), Cell(row, 1), Cell(row, 2));
            if (place.Length > 0 && areaLabel.Length > 0 && locality.Length == 0
                && county is not null && area is null && countyParts.Count == 0
                && geography.Matcher.MatchName(GeoLevels.Nuts3, county.Label).Entity is null
                && geography.Matcher.MatchName(GeoLevels.Nuts3, place).Entity is not null)
            {
                repairs.Add($"the row labelled '{county.Label}' is {place}: INS wrote the county's name on its '{areaLabel}' row");
                (county, place) = (county with { Label = place }, "");
            }

            var filled = new[] { place, areaLabel, locality }.Count(c => c.Length > 0);
            if (filled != 1)
            {
                throw new InvalidDataException($"Census table {spec.Table}: a row fills {filled} of the label columns A–C ('{place}', '{areaLabel}', '{locality}').");
            }

            if (place.Length > 0)
            {
                CloseCounty();
                var parsed = ParseRow(row, 3, spec);
                if (national is null)
                {
                    national = Compact(place) == "ROMANIA"
                        ? parsed
                        : throw new InvalidDataException($"Census table {spec.Table}: the first row is not ROMANIA.");
                }
                else
                {
                    county = parsed;
                }
            }
            else if (areaLabel.Length > 0)
            {
                CloseArea();
                area = ParseRow(row, 3, spec);
                countyParts.Add(area);
            }
            else if (area is null || county is null)
            {
                throw new InvalidDataException($"Census table {spec.Table}: locality '{locality}' comes before a county and an Urban/Rural row.");
            }
            else
            {
                var parsed = ParseRow(row, 3, spec);
                areaParts.Add(parsed);
                localities.Add(parsed);
            }
        }

        CloseCounty();
        return new CensusTableData(national ?? throw new InvalidDataException($"Census table {spec.Table}: no ROMANIA row."), blocks, subtotals, Repairs: repairs);
    }
}
