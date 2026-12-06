using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Products.Ratios;
namespace Locatrix.Tests.Core.Pipeline;

public class StepSelectionTests
{
    // A ratio of a ratio is registered before its input, as a spec file order could have it.
    private static readonly IDerivedDatasetBuilder[] Derived =
    [
        new Fake("ratio-of-ratio", "per-capita", "area"),
        new Fake("per-capita", "population", "doctors"),
        new Fake("density", "population", "area"),
        new Fake("unrelated", "budgets"),
    ];

    [Fact]
    public void Only_adds_the_derived_datasets_that_read_the_ids_transitively_in_build_order()
    {
        var selection = StepSelection.Resolve(new HashSet<string>(["doctors"]), withDependents: true, Dependents());

        Assert.Equal(["per-capita", "ratio-of-ratio"], selection.Dependents);
        Assert.Empty(selection.NotRebuilt);
        Assert.True(selection.Includes("doctors"));
        Assert.True(selection.Includes("ratio-of-ratio"));
        Assert.False(selection.Includes("density"));
        Assert.False(selection.Includes("population"));
    }

    [Fact]
    public void No_dependents_builds_only_the_ids_and_lists_what_was_left()
    {
        var selection = StepSelection.Resolve(new HashSet<string>(["population"]), withDependents: false, Dependents());

        Assert.Empty(selection.Dependents);
        Assert.Equal(["per-capita", "ratio-of-ratio", "density"], selection.NotRebuilt);
        Assert.False(selection.Includes("density"));
    }

    [Fact]
    public void A_derived_id_brings_its_own_dependents_but_not_its_inputs()
    {
        var selection = StepSelection.Resolve(new HashSet<string>(["per-capita"]), withDependents: true, Dependents());

        Assert.Equal(["ratio-of-ratio"], selection.Dependents);
        Assert.False(selection.Includes("population"));
    }

    [Fact]
    public void A_dependent_step_follows_any_of_its_inputs_and_can_be_asked_for_alone()
    {
        DependentStep[] places = [new("places", new HashSet<string>(["population", "doctors", "per-capita", "boundaries-lau"]))];

        var viaDerived = StepSelection.Resolve(new HashSet<string>(["area"]), withDependents: true, Dependents(places));
        Assert.Equal(["ratio-of-ratio", "density"], viaDerived.Dependents); // area is not a place input, and no derived one is listed
        var viaDataset = StepSelection.Resolve(new HashSet<string>(["doctors"]), withDependents: true, Dependents(places));
        Assert.Equal(["per-capita", "ratio-of-ratio", "places"], viaDataset.Dependents);
        Assert.Equal(["places"], StepSelection.Resolve(new HashSet<string>(["boundaries-lau"]), withDependents: true, Dependents(places)).Dependents);
        Assert.Equal(["per-capita", "ratio-of-ratio", "places"], StepSelection.Resolve(new HashSet<string>(["doctors"]), withDependents: false, Dependents(places)).NotRebuilt);

        var alone = StepSelection.Resolve(new HashSet<string>(["places"]), withDependents: true, Dependents(places));
        Assert.Empty(alone.Dependents);
        Assert.True(alone.Includes("places"));
        Assert.False(alone.Includes("population"));
    }

    [Fact]
    public void Without_only_everything_is_built_and_nothing_is_a_dependent()
    {
        var selection = StepSelection.Resolve(null, withDependents: true, Dependents());

        Assert.Same(StepSelection.Everything, selection);
        Assert.True(selection.Includes("anything"));
    }

    [Fact]
    public void Build_order_puts_inputs_first_and_keeps_registration_order_otherwise()
    {
        Assert.Equal(["per-capita", "ratio-of-ratio", "density", "unrelated"], StepSelection.InBuildOrder(Derived).Select(b => b.DatasetId));
    }

    [Fact]
    public void A_cycle_is_a_definition_error()
    {
        var ex = Assert.Throws<InvalidDataException>(() => StepSelection.InBuildOrder([new Fake("a", "b"), new Fake("b", "a")]));

        Assert.Contains("cycle", ex.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void The_real_derived_datasets_have_a_build_order()
    {
        var all = DatasetSpecs.Embedded.Of<RatioDatasetSpec>().Select(spec => (IDerivedDatasetBuilder)new RatioDatasetBuilder(spec)).ToList();

        var ordered = StepSelection.InBuildOrder(all);

        Assert.Equal(all.Count, ordered.Count);
    }

    /// <summary>The derived datasets in build order, then the later steps: the run order the runner passes.</summary>
    private static IEnumerable<DependentStep> Dependents(params DependentStep[] later) =>
        [.. StepSelection.InBuildOrder(Derived).Select(b => new DependentStep(b.DatasetId, b.InputDatasetIds.ToHashSet(StringComparer.Ordinal))), .. later];

    private sealed class Fake(string id, params string[] inputs) : IDerivedDatasetBuilder
    {
        public string DatasetId => id;

        public IReadOnlyCollection<string> IndicatorIds => [];

        public IReadOnlyList<string> InputDatasetIds => inputs;

        public DatasetBuildOutput Build(IReadOnlyDictionary<string, PublishedDataset> inputs, IssueLog issues) =>
            throw new NotSupportedException();
    }
}
