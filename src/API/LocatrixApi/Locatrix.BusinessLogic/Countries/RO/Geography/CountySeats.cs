using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Geography;

/// <summary>
/// The capital and the seat of each county, as SIRUTA's type column (<c>TIP</c>) names them. INS's legend
/// ("Legenda SIRUTA.xml" beside the register on data.gov.ro; Documentation/Research/02-geography.md): 1 is a municipality
/// that is a county seat, 5 a town that is one, and 9 at the level of the municipalities is Bucharest. The register names no
/// seat in Ilfov, whose county council sits in Bucharest: such a county is in <see cref="WithoutSeat"/>, never given one.
/// </summary>
/// <param name="Capital">The id of Bucharest's UAT.</param>
/// <param name="ByCounty">County id → the id of its seat's UAT.</param>
/// <param name="WithoutSeat">The ids of the counties the register names no seat for, the capital's own left out.</param>
public sealed record CountySeats(string Capital, IReadOnlyDictionary<string, string> ByCounty, IReadOnlyList<string> WithoutSeat)
{
    /// <summary>The county seats of the register: 41 counties, Ilfov without one. Any other count means that it changed.</summary>
    public const int ExpectedSeats = 40;

    private const int CountySeatMunicipality = 1;
    private const int CountySeatTown = 5;
    private const int Bucharest = 9;

    /// <summary>
    /// Reads the seats of <paramref name="geography"/>'s counties. Throws unless there is one capital, no county has two
    /// seats and there are <paramref name="expectedSeats"/> of them.
    /// </summary>
    public static CountySeats FromSiruta(IReadOnlyList<SirutaRecord> records, GeographyReference geography, int expectedSeats = ExpectedSeats)
    {
        ArgumentNullException.ThrowIfNull(records);
        ArgumentNullException.ThrowIfNull(geography);
        var uats = records.Where(r => r.Level == 2).ToList();
        if (uats.Where(r => r.Type == Bucharest).ToList() is not [var capital])
        {
            throw new InvalidDataException($"SIRUTA has {uats.Count(r => r.Type == Bucharest)} municipalities of type {Bucharest} (Bucharest), not 1.");
        }

        var capitalCounty = CountyOf(capital, geography);
        var byCounty = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var seat in uats.Where(r => r.Type is CountySeatMunicipality or CountySeatTown))
        {
            var county = CountyOf(seat, geography);
            if (county == capitalCounty || !byCounty.TryAdd(county, SirutaRegister.UatId(seat.Siruta)))
            {
                throw new InvalidDataException($"SIRUTA names more than one seat in {county}: {seat.Siruta} {seat.Name} is not the first.");
            }
        }

        if (byCounty.Count != expectedSeats)
        {
            throw new InvalidDataException($"SIRUTA names {byCounty.Count} county seats, not {expectedSeats}: its types or the counties changed.");
        }

        return new CountySeats(SirutaRegister.UatId(capital.Siruta), byCounty,
            [.. geography.AtLevel(GeoLevels.Nuts3).Select(c => c.Id).Where(id => id != capitalCounty && !byCounty.ContainsKey(id)).Order(StringComparer.Ordinal)]);
    }

    /// <summary>Reads the SIRUTA file <paramref name="geography"/> was loaded from, as <see cref="UatLocalities.LoadAsync"/> does.</summary>
    public static async Task<CountySeats> LoadAsync(IRawStore raw, GeographyReference geography, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        ArgumentNullException.ThrowIfNull(geography);
        var file = await raw.GetAsync("data-gov-ro", geography.SourceUrl, ct);
        return FromSiruta(SirutaRegister.Parse(file.ReadAllBytes()), geography);
    }

    private static string CountyOf(SirutaRecord uat, GeographyReference geography) =>
        geography.Matcher.ById(SirutaRegister.UatId(uat.Siruta))?.ParentId
        ?? throw new InvalidDataException($"The SIRUTA municipality {uat.Siruta} {uat.Name} is in no county of the geography.");
}
