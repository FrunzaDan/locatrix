using Locatrix.BusinessLogic.Pipeline;

namespace Locatrix.Tests.Pipeline;

public class PipelineOptionsTests
{
    [Fact]
    public void Without_only_everything_is_built()
    {
        var options = PipelineOptions.FromArgs(["build", "--refresh"]);

        Assert.Null(options.OnlyIds);
        Assert.True(options.Includes("ro-flood-zones"));
    }

    [Fact]
    public void Only_takes_comma_separated_and_repeated_ids()
    {
        var options = PipelineOptions.FromArgs(["build", "--only", "ro-flood-zones, ro-flood-zone-share", "--only", "earthquakes"]);

        Assert.Equal(["earthquakes", "ro-flood-zone-share", "ro-flood-zones"], options.OnlyIds!.Order(StringComparer.Ordinal));
        Assert.True(options.Includes("ro-flood-zone-share"));
        Assert.False(options.Includes("ro-population-uat"));
    }

    [Fact]
    public void Only_without_a_value_is_an_empty_set_not_everything()
    {
        var options = PipelineOptions.FromArgs(["build", "--only"]);

        Assert.NotNull(options.OnlyIds);
        Assert.Empty(options.OnlyIds);
        Assert.False(options.Includes("ro-flood-zones"));
    }

    [Fact]
    public void Dependents_are_on_by_default_and_can_be_turned_off()
    {
        Assert.True(PipelineOptions.FromArgs(["build", "--only", "x"]).WithDependents);
        Assert.False(PipelineOptions.FromArgs(["build", "--only", "x", "--no-dependents"]).WithDependents);
        Assert.True(PipelineOptions.FromArgs(["build", "--no-dependents", "--with-dependents"]).WithDependents);
    }

    [Fact]
    public void Changed_strict_and_dry_run_are_read()
    {
        var plain = PipelineOptions.FromArgs(["build"]);
        var changed = PipelineOptions.FromArgs(["build", "--changed", "--dry-run"]);
        var strict = PipelineOptions.FromArgs(["build", "--changed=strict"]);

        Assert.Equal(ChangedMode.Off, plain.Changed);
        Assert.False(plain.DryRun);
        Assert.Equal(ChangedMode.UnknownRuns, changed.Changed);
        Assert.True(changed.DryRun);
        Assert.Equal(ChangedMode.Strict, strict.Changed);
        Assert.False(plain.Force);
        Assert.True(PipelineOptions.FromArgs(["build", "--force"]).Force);
    }
}
