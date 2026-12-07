using System.Globalization;
using System.IO.Compression;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Sources.Gisco;

/// <summary>One 1 km² cell of the census grid: its south-west corner in EPSG:3035 metres and its total population.</summary>
public sealed record GridCell(long Easting, long Northing, int Population)
{
    public const int Size = 1000;
}

public sealed record CensusGrid(IReadOnlyList<GridCell> Cells, RawFile File, int RowsRead);

/// <summary>
/// A country's 2021 census population grid (1 km, EPSG:3035) as its statistics office reported it to Eurostat, from
/// GISCO's per-country INSPIRE distribution (CSV, one row per cell and variable). Only the total population (<c>T</c>)
/// is read. A cell on a border holds the country's own residents only (the pack names the neighbours,
/// <see cref="Core.Countries.ICountryPack.CensusGridNeighbours"/>): for example in Romania's file the cells sum to the
/// census total (19,053,815).
/// </summary>
public static partial class CensusGridSource
{
    /// <summary>GISCO's file of the country (<see cref="Core.Countries.ICountryPack.Code"/>: GISCO names the files by it).</summary>
    public static string Url(string countryCode) =>
        $"https://gisco-services.ec.europa.eu/census/2021/INSPIRE/Data/{countryCode}_PD_3035_CSV.zip";

    /// <summary>Eurostat's release that this file's population values were checked against (identical on 2026-12-03).</summary>
    public const string ReleaseUrl = "https://gisco-services.ec.europa.eu/census/2021/Eurostat_Census-GRID_2021_V3.zip";


    private static readonly string[] Required = ["STAT", "SPATIAL", "TIME_PERIOD", "OBS_VALUE", "STATUS", "SPECIAL_VALUE", "POPULATED"];

    /// <summary>The grid of the country whose ISO code is <paramref name="countryCode"/>.</summary>
    public static async Task<CensusGrid> LoadAsync(IRawStore raw, string countryCode, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        var url = Url(countryCode);
        var name = $"CENSUS_GRID_N_{countryCode}_2021.csv";
        var file = await raw.GetAsync(SourceRegistry.GiscoCensusGrid.Id, url, ct);
        using var zip = ZipFile.OpenRead(file.Path);
        var entry = zip.Entries.FirstOrDefault(e => e.Name == name)
            ?? throw new InvalidDataException($"{url} holds no {name}; the distribution changed.");
        using var reader = new StreamReader(entry.Open());
        var (cells, rows) = Read(reader, issues);
        return new CensusGrid(cells, file, rows);
    }

    /// <summary>Reads the total-population rows; other variables are counted and skipped. Problems go to <paramref name="issues"/>.</summary>
    public static (List<GridCell> Cells, int Rows) Read(TextReader reader, IssueLog issues)
    {
        var header = (reader.ReadLine() ?? throw new InvalidDataException("The census grid file is empty.")).TrimStart('﻿').Split(',');
        var column = header.Select((name, i) => (name, i)).ToDictionary(p => p.name, p => p.i, StringComparer.Ordinal);
        var missing = Required.Where(c => !column.ContainsKey(c)).ToList();
        if (missing.Count > 0)
        {
            throw new InvalidDataException($"The census grid file lacks the columns {string.Join(", ", missing)}.");
        }

        var cells = new List<GridCell>();
        var seen = new HashSet<(long, long)>();
        int rows = 0, notFinal = 0, withheld = 0, inconsistent = 0;
        var periods = new SortedSet<string>(StringComparer.Ordinal);
        string? line;
        while ((line = reader.ReadLine()) is not null)
        {
            if (line.Length == 0)
            {
                continue;
            }

            rows++;
            var f = line.Split(',');
            if (f.Length != header.Length)
            {
                throw new InvalidDataException($"Census grid row {rows} has {f.Length} fields, not {header.Length}: the file needs a quoting-aware reader now.");
            }

            if (f[column["STAT"]] != "T")
            {
                continue;
            }

            var match = CellId().Match(f[column["SPATIAL"]]);
            if (!match.Success)
            {
                throw new InvalidDataException($"Unexpected census grid cell id '{f[column["SPATIAL"]]}' (row {rows}).");
            }

            var easting = long.Parse(match.Groups["e"].Value, CultureInfo.InvariantCulture);
            var northing = long.Parse(match.Groups["n"].Value, CultureInfo.InvariantCulture);
            if (!seen.Add((easting, northing)))
            {
                throw new InvalidDataException($"Census grid cell {f[column["SPATIAL"]]} is listed twice.");
            }

            periods.Add(f[column["TIME_PERIOD"]]);
            if (f[column["STATUS"]] != "final")
            {
                notFinal++;
            }

            var value = f[column["OBS_VALUE"]];
            if (value.Length == 0 || f[column["SPECIAL_VALUE"]].Length > 0
                || !int.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out var population))
            {
                withheld++;
                continue;
            }

            if ((population > 0) != (f[column["POPULATED"]] == "1"))
            {
                inconsistent++;
            }

            cells.Add(new GridCell(easting, northing, population));
        }

        if (periods.Count != 1 || periods.Min != "2021")
        {
            throw new InvalidDataException($"The census grid file holds the periods {string.Join(", ", periods)}, not 2021 only.");
        }

        if (notFinal > 0)
        {
            issues.Warning(IssueCodes.SourceSchemaChanged, $"{notFinal} census grid cells are not marked final.");
        }

        if (withheld > 0)
        {
            issues.Warning(IssueCodes.ValueInvalid, $"{withheld} census grid cells have no total population (withheld or not available); they are left out.");
        }

        if (inconsistent > 0)
        {
            issues.Info(IssueCodes.ValueInvalid, $"{inconsistent} census grid cells have a population that disagrees with their POPULATED flag; the population is used.");
        }

        return (cells, rows);
    }

    [GeneratedRegex(@"^RO_CRS3035RES1000mN(?<n>\d+)E(?<e>\d+)$")]
    private static partial Regex CellId();
}
