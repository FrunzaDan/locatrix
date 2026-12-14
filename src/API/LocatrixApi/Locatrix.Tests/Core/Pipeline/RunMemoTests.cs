using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;

namespace Locatrix.Tests.Core.Pipeline;

/// <summary>The one-load-per-run memo of the UAT polygons and protected areas.</summary>
public class RunMemoTests
{
    [Fact]
    public async Task Loads_once_per_key_gives_every_caller_the_issues_and_loads_again_for_a_new_key()
    {
        using var memo = new RunMemo<string>();
        var ct = TestContext.Current.CancellationToken;
        Task<string> Load(IssueLog log, string value)
        {
            log.Warning("geo.invalid", "repaired " + value);
            log.Info("geo.merged", "merged");
            return Task.FromResult(value);
        }

        var first = new IssueLog();
        var second = new IssueLog();
        Assert.Equal("a", await memo.GetAsync("k1", first, (log, _) => Load(log, "a"), ct));
        Assert.Equal("a", await memo.GetAsync("k1", second, (log, _) => Load(log, "not loaded"), ct));
        Assert.Equal(1, memo.Loads);
        Assert.Equal(first.Issues, second.Issues);
        Assert.Equal([IssueSeverity.Warning, IssueSeverity.Info], second.Issues.Select(i => i.Severity));

        Assert.Equal("b", await memo.GetAsync("k2", new IssueLog(), (log, _) => Load(log, "b"), ct));
        Assert.Equal(2, memo.Loads);
    }

    [Fact]
    public async Task A_failed_load_reports_its_issues_and_is_not_kept()
    {
        using var memo = new RunMemo<string>();
        var ct = TestContext.Current.CancellationToken;
        var issues = new IssueLog();
        await Assert.ThrowsAsync<InvalidDataException>(() => memo.GetAsync("k", issues, (log, _) =>
        {
            log.Warning("geo.invalid", "before the failure");
            throw new InvalidDataException("broken");
        }, ct));
        Assert.Equal("before the failure", Assert.Single(issues.Issues).Message);

        Assert.Equal("ok", await memo.GetAsync("k", new IssueLog(), (_, _) => Task.FromResult("ok"), ct));
        Assert.Equal(1, memo.Loads);
    }

    [Fact]
    public async Task Let_go_under_memory_pressure_the_result_stays_while_a_caller_still_holds_it()
    {
        using var memo = new RunMemo<object>();
        var ct = TestContext.Current.CancellationToken;
        var held = await memo.GetAsync("k", new IssueLog(), (_, _) => Task.FromResult(new object()), ct);
        memo.LetGo();
        GC.Collect();
        Assert.Same(held, await memo.GetAsync("k", new IssueLog(), (_, _) => Task.FromResult(new object()), ct));
        Assert.Equal(1, memo.Loads);
        GC.KeepAlive(held);
    }

    [Fact]
    public async Task Past_the_last_reader_every_result_is_let_go_and_a_later_reader_loads_it_again()
    {
        using var memo = new RunMemo<object>();
        var ct = TestContext.Current.CancellationToken;
        var weak = LoadedWeakly(memo, ct);

        Assert.True(RunMemo.LetGoAll() >= 1);
        Assert.False(memo.LetGo()); // nothing left to let go
        GC.Collect();
        GC.WaitForPendingFinalizers();
        GC.Collect();

        Assert.False(weak.TryGetTarget(out _));
        var issues = new IssueLog();
        await memo.GetAsync("k", issues, (log, _) =>
        {
            log.Info("test.loaded", "loaded again");
            return Task.FromResult(new object());
        }, ct);
        Assert.Equal(2, memo.Loads);
        Assert.Equal("loaded again", Assert.Single(issues.Issues).Message);
    }

    /// <summary>Loads a result and returns only a weak reference to it (no local of the test keeps it alive).</summary>
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    private static WeakReference<object> LoadedWeakly(RunMemo<object> memo, CancellationToken ct) =>
        new(memo.GetAsync("k", new IssueLog(), (_, _) => Task.FromResult(new object()), ct).GetAwaiter().GetResult());

    [Theory]
    [InlineData(1000, 3000, 100, 900, false)]
    [InlineData(1600, 3000, 100, 900, true)]
    [InlineData(1000, 3000, 950, 900, true)]
    public void Memory_is_short_when_the_heap_is_above_half_of_what_the_process_may_use_or_the_load_is_high(
        long heap, long available, long load, long highLoad, bool expected) =>
        Assert.Equal(expected, RunMemo.UnderPressure(heap, available, load, highLoad));
}
