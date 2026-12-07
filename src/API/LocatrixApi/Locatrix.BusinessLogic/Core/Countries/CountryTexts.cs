namespace Locatrix.BusinessLogic.Core.Countries;

/// <summary>
/// A country's register of historic monuments that Wikidata holds as a property (<see cref="ICountryPack.HeritageRegister"/>,
/// for example Romania's list of historic monuments, LMI, property P1770), with the texts the monuments layer publishes.
/// </summary>
/// <param name="WikidataProperty">The Wikidata property of the register's code ("P1770").</param>
/// <param name="LabelLanguage">The language of the items' own labels, preferred to English ("ro").</param>
/// <param name="CodeKey">The layer's property that holds an item's codes ("lmi").</param>
/// <param name="CodeLabel">That property's label ("LMI code").</param>
/// <param name="WithCode">The words after "Wikidata items with" in the texts ("an LMI code").</param>
/// <param name="Title">The layer's title.</param>
/// <param name="Description">The layer's description.</param>
/// <param name="CodeNote">The note that says what the code is.</param>
public sealed record HeritageRegister(
    string WikidataProperty,
    string LabelLanguage,
    string CodeKey,
    string CodeLabel,
    string WithCode,
    string Title,
    string Description,
    string CodeNote);

/// <summary>Published words made from a country pack's members, for generic modules.</summary>
public static class CountryTexts
{
    /// <summary>
    /// The pack's <see cref="ICountryPack.CensusGridNeighbours"/> as words: "Bulgaria or Hungary" (with
    /// <paramref name="conjunction"/> "or"), "A, B and C"; "neighbouring countries" when it names none.
    /// </summary>
    public static string Neighbours(ICountryPack pack, string conjunction)
    {
        ArgumentNullException.ThrowIfNull(pack);
        ArgumentException.ThrowIfNullOrEmpty(conjunction);
        var names = pack.CensusGridNeighbours;
        return names.Count switch
        {
            0 => "neighbouring countries",
            1 => names[0],
            _ => $"{string.Join(", ", names.Take(names.Count - 1))} {conjunction} {names[^1]}",
        };
    }

    /// <summary>
    /// The pack's heritage register; throws when it has none (the Wikidata monuments layer cannot be built for it).
    /// </summary>
    public static HeritageRegister HeritageRegisterOf(ICountryPack pack)
    {
        ArgumentNullException.ThrowIfNull(pack);
        return pack.HeritageRegister
            ?? throw new InvalidDataException($"{pack.Name} has no register of historic monuments on Wikidata.");
    }
}
