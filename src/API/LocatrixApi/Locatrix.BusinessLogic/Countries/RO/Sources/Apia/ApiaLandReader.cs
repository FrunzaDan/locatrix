using System.Globalization;
using Locatrix.BusinessLogic.Core.Formats.Shapefile;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
namespace Locatrix.BusinessLogic.Countries.RO.Sources.Apia;

/// <summary>The three attribute columns an APIA LPIS layer is reduced by: the place code, the land-use code, the area (ha).</summary>
public sealed record ApiaLayout(string SirutaColumn, string UseColumn, string AreaColumn);

/// <summary>Area and rows of one land-use code (or one rejected SIRUTA value).</summary>
public sealed record ApiaTally(long Rows, double Hectares);

/// <summary>
/// One APIA layer reduced to sums (ADR-0049): hectares per SIRUTA code as the file writes it and per land-use code as
/// APIA names it (TA, PP, CP, …), the national tally per use code, and the rows that could not be summed: rows without a
/// numeric SIRUTA (by raw value, with their area) and rows without a readable area (by SIRUTA, counted).
/// </summary>
/// <param name="Sha256">The zip's SHA-256, so the builder knows which of its files this is.</param>
public sealed record ApiaReduction(
    string Sha256,
    string Table,
    long Rows,
    long DeletedRows,
    IReadOnlyDictionary<string, IReadOnlyDictionary<string, double>> HectaresBySiruta,
    IReadOnlyDictionary<string, ApiaTally> Uses,
    IReadOnlyDictionary<string, ApiaTally> NoSiruta,
    IReadOnlyDictionary<string, long> NoArea);

/// <summary>The reductions of every file of one dataset: the reduced cache entry (<see cref="ReducedCache"/>).</summary>
public sealed record ApiaReductions(IReadOnlyList<ApiaReduction> Files);

/// <summary>
/// Reads an APIA LPIS shapefile zip (reference blocks, declared parcels) from its .dbf member alone, never the geometry,
/// and sums the area per SIRUTA code and land-use code (ADR-0049). Pure and public for tests; the builder matches the codes.
/// </summary>
public static class ApiaLandReader
{
    /// <summary>The value written for a blank land-use code.</summary>
    public const string BlankUse = "(blank)";

    /// <summary>The files whose code decides a reduction: this reader and the attribute table reader.</summary>
    public static readonly IReadOnlyList<string> CodePaths =
    [
        "Locatrix.BusinessLogic/Countries/RO/Sources/Apia/ApiaLandReader.cs",
        "Locatrix.BusinessLogic/Core/Formats/Shapefile/DbfTable.cs",
    ];

    /// <summary>Reduces a zip (seekable stream) by <paramref name="layout"/>.</summary>
    public static ApiaReduction ReduceZip(Stream zip, ApiaLayout layout, string sha256)
    {
        using var table = DbfTable.OpenZip(zip);
        return Reduce(table, layout, sha256);
    }

    /// <summary>Reduces an open attribute table by <paramref name="layout"/>, reading each row once.</summary>
    public static ApiaReduction Reduce(DbfTable table, ApiaLayout layout, string sha256)
    {
        ArgumentNullException.ThrowIfNull(table);
        ArgumentNullException.ThrowIfNull(layout);
        var bySiruta = new Dictionary<string, Dictionary<string, double>>(StringComparer.Ordinal);
        var uses = new Dictionary<string, (long Rows, double Hectares)>(StringComparer.Ordinal);
        var noSiruta = new Dictionary<string, (long Rows, double Hectares)>(StringComparer.Ordinal);
        var noArea = new Dictionary<string, long>(StringComparer.Ordinal);
        long rows = 0;
        foreach (var row in table.Rows([layout.SirutaColumn, layout.UseColumn, layout.AreaColumn]))
        {
            rows++;
            var use = row[1] ?? BlankUse;
            var siruta = Siruta(row[0]);
            if (!Numbers.TryParseFinite(row[2], out var hectares) || hectares < 0)
            {
                var at = siruta ?? row[0] ?? BlankUse;
                noArea[at] = noArea.GetValueOrDefault(at) + 1;
                continue;
            }

            var tally = uses.GetValueOrDefault(use);
            uses[use] = (tally.Rows + 1, tally.Hectares + hectares);
            if (siruta is null)
            {
                var raw = row[0] ?? BlankUse;
                var rejected = noSiruta.GetValueOrDefault(raw);
                noSiruta[raw] = (rejected.Rows + 1, rejected.Hectares + hectares);
                continue;
            }

            if (!bySiruta.TryGetValue(siruta, out var place))
            {
                place = new Dictionary<string, double>(StringComparer.Ordinal);
                bySiruta[siruta] = place;
            }

            place[use] = place.GetValueOrDefault(use) + hectares;
        }

        return new ApiaReduction(
            sha256, table.Name, rows, table.DeletedRows,
            bySiruta.ToDictionary(p => p.Key, p => (IReadOnlyDictionary<string, double>)p.Value, StringComparer.Ordinal),
            uses.ToDictionary(p => p.Key, p => new ApiaTally(p.Value.Rows, p.Value.Hectares), StringComparer.Ordinal),
            noSiruta.ToDictionary(p => p.Key, p => new ApiaTally(p.Value.Rows, p.Value.Hectares), StringComparer.Ordinal),
            noArea);
    }

    /// <summary>A SIRUTA code as digits without leading zeros ("065011" → "65011"); null when the value is no positive whole number.</summary>
    public static string? Siruta(string? value)
    {
        var text = value?.Trim() ?? "";
        if (text.EndsWith(".0", StringComparison.Ordinal))
        {
            text = text[..^2];
        }

        return text.Length is > 0 and <= 9 && text.All(char.IsAsciiDigit) && long.Parse(text, CultureInfo.InvariantCulture) is > 0 and var code
            ? code.ToString(CultureInfo.InvariantCulture)
            : null;
    }
}
