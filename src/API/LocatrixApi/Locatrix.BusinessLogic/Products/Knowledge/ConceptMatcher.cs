using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.Knowledge;

/// <summary>An indicator of the catalog; written <c>dataset/indicator</c>.</summary>
public readonly record struct IndicatorKey(string DatasetId, string IndicatorId)
{
    public override string ToString() => $"{DatasetId}/{IndicatorId}";
}

/// <summary>Which concept each indicator is in.</summary>
/// <param name="Of">Indicator → concept id.</param>
/// <param name="Inherited">How many of them got it from what they are made of, not from a pattern.</param>
/// <param name="Unmatched">Patterns that match no published indicator, with their concept.</param>
/// <param name="Ambiguous">Indicators two concepts name equally closely; the first concept has them.</param>
public sealed record ConceptMatch(
    IReadOnlyDictionary<IndicatorKey, string> Of,
    int Inherited,
    IReadOnlyList<(string Concept, ConceptPattern Pattern)> Unmatched,
    IReadOnlyList<(IndicatorKey Indicator, string First, string Second)> Ambiguous);

/// <summary>
/// Puts every indicator in a concept (ADR-0100). The closest pattern decides; an indicator no pattern names takes the
/// concept of what it is made of: a ratio that of the count it divides, a part that of its whole. So a new rate of a
/// known count, or a new breakdown of a known total, is connected without an edit.
/// </summary>
public static class ConceptMatcher
{
    public static ConceptMatch Match(
        IReadOnlyList<ConceptEntry> concepts, IReadOnlyList<DatasetInfo> datasets, IReadOnlyList<RatioDatasetSpec> ratios)
    {
        ArgumentNullException.ThrowIfNull(concepts);
        ArgumentNullException.ThrowIfNull(datasets);
        ArgumentNullException.ThrowIfNull(ratios);
        var of = new Dictionary<IndicatorKey, string>();
        var used = new HashSet<(string, ConceptPattern)>();
        var ambiguous = new List<(IndicatorKey, string, string)>();
        var indicators = datasets.SelectMany(d => d.Indicators.Select(i => (Key: new IndicatorKey(d.Id, i.Id), i.PartOf))).ToList();
        foreach (var (key, _) in indicators)
        {
            (string Concept, (int, int) Closeness)? best = null;
            foreach (var concept in concepts)
            {
                foreach (var pattern in concept.Patterns.Where(p => p.Matches(key.DatasetId, key.IndicatorId)))
                {
                    used.Add((concept.Id, pattern));
                    var order = best is { } b ? pattern.Closeness.CompareTo(b.Closeness) : 1;
                    if (order > 0)
                    {
                        best = (concept.Id, pattern.Closeness);
                        ambiguous.RemoveAll(a => a.Item1 == key);
                    }
                    else if (order == 0 && best!.Value.Concept != concept.Id)
                    {
                        ambiguous.Add((key, best.Value.Concept, concept.Id));
                    }
                }
            }

            if (best is { } found)
            {
                of[key] = found.Concept;
            }
        }

        var inherited = Inherit(of, indicators, ratios);
        var unmatched = concepts.SelectMany(c => c.Patterns.Where(p => !used.Contains((c.Id, p))).Select(p => (c.Id, p))).ToList();
        return new ConceptMatch(of, inherited, unmatched, ambiguous);
    }

    private static int Inherit(
        Dictionary<IndicatorKey, string> of, List<(IndicatorKey Key, string? PartOf)> indicators, IReadOnlyList<RatioDatasetSpec> ratios)
    {
        var counted = ratios
            .SelectMany(s => s.Ratios.Select(r => (Key: new IndicatorKey(s.Id, r.Indicator.Id), r.Numerator)))
            .Where(r => r.Numerator.Terms.Count > 0)
            .ToDictionary(r => r.Key, r => new IndicatorKey(r.Numerator.Terms[0].Input.DatasetId, r.Numerator.Terms[0].Input.IndicatorId));
        var inherited = 0;
        bool changed;
        do
        {
            changed = false;
            foreach (var (key, partOf) in indicators.Where(i => !of.ContainsKey(i.Key)))
            {
                var parents = new List<IndicatorKey>();
                if (counted.TryGetValue(key, out var numerator))
                {
                    parents.Add(numerator);
                }

                if (partOf is not null)
                {
                    parents.Add(new IndicatorKey(key.DatasetId, partOf));
                }

                if (parents.Select(p => of.GetValueOrDefault(p)).FirstOrDefault(c => c is not null) is { } concept)
                {
                    of[key] = concept;
                    inherited++;
                    changed = true;
                }
            }
        }
        while (changed); // A part of a ratio of a part: each pass goes one step further, and every pass adds or stops.

        return inherited;
    }
}
