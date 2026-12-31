using System.Globalization;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Products.Content;
using Locatrix.BusinessLogic.Products.Twins;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Content;

namespace Locatrix.BusinessLogic.Products.Peers;

/// <summary>One figure of the view: an indicator, over how many last years its value is a mean (1: the latest period), and whether places are compared on its logarithm.</summary>
/// <param name="CountId">The dataset's indicator of how many people each year's value rests on, so that small groups count in a mean when its years have enough together (ADR-0103); null: they are left out.</param>
public sealed record PeerFigure(string Id, string DatasetId, string IndicatorId, int Years, bool Log, string? CountId = null)
{
    public string Name => $"{DatasetId}/{IndicatorId}";
}

/// <summary>The figures of a view the build can use, with their datasets, in the view's order.</summary>
public sealed record PeerFigures(
    IReadOnlyList<(PeerFigure Figure, DatasetInfo Dataset)> Traits,
    IReadOnlyList<(PeerFigure Figure, DatasetInfo Dataset)> Measures,
    IReadOnlyList<(PeerFigure Figure, DatasetInfo Dataset)> Checks)
{
    public IReadOnlyList<(PeerFigure Figure, DatasetInfo Dataset)> All => [.. Traits, .. Measures, .. Checks];
}

/// <summary>
/// A country's written view <c>similar-places</c> (ADR-0104, ADR-0147) as the peers step uses it: the figures of the group
/// <c>trait</c> say what makes two places alike, those of <c>measure</c> what they are compared on, those of <c>check</c>
/// what the page warns about, one indicator each; a mean may name a second one, the number of people its yearly values rest on. The <c>number</c> of a measure is how many last years its mean covers, of a
/// check the limit from which the page warns; <c>op</c> <c>log</c> on a trait: the browser compares its logarithm, not its
/// rank. The content step publishes the view's words.
/// </summary>
public sealed class PeersView
{
    /// <summary>The view's id: its file's name.</summary>
    public const string ViewId = "similar-places";

    /// <summary>The group of the figures that make places alike.</summary>
    public const string TraitGroup = "trait";

    /// <summary>The group of the figures places are compared on.</summary>
    public const string MeasureGroup = "measure";

    /// <summary>The group of the figures that tell which places need a warning.</summary>
    public const string CheckGroup = "check";

    /// <summary>The <c>op</c> of a trait compared on a logarithmic scale.</summary>
    public const string LogOp = "log";

    /// <summary>The most years a mean covers.</summary>
    public const int MaxYears = 10;

    private PeersView(
        string countryCode, IReadOnlyList<PeerFigure> traits, IReadOnlyList<PeerFigure> measures, IReadOnlyList<PeerFigure> checks,
        IReadOnlyList<string> problems, string? unreadable)
    {
        CountryCode = countryCode;
        Traits = traits;
        Measures = measures;
        Checks = checks;
        Problems = problems;
        Unreadable = unreadable;
    }

    public string CountryCode { get; }

    /// <summary>The traits, in the view's order.</summary>
    public IReadOnlyList<PeerFigure> Traits { get; }

    /// <summary>The measures, in the view's order.</summary>
    public IReadOnlyList<PeerFigure> Measures { get; }

    /// <summary>The checks, in the view's order.</summary>
    public IReadOnlyList<PeerFigure> Checks { get; }

    /// <summary>Every figure used.</summary>
    public IEnumerable<PeerFigure> Figures => [.. Traits, .. Measures, .. Checks];

    /// <summary>Why a figure of the file is not used, one line each.</summary>
    public IReadOnlyList<string> Problems { get; }

    /// <summary>Why nothing of the file is used, or null.</summary>
    public string? Unreadable { get; }

    /// <summary>The path of the view in a pack's content folder.</summary>
    public static string FileName => $"{ContentFiles.ViewsFolder}/{ViewId}.json";

    public static PeersView Read(ContentFileText file)
    {
        ArgumentNullException.ThrowIfNull(file);
        ViewContentFile content;
        try
        {
            content = ContentFiles.Read<ViewContentFile>(file);
        }
        catch (InvalidDataException ex)
        {
            return new PeersView(file.CountryCode, [], [], [], [], ex.Message);
        }

        var problems = new List<string>();
        var traits = new List<PeerFigure>();
        var measures = new List<PeerFigure>();
        var checks = new List<PeerFigure>();
        foreach (var figure in content.Figures)
        {
            if (Problem(figure) is { } problem)
            {
                problems.Add($"figure '{figure.Id}' {problem}");
                continue;
            }

            (figure.Group switch { TraitGroup => traits, MeasureGroup => measures, _ => checks }).Add(new PeerFigure(
                figure.Id, figure.Refs[0].DatasetId, figure.Refs[0].IndicatorId,
                figure is { Group: MeasureGroup, Number: { } years } ? (int)years : 1, figure.Op == LogOp, figure.Refs.ElementAtOrDefault(1)?.IndicatorId));
        }

        return new PeersView(file.CountryCode, traits, measures, checks, problems, null);
    }

    /// <summary>
    /// The figures the step uses with their datasets; every other one is a warning: refused
    /// (<see cref="PeersStep.RefusedCode"/>: as a twins basis (<see cref="TwinBasisRules.Refusal"/>), or a measure that is
    /// also a trait) or not published (<see cref="PeersStep.MissingCode"/>).
    /// </summary>
    public PeerFigures Accepted(
        IReadOnlyList<DatasetInfo> datasets, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(datasets);
        ArgumentNullException.ThrowIfNull(issues);
        var traitNames = Traits.Select(t => t.Name).ToHashSet(StringComparer.Ordinal);
        var measures = new List<(PeerFigure, DatasetInfo)>();
        foreach (var measure in Measures)
        {
            if (traitNames.Contains(measure.Name))
            {
                issues.Warning(PeersStep.RefusedCode, $"{CountryCode}: the measure '{measure.Id}' ({measure.Name}) is also a trait: places chosen for being alike in it cannot be compared on it, left out.", CountryCode);
            }
            else if (Accepted(measure, MeasureGroup, datasets, issues) is { } accepted)
            {
                measures.Add(accepted);
            }
        }

        return new PeerFigures(
            [.. Traits.Select(t => Accepted(t, TraitGroup, datasets, issues)).OfType<(PeerFigure, DatasetInfo)>()],
            measures,
            [.. Checks.Select(c => Accepted(c, CheckGroup, datasets, issues)).OfType<(PeerFigure, DatasetInfo)>()]);
    }

    private (PeerFigure, DatasetInfo)? Accepted(PeerFigure figure, string role, IReadOnlyList<DatasetInfo> datasets, IssueLog issues)
    {
        var dataset = datasets.FirstOrDefault(d => d.Id == figure.DatasetId && d.CountryCode == CountryCode && d.Status != DatasetStatus.Failed);
        if (dataset?.Indicators.FirstOrDefault(i => i.Id == figure.IndicatorId) is not { } indicator)
        {
            issues.Warning(PeersStep.MissingCode, $"{CountryCode}: the {role} '{figure.Id}' ({figure.Name}) is not published in this build: left out.", CountryCode);
            return null;
        }

        if (TwinBasisRules.Refusal(indicator) is { } why)
        {
            issues.Warning(PeersStep.RefusedCode, $"{CountryCode}: the {role} '{figure.Id}' ({figure.Name}) is {why}, never used to find or compare places alike (ADR-0147): left out.", CountryCode);
            return null;
        }

        if (figure.CountId is { } count && dataset.Indicators.All(i => i.Id != count))
        {
            issues.Warning(PeersStep.MissingCode, $"{CountryCode}: the {role} '{figure.Id}' ({figure.Name}) counts its people by '{count}', which is not published: left out.", CountryCode);
            return null;
        }

        return (figure, dataset);
    }

    private static string? Problem(ContentFigure figure) => figure switch
    {
        { Group: not (TraitGroup or MeasureGroup or CheckGroup) } => $"has the group '{figure.Group}', not {TraitGroup}, {MeasureGroup} or {CheckGroup}",
        { Refs.Count: not (1 or 2) } => $"names {figure.Refs.Count} indicators, not one",
        { Refs.Count: 2 } when figure.Number is null || figure.Group != MeasureGroup || figure.Refs[1].DatasetId != figure.Refs[0].DatasetId =>
            "names a second indicator: only a mean over years does, the number of people of its own dataset",
        { Group: TraitGroup, Number: not null } => "is a trait with a number: only a measure is a mean over years",
        { Op: not null } when figure.Group != TraitGroup || figure.Op != LogOp => $"has the op '{figure.Op}': only a trait has one, '{LogOp}'",
        { Group: CheckGroup, Number: null } => "is a check without a number: from which value on the page warns",
        { Group: MeasureGroup, Number: { } number } when number < 2 || number > MaxYears || number != Math.Floor(number) =>
            string.Create(CultureInfo.InvariantCulture, $"has the number {number}, not a whole number of years from 2 to {MaxYears}"),
        _ => null,
    };
}
