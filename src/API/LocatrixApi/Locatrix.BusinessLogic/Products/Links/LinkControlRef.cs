using Locatrix.BusinessLogic.Core.Countries;
namespace Locatrix.BusinessLogic.Products.Links;

/// <summary>
/// A control the links step tests each link against at a level (ADR-0058), named by the country pack
/// (<see cref="ICountryPack.LinkControls"/>): "size" (population density) or "wealth" (a value per inhabitant).
/// </summary>
/// <param name="Id">The control's key in <c>links.json</c> ("size", "wealth").</param>
/// <param name="Level">The level it applies at; null for every level where the indicator has values.</param>
public sealed record LinkControlRef(string Id, string? Level, IndicatorRef Indicator);
