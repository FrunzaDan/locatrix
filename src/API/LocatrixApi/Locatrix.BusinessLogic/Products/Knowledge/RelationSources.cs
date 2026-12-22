using Locatrix.BusinessLogic.Products.Content;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.Knowledge;

/// <summary>What the relation sources read: everything of one country the build has already published or declared.</summary>
/// <param name="Links"><c>links.json</c>; null when none is published.</param>
/// <param name="Checks"><c>checks.json</c>; null when none is published.</param>
public sealed record RelationInputs(
    string CountryCode,
    IReadOnlyList<DatasetInfo> Datasets,
    IReadOnlyList<RatioDatasetSpec> Ratios,
    LinksArtifact? Links,
    ChecksArtifact? Checks,
    IReadOnlyList<CorrelationEntry> Examples);

/// <summary>
/// One place relations come from (ADR-0100). A new kind of relation is one more implementation in
/// <see cref="RelationSources.All"/>; the step checks and publishes them all alike.
/// </summary>
/// <param name="Kind">The kind it writes (<see cref="KnowledgeRelationKinds"/>).</param>
/// <param name="Read">Its relations, unchecked: the step drops one that names an unpublished indicator or a forbidden pair.</param>
public sealed record RelationSource(string Kind, Func<RelationInputs, IEnumerable<KnowledgeRelation>> Read);

/// <summary>Every relation source, in the order their groups are published.</summary>
public static class RelationSources
{
    public static IReadOnlyList<RelationSource> All { get; } =
    [
        new(KnowledgeRelationKinds.MadeFrom, i => Operands(i, r => r.Numerator)),
        new(KnowledgeRelationKinds.DividedBy, i => Operands(i, r => r.Denominator)),
        new(KnowledgeRelationKinds.PartOf, Parts),
        new(KnowledgeRelationKinds.SameThing, SameThings),
        new(KnowledgeRelationKinds.GoesWith, Patterns),
        new(KnowledgeRelationKinds.AskedWith, Questions),
    ];

    private static IEnumerable<KnowledgeRelation> Operands(RelationInputs inputs, Func<RatioDefinition, RatioOperand> operand)
    {
        // Only the country's published ratios: a spec of another country, or one whose dataset is not published, makes nothing here.
        var published = inputs.Datasets.Select(d => d.Id).ToHashSet(StringComparer.Ordinal);
        return inputs.Ratios.Where(s => published.Contains(s.Id)).SelectMany(s => s.Ratios.SelectMany(r => operand(r).Terms
            .SelectMany(t => t.Input.Parts.Select(p => new KnowledgeRelation($"{s.Id}/{r.Indicator.Id}", $"{t.Input.DatasetId}/{p}")))));
    }

    private static IEnumerable<KnowledgeRelation> Parts(RelationInputs inputs) =>
        inputs.Datasets.SelectMany(d => d.Indicators.Where(i => i.PartOf is not null).Select(i => new KnowledgeRelation($"{d.Id}/{i.Id}", $"{d.Id}/{i.PartOf}")));

    private static IEnumerable<KnowledgeRelation> SameThings(RelationInputs inputs) =>
        (inputs.Checks?.Findings ?? []).Where(f => f.CountryCode == inputs.CountryCode)
            .Select(f => new KnowledgeRelation($"{f.A.DatasetId}/{f.A.IndicatorId}", $"{f.B.DatasetId}/{f.B.IndicatorId}", f.Level, Ref: f.Id));

    private static IEnumerable<KnowledgeRelation> Patterns(RelationInputs inputs) =>
        (inputs.Links?.Levels ?? []).Where(l => l.CountryCode == inputs.CountryCode)
            .SelectMany(l => l.Links.Select(k => new KnowledgeRelation(
                $"{k.X.DatasetId}/{k.X.IndicatorId}", $"{k.Y.DatasetId}/{k.Y.IndicatorId}", l.Level, k.X.Period, k.Y.Period)));

    private static IEnumerable<KnowledgeRelation> Questions(RelationInputs inputs) =>
        inputs.Examples.Select(e => new KnowledgeRelation(
            $"{e.X.Ref.DatasetId}/{e.X.Ref.IndicatorId}", $"{e.Y.Ref.DatasetId}/{e.Y.Ref.IndicatorId}", e.Level, Ref: e.Id));
}
