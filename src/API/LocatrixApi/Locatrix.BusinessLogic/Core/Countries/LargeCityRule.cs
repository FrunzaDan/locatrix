namespace Locatrix.BusinessLogic.Core.Countries;

/// <summary>
/// What counts as a large city in the dataset of the distance from one (ADR-0146), named by the country pack
/// (<see cref="ICountryPack.LargeCities"/>). The build finds the cities; no code lists them. A Core record, so a pack
/// states its rule without using the <c>Products/CityDistances</c> module that reads it.
/// </summary>
/// <param name="Residents">The population that decides: people who live there, not those registered there.</param>
/// <param name="Period">The period it is read at, a census; also the period the distances are published for.</param>
/// <param name="AtLeast">The fewest residents of a large city.</param>
public sealed record LargeCityRule(IndicatorRef Residents, string Period, int AtLeast);
