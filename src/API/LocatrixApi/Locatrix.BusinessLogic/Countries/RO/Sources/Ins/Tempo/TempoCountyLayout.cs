using Locatrix.BusinessLogic.Core.Text;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;

/// <summary>The dimensions of a "by [category,] county" matrix (<see cref="CountyLayout"/>).</summary>
public sealed partial class TempoCountyBuilder
{
    /// <summary>An indicator's own fixed options as one comparable string ("" when it has none).</summary>
    public static string FixedKey(IReadOnlyDictionary<string, string>? own) =>
        own is null ? "" : string.Join("|", own.OrderBy(kv => kv.Key, StringComparer.Ordinal).Select(kv => $"{kv.Key}={kv.Value}"));

    /// <summary>The file's fixed options, with an indicator's own replacing the file's for the same dimension.</summary>
    public static IReadOnlyDictionary<string, string>? MergeFixed(IReadOnlyDictionary<string, string>? file, IReadOnlyDictionary<string, string>? own)
    {
        if (own is null || own.Count == 0)
        {
            return file;
        }

        var merged = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (dimension, option) in file ?? new Dictionary<string, string>())
        {
            if (!own.Keys.Any(k => NameNormalizer.Key(k) == NameNormalizer.Key(dimension)))
            {
                merged[dimension] = option;
            }
        }

        foreach (var (dimension, option) in own)
        {
            merged[dimension] = option;
        }

        return merged;
    }

    /// <summary>A pivot row (place, category, period, unit, value) as (category, place, period, unit, value).</summary>
    public static string[] CategoryFirst(string[] row) =>
        row is { Length: 5 } ? [row[1], row[0], row[2], row[3], row[4]] : row;

    /// <summary>
    /// The dimensions of a "by [category,] county" matrix, checked by name: the last three are the places (a label with
    /// "Judete"), the periods ("Ani" or "Perioade"; "Luni" for a matrix of months) and the unit; before them at most one category. The category may also
    /// come right after the places (TFT0522: places, "Sexe", years, unit; <see cref="CategoryAfterPlaces"/>). Dimensions a
    /// spec fixes (<see cref="TempoCountySpec.Fixed"/>, wave 20b: SCL109B's forms of education) are read at that one option
    /// and are not counted above. Any other dimension (a locality dimension: the <c>tempo-locality</c> kind) is a layout
    /// this kind does not read.
    /// </summary>
    public sealed record CountyLayout(TempoDimension? Category, TempoDimension Places, TempoDimension Years, TempoDimension Unit, bool CategoryAfterPlaces = false)
    {
        /// <summary>The matrix's dimensions in its own order (the order of a query and of a pivot row).</summary>
        public IReadOnlyList<TempoDimension> Dimensions { get; init; } = [];

        /// <summary>Position in <see cref="Dimensions"/> → the one option id read there.</summary>
        public IReadOnlyDictionary<int, int> FixedOptions { get; init; } = new Dictionary<int, int>();

        /// <summary>Positions in <see cref="Dimensions"/> of the category (-1: none), the places, the years and the unit.</summary>
        public (int Category, int Places, int Years, int Unit) Positions { get; init; } = (-1, -1, -1, -1);

        public static CountyLayout Of(string code, TempoMatrix matrix, bool hasCategory, IReadOnlyDictionary<string, string>? fixedOptions = null, bool months = false)
        {
            ArgumentNullException.ThrowIfNull(matrix);
            var all = matrix.Dimensions;
            var fixedAt = new Dictionary<int, int>();
            foreach (var (label, option) in fixedOptions ?? new Dictionary<string, string>())
            {
                var index = Enumerable.Range(0, all.Count).FirstOrDefault(i => NameNormalizer.Key(all[i].Label) == NameNormalizer.Key(label), -1);
                if (index < 0)
                {
                    throw new InvalidDataException($"{code}: the spec fixes '{label}', which is not a dimension ({string.Join(", ", all.Select(d => d.Label.Trim()))}).");
                }

                fixedAt[index] = all[index].Options.FirstOrDefault(o => NameNormalizer.Key(o.Label) == NameNormalizer.Key(option))?.Id
                                 ?? throw new InvalidDataException($"{code}: option '{option}' not found in '{all[index].Label.Trim()}'.");
            }

            var free = Enumerable.Range(0, all.Count).Where(i => !fixedAt.ContainsKey(i)).ToList();
            var dims = free.Select(i => all[i]).ToList();
            var expected = hasCategory ? 4 : 3;
            static bool IsPlaces(TempoDimension dim) => NameNormalizer.Key(dim.Label).Contains("JUDETE", StringComparison.Ordinal);
            static bool IsLocalities(TempoDimension dim) =>
                NameNormalizer.Key(dim.Label) is var key && (key.StartsWith("LOCALITATI", StringComparison.Ordinal) || key.StartsWith("MUNICIPII", StringComparison.Ordinal));
            var after = hasCategory && dims.Count == expected && IsPlaces(dims[0]) && !IsPlaces(dims[1]) && !IsLocalities(dims[1]);
            var placesAt = dims.Count != expected ? -1 : after ? 0 : dims.Count - 3;
            if (placesAt < 0 || !IsPlaces(dims[placesAt]))
            {
                throw new InvalidDataException(
                    $"{code}: expected {(hasCategory ? "category, " : "")}counties, years, unit{(fixedAt.Count > 0 ? " besides the fixed dimensions" : "")}; found {string.Join(", ", dims.Select(d => d.Label.Trim()))}.");
            }

            TempoDimension Expect(TempoDimension dim, params string[] keywords) =>
                keywords.Any(k => NameNormalizer.Key(dim.Label).StartsWith(k, StringComparison.Ordinal))
                    ? dim
                    : throw new InvalidDataException($"{code}: dimension '{dim.Label.Trim()}' is not the expected '{keywords[0]}'.");

            var categoryAt = hasCategory ? (after ? 1 : 0) : -1;
            return new CountyLayout(hasCategory ? dims[categoryAt] : null, dims[placesAt], Expect(dims[^2], months ? ["LUNI"] : ["ANI", "PERIOADE"]), Expect(dims[^1], "UM", "UNITATI DE MASURA"), after)
            {
                Dimensions = all,
                FixedOptions = fixedAt,
                Positions = (categoryAt < 0 ? -1 : free[categoryAt], free[placesAt], free[^2], free[^1]),
            };
        }

        /// <summary>A pivot query's selection in the matrix's dimension order: the fixed options, then the ids given.</summary>
        public IReadOnlyList<IReadOnlyList<int>> Selection(IReadOnlyList<int>? categories, IReadOnlyList<int> places, IReadOnlyList<int> years, IReadOnlyList<int> unit) =>
        [
            .. Enumerable.Range(0, Dimensions.Count).Select(i =>
                FixedOptions.TryGetValue(i, out var option) ? [option]
                : i == Positions.Category ? categories ?? throw new ArgumentNullException(nameof(categories))
                : i == Positions.Places ? places
                : i == Positions.Years ? years
                : i == Positions.Unit ? unit
                : throw new InvalidOperationException($"Dimension '{Dimensions[i].Label.Trim()}' has no role.")),
        ];

        /// <summary>
        /// A pivot row (the matrix's dimensions in order, then the value) as (category, place, period, unit, value): "" as
        /// the category of a matrix without one, the fixed dimensions left out. A row of another length is returned empty
        /// (counted as malformed by <see cref="ReadTable"/>).
        /// </summary>
        public string[] PivotRow(string[] row)
        {
            ArgumentNullException.ThrowIfNull(row);
            return row.Length != Dimensions.Count + 1
                ? []
                : [Positions.Category < 0 ? "" : row[Positions.Category], row[Positions.Places], row[Positions.Years], row[Positions.Unit], row[^1]];
        }
    }
}
