namespace Locatrix.BusinessLogic.Core.Countries;

/// <summary>
/// What the twins step (ADR-0066) compares the places of one level by, named by the country pack
/// (<see cref="ICountryPack.TwinBasis"/>): population, density, the wealth control and at most a few more published,
/// observed, non-sensitive indicators, each at its period nearest <paramref name="StartYear"/>. A Core record, so a pack
/// names its basis without using the <c>Products/Twins</c> module that reads it.
/// </summary>
/// <param name="Level">The level id.</param>
/// <param name="StartYear">The year the places are compared at.</param>
/// <param name="ToleranceYears">How far from the start year a basis indicator's period may be (0: that year only).</param>
/// <param name="Indicators">The basis, in the order published.</param>
public sealed record TwinBasisLevel(string Level, int StartYear, int ToleranceYears, IReadOnlyList<IndicatorRef> Indicators);
