using Locatrix.BusinessLogic.Core.Pipeline;
namespace Locatrix.Tests.Core.Pipeline;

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
        var options = PipelineOptions.FromArgs(["build", "--only", "ro-flood-zones, ro-flood-zone-share", "--only", "ro-earthquakes"]);

        Assert.Equal(["ro-earthquakes", "ro-flood-zone-share", "ro-flood-zones"], options.OnlyIds!.Order(StringComparer.Ordinal));
        Assert.True(options.Includes("ro-flood-zone-share"));
        Assert.False(options.Includes("ro-population-uat"));
    }

    [Fact]
    public void Only_with_an_empty_value_is_an_empty_set_not_everything()
    {
        var options = PipelineOptions.FromArgs(["build", "--only", ""]);

        Assert.NotNull(options.OnlyIds);
        Assert.Empty(options.OnlyIds);
        Assert.False(options.Includes("ro-flood-zones"));
    }

    [Theory]
    [InlineData("build --only")]
    [InlineData("build --only --force")]
    [InlineData("build --out")]
    [InlineData("build --out --dry-run")]
    [InlineData("build --raw")]
    [InlineData("build --raw --only x")]
    public void An_option_missing_its_value_is_rejected(string args)
    {
        // "--out --dry-run" used to write into a folder named "--dry-run"; "--out" alone, into the published data.
        var ex = Assert.Throws<InvalidDataException>(() => PipelineOptions.FromArgs(args.Split(' ')));
        Assert.Contains("needs a value", ex.Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("--dryrun")]
    [InlineData("--onyl")]
    [InlineData("--forse")]
    [InlineData("--changed=lax")]
    [InlineData("--out=dir")]
    [InlineData("-h")]
    [InlineData("places")]
    public void An_unknown_build_option_is_rejected(string option)
    {
        // A mistyped --dry-run used to run a real build that writes the published data.
        var ex = Assert.Throws<InvalidDataException>(() => PipelineOptions.FromArgs(["build", option]));
        Assert.Contains($"'{option}'", ex.Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("build")]
    [InlineData("build --refresh")]
    [InlineData("build --only places")]
    [InlineData("build --only a,b --only c --no-dependents")]
    [InlineData("build --only a --with-dependents")]
    [InlineData("build --changed")]
    [InlineData("build --changed=strict --dry-run")]
    [InlineData("build --force")]
    [InlineData("build --dry-run")]
    [InlineData("build --out /tmp/out --raw /tmp/raw")]
    [InlineData("build --refresh --only a --no-dependents --changed --force --dry-run --out out --raw raw")]
    public void Every_documented_build_option_is_accepted(string args)
    {
        var options = PipelineOptions.FromArgs(args.Split(' '));

        Assert.Equal(args.Contains("--dry-run", StringComparison.Ordinal), options.DryRun);
        Assert.Equal(args.Contains("--force", StringComparison.Ordinal), options.Force);
        Assert.Equal(args.Contains("--only", StringComparison.Ordinal), options.OnlyIds is not null);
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

    [Fact]
    public void Keep_takes_comma_separated_and_repeated_ids()
    {
        var options = PipelineOptions.FromArgs(["build", "--keep", "ro-flood-zones, ro-flood-zone-share", "--keep", "ro-climate-uat", "--only", "ro-earthquakes"]);

        Assert.Equal(["ro-climate-uat", "ro-flood-zone-share", "ro-flood-zones"], options.KeepIds!.Order(StringComparer.Ordinal));
        Assert.True(options.KeepsByRequest("ro-flood-zones"));
        Assert.False(options.KeepsByRequest("ro-earthquakes"));
        Assert.False(PipelineOptions.FromArgs(["build"]).KeepsByRequest("ro-flood-zones"));
    }

    [Theory]
    [InlineData("build --keep ro-flood-zones --force", "--force")]
    [InlineData("build --force --keep ro-flood-zones", "--force")]
    [InlineData("build --only ro-flood-zones,ro-earthquakes --keep ro-flood-zones", "ro-flood-zones")]
    [InlineData("build --keep ,", "needs step ids")]
    [InlineData("build --keep", "needs a value")]
    public void Keep_is_refused_with_force_for_an_id_also_in_only_and_without_ids(string line, string said)
    {
        var ex = Assert.Throws<InvalidDataException>(() => PipelineOptions.FromArgs(line.Split(' ')));

        Assert.Contains(said, ex.Message, StringComparison.Ordinal);
    }
}
