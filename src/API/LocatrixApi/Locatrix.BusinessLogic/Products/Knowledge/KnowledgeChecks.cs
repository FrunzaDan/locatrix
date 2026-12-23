using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Products.Content;
using Locatrix.BusinessLogic.Products.Links;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.Knowledge;

/// <summary>
/// What of a country's knowledge may be published (ADR-0100): an entry with a problem is left out and reported by name,
/// a relation needs two published indicators that may be shown together (<see cref="IndicatorPairs.IsForbidden"/>).
/// </summary>
internal sealed partial class KnowledgeChecks
{
    private readonly ContentCatalog _catalog;
    private readonly IssueLog _issues;
    private readonly Dictionary<string, IndicatorDefinition> _indicators;

    public KnowledgeChecks(string countryCode, IReadOnlyList<DatasetInfo> datasets, IReadOnlyList<string> languages, IssueLog issues)
    {
        _catalog = new ContentCatalog(countryCode, [], datasets, languages);
        _issues = issues;
        _indicators = datasets.SelectMany(d => d.Indicators.Select(i => (Key: $"{d.Id}/{i.Id}", Indicator: i)))
            .ToDictionary(x => x.Key, x => x.Indicator, StringComparer.Ordinal);
    }

    /// <summary>The concepts whose id and texts hold.</summary>
    public IReadOnlyList<ConceptEntry> Concepts(IReadOnlyList<ConceptEntry> entries, string path)
    {
        var seen = new HashSet<string>(StringComparer.Ordinal);
        return [.. entries.Where(e => Passes(path, $"concept '{e.Id}'",
        [
            .. IdProblems(e.Id, seen),
            .. ContentChecks.TextProblems("name", e.Name, _catalog),
            .. ContentChecks.TextProblems("description", e.Description, _catalog),
            .. e.Lead.Count == 0 ? ["it needs a leading indicator"] : Array.Empty<string>(),
        ]))];
    }

    /// <summary>
    /// The concepts as published: each with its indicators, one that reached none left out. A concept may not hold two
    /// indicators that may not be shown together.
    /// </summary>
    public IReadOnlyList<KnowledgeConcept> Published(IReadOnlyList<ConceptEntry> entries, ConceptMatch match)
    {
        foreach (var (concept, pattern) in match.Unmatched)
        {
            _issues.Warning(KnowledgeStep.PatternCode, $"Concept '{concept}': the pattern {pattern} matches no published indicator.", concept);
        }

        foreach (var (indicator, first, second) in match.Ambiguous)
        {
            _issues.Warning(KnowledgeStep.PatternCode, $"{indicator} is named equally closely by the concepts '{first}' and '{second}': it is in '{first}'.", first);
        }

        var members = match.Of.GroupBy(m => m.Value, m => m.Key).ToDictionary(g => g.Key, g => g.ToList(), StringComparer.Ordinal);
        var published = new List<KnowledgeConcept>();
        foreach (var entry in entries)
        {
            if (!members.TryGetValue(entry.Id, out var own))
            {
                _issues.Warning(KnowledgeStep.PatternCode, $"Concept '{entry.Id}' holds no published indicator: it is left out.", entry.Id);
                continue;
            }

            var sensitivities = own.Select(k => _indicators[k.ToString()].Sensitivity).Distinct(StringComparer.Ordinal).ToList();
            if (sensitivities.Any(a => sensitivities.Any(b => IndicatorPairs.IsForbidden(a, b))))
            {
                _issues.Error(KnowledgeStep.InvalidCode, $"Concept '{entry.Id}' is left out: it holds indicators that may not be shown together (ADR-0048).", entry.Id);
                continue;
            }

            var lead = entry.Lead.SelectMany(p => own.Where(k => p.Matches(k.DatasetId, k.IndicatorId)).Select(k => k.ToString()).Order(StringComparer.Ordinal))
                .Distinct(StringComparer.Ordinal).ToList();
            published.Add(new KnowledgeConcept(entry.Id, entry.Name, entry.Description, lead, [.. own.Select(k => k.ToString()).Order(StringComparer.Ordinal)]));
        }

        return published;
    }

    /// <summary>The themes whose texts hold; a step on a concept that is not published is left out, a theme without steps too.</summary>
    public IReadOnlyList<KnowledgeTheme> Themes(IReadOnlyList<KnowledgeTheme> entries, IReadOnlyList<KnowledgeConcept> concepts, string path)
    {
        var known = concepts.Select(c => c.Id).ToHashSet(StringComparer.Ordinal);
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var themes = new List<KnowledgeTheme>();
        foreach (var theme in entries)
        {
            var steps = theme.Steps.Where((s, i) => Passes(path, $"theme '{theme.Id}', step {i + 1}",
            [
                .. known.Contains(s.Concept) ? Array.Empty<string>() : [$"'{s.Concept}' is not a published concept"],
                .. ContentChecks.TextProblems("ask", s.Ask, _catalog),
                .. s.None is { } none ? ContentChecks.TextProblems("none", none, _catalog) : [],
            ])).ToList();
            if (Passes(path, $"theme '{theme.Id}'",
            [
                .. IdProblems(theme.Id, seen),
                .. IconRegex().IsMatch(theme.Icon) ? Array.Empty<string>() : [$"icon '{theme.Icon}' is not a name"],
                .. ContentChecks.TextProblems("title", theme.Title, _catalog),
                .. ContentChecks.TextProblems("question", theme.Question, _catalog),
                .. steps.Count == 0 ? ["it has no step"] : Array.Empty<string>(),
            ]))
            {
                themes.Add(theme with { Steps = steps });
            }
        }

        return themes;
    }

    /// <summary>A source's relations that may be published, each once, sorted; the rest counted per reason.</summary>
    public KnowledgeRelationGroup Relations(RelationSource source, RelationInputs inputs, ref int read)
    {
        var kept = new HashSet<KnowledgeRelation>();
        int unpublished = 0, forbidden = 0, itself = 0;
        foreach (var relation in source.Read(inputs))
        {
            read++;
            if (relation.From == relation.To)
            {
                itself++;
            }
            else if (!_indicators.TryGetValue(relation.From, out var from) || !_indicators.TryGetValue(relation.To, out var to))
            {
                unpublished++;
            }
            else if (IndicatorPairs.IsForbidden(from.Sensitivity, to.Sensitivity))
            {
                forbidden++;
            }
            else
            {
                kept.Add(relation);
            }
        }

        if (unpublished + forbidden + itself > 0)
        {
            _issues.Info(KnowledgeStep.LeftOutCode,
                $"{inputs.CountryCode}, {source.Kind}: left out {unpublished} naming an unpublished indicator, {forbidden} that may not be shown together, {itself} of an indicator with itself.",
                inputs.CountryCode);
        }

        return new KnowledgeRelationGroup(source.Kind,
        [
            .. kept.OrderBy(r => r.From, StringComparer.Ordinal).ThenBy(r => r.To, StringComparer.Ordinal).ThenBy(r => r.Level, StringComparer.Ordinal)
                .ThenBy(r => r.FromPeriod, StringComparer.Ordinal).ThenBy(r => r.ToPeriod, StringComparer.Ordinal).ThenBy(r => r.Ref, StringComparer.Ordinal),
        ]);
    }

    private static IEnumerable<string> IdProblems(string id, HashSet<string> seen)
    {
        if (!ContentChecks.IsId(id))
        {
            yield return "its id must be lower-case words joined by '-'";
        }

        if (!seen.Add(id))
        {
            yield return "its id is listed twice";
        }
    }

    private bool Passes(string path, string entry, IReadOnlyList<string> problems)
    {
        if (problems.Count > 0)
        {
            _issues.Error(KnowledgeStep.InvalidCode, $"Content file {path}: {entry} is left out: {string.Join("; ", problems)}.");
        }

        return problems.Count == 0;
    }

    [GeneratedRegex("^[a-z][a-z0-9_]*$")]
    private static partial Regex IconRegex();
}
