using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Core.Countries;

/// <summary>
/// Country-scoped ids (ADR-0063): every dataset and overlay id starts with its country's code in lower case and a dash
/// (<c>ro-earthquakes</c>). A generic module (OSM, USGS, NASA FIRMS, Wikidata, GISCO) builds its ids from the pack it
/// serves, never from a literal country.
/// </summary>
public static class CountryIds
{
    /// <summary>"RO" → "ro-".</summary>
    public static string Prefix(string countryCode)
    {
        ArgumentException.ThrowIfNullOrEmpty(countryCode);
        return countryCode.ToLowerInvariant() + "-";
    }

    /// <summary>("RO", "earthquakes") → "ro-earthquakes".</summary>
    public static string Of(string countryCode, string localId)
    {
        ArgumentException.ThrowIfNullOrEmpty(localId);
        return Prefix(countryCode) + localId;
    }

    /// <summary>Whether <paramref name="id"/> is a country-scoped id of <paramref name="countryCode"/> (its prefix and more).</summary>
    public static bool BelongsTo(string id, string countryCode)
    {
        ArgumentNullException.ThrowIfNull(id);
        var prefix = Prefix(countryCode);
        return id.Length > prefix.Length && id.StartsWith(prefix, StringComparison.Ordinal);
    }

    /// <summary>
    /// The code of the first registered country pack: the country a generic builder serves (builders that are not
    /// <see cref="ICountrySpecific"/> run against the first pack). For a module's DI factory; throws without a pack.
    /// </summary>
    public static string DefaultCountry(IServiceProvider services) =>
        services.GetServices<ICountryPack>().FirstOrDefault()?.Code
        ?? throw new InvalidOperationException("No country pack is registered: a generic builder cannot name its ids.");
}
