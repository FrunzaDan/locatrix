using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anm.RoAdapt;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;
namespace Locatrix.Tests.Core.Specs;

/// <summary>The specs of the registered kinds the tests need, read from the embedded spec files (ADR-0060).</summary>
internal static class KindSpecs
{
    /// <summary>Every census table, by dataset id order of the files.</summary>
    public static IReadOnlyList<CensusTableSpec> CensusTables => Of<CensusTableSpec>("census-table");

    /// <summary>The census table of a dataset.</summary>
    public static CensusTableSpec Census(string datasetId) => CensusTables.Single(t => t.DatasetId == datasetId);

    /// <summary>The identity census tables (ethnicity, mother tongue, religion): the ones whose indicators are sensitive.</summary>
    public static IReadOnlyList<CensusTableSpec> CensusIdentityTables =>
        [.. CensusTables.Where(t => t.Indicators.All(i => i.Sensitivity is not null))];

    public static IReadOnlyList<RoAdaptParameter> RoAdapt => Of<RoAdaptParameter>("roadapt-climate");

    public static RoAdaptParameter RoAdaptOf(string slug) => RoAdapt.Single(p => p.Slug == slug);

    public static IReadOnlyList<LocalBudgetDatasetSpec> LocalBudgets => Of<LocalBudgetDatasetSpec>("local-budget");

    private static IReadOnlyList<T> Of<T>(string kind) => [.. DatasetSpecs.Embedded.OfKind(kind).Cast<T>()];
}
