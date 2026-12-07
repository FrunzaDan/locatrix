namespace Locatrix.BusinessLogic.Core.Countries;

/// <summary>
/// A control the links step tests each link against at a level (ADR-0058), named by the country pack
/// (<see cref="ICountryPack.LinkControls"/>): "size" (population density) or "wealth" (a value per inhabitant). A Core
/// record, so a pack names its controls without using the <c>Products/Links</c> module that reads them.
/// </summary>
/// <param name="Id">The control's key in <c>links.json</c> ("size", "wealth").</param>
/// <param name="Level">The level it applies at; null for every level where the indicator has values.</param>
public sealed record LinkControlRef(string Id, string? Level, IndicatorRef Indicator);
