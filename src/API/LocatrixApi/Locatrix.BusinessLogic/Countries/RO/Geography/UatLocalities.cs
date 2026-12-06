using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Geography;
/// <summary>
/// SIRUTA's localities (level 3: villages, a town's or city's localities, Bucharest's sectors) by county and name key →
/// the UATs they belong to, for rolling a locality named by a source up to its UAT. Localities are never published.
/// </summary>
public sealed class UatLocalities
{
    private readonly Dictionary<(string County, string Key), List<string>> _uatIds = [];

    private UatLocalities()
    {
    }

    /// <summary>The number of localities indexed.</summary>
    public int Count { get; private set; }

    /// <summary>The index of the SIRUTA rows of <paramref name="geography"/>'s UATs (each locality's parent is its UAT).</summary>
    public static UatLocalities FromSiruta(IReadOnlyList<SirutaRecord> records, GeographyReference geography)
    {
        ArgumentNullException.ThrowIfNull(records);
        ArgumentNullException.ThrowIfNull(geography);
        var index = new UatLocalities();
        foreach (var r in records.Where(r => r.Level == 3))
        {
            if (geography.Matcher.ByLocalCode(r.ParentSiruta) is not { Level: GeoLevels.Lau, ParentId: { } county } uat)
            {
                continue;
            }

            index.Count++;
            index.Add(county, NameNormalizer.KeyWithoutPrefix(r.Name), uat.Id);
            index.Add(county, LooseKeyOf(r.Name), uat.Id);
        }

        return index;
    }

    /// <summary>
    /// Reads the SIRUTA file the geography was loaded from (<see cref="GeographyReference.SourceUrl"/>, from the raw cache
    /// the geography step filled) and indexes its localities, as <see cref="RomanianGeographyLoader"/> reads its UATs.
    /// </summary>
    public static async Task<UatLocalities> LoadAsync(IRawStore raw, GeographyReference geography, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        ArgumentNullException.ThrowIfNull(geography);
        var file = await raw.GetAsync("data-gov-ro", geography.SourceUrl, ct);
        return FromSiruta(SirutaRegister.Parse(file.ReadAllBytes()), geography);
    }

    /// <summary>The ids of the UATs of <paramref name="county"/> with a locality of that key, each once.</summary>
    public IReadOnlyList<string> UatsWithLocality(string county, string key) =>
        _uatIds.GetValueOrDefault((county, key))?.Distinct(StringComparer.Ordinal).ToList() ?? [];

    /// <summary>The ids of the UATs of <paramref name="county"/> with a locality whose key ends with <paramref name="suffix"/>.</summary>
    public IReadOnlyList<string> UatsWithLocalityEnding(string county, string suffix) =>
        _uatIds.Where(p => p.Key.County == county && p.Key.Key.EndsWith(" " + suffix, StringComparison.Ordinal))
            .SelectMany(p => p.Value).Distinct(StringComparer.Ordinal).ToList();

    private static string LooseKeyOf(string name) => UatNameMatcher.LooseKey(name);

    private void Add(string county, string key, string uatId)
    {
        if (key.Length == 0)
        {
            return;
        }

        if (!_uatIds.TryGetValue((county, key), out var list))
        {
            _uatIds[(county, key)] = list = [];
        }

        list.Add(uatId);
    }
}
