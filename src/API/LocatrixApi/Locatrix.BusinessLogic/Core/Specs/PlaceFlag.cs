namespace Locatrix.BusinessLogic.Core.Specs;

/// <summary>
/// What the source says in its notes about the values of some places in some years only (Bucharest's public transport
/// vehicles include Ilfov's in 2000–2016), declared in a spec file (<c>placeFlags</c>). The values are unchanged; each
/// carries the flag <see cref="Code"/> with its <see cref="Label"/>, so it is read with the caution where it is shown.
/// </summary>
public sealed record PlaceFlag(IReadOnlyList<string> Places, IReadOnlyList<YearSpan> Years, string Code, string Label);

/// <summary>Years from <see cref="From"/> to <see cref="To"/>, both included.</summary>
public sealed record YearSpan(int From, int To)
{
    public bool Has(int year) => year >= From && year <= To;
}
