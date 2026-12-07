namespace Locatrix.BusinessLogic.Core.Specs;

/// <summary>
/// A break between <see cref="Year"/> − 1 and <see cref="Year"/> that the source states in its notes, declared in a spec
/// file (<c>seriesBreaks</c>). A source without status codes for it (for example Romania's INS TEMPO) gets Locatrix's own flag (<see cref="Code"/>,
/// <see cref="Label"/>; catalog <c>seriesBreak: true</c>, ADR-0009 amendment), set on every value of the first year of the
/// new series, as Eurostat sets its <c>b</c>.
/// </summary>
public sealed record SeriesBreak(int Year, string Code, string Label);
