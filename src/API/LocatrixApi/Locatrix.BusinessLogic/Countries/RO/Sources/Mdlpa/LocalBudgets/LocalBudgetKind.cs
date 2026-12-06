using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;

/// <summary>
/// One local-budget dataset (ADR-0060): whose budgets (<see cref="LocalBudgetLevel"/>) and which lines
/// (<see cref="LocalBudgetView"/>) <see cref="LocalBudgetBuilder"/> publishes. The indicators are the lines of the
/// Ministry's table, so they are not in the file.
/// </summary>
/// <param name="Level"><c>uat</c> or <c>county-council</c>.</param>
/// <param name="View"><c>headline</c>, <c>revenue</c>, <c>titles</c>, <c>chapters</c> or <c>old</c>.</param>
public sealed record LocalBudgetSpecFile(
    string Kind,
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Category,
    IReadOnlyList<string> Tags,
    string Level,
    string View,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>The spec kind <c>local-budget</c> (ADR-0060): one <see cref="LocalBudgetBuilder"/> per file, all sharing one <see cref="LocalBudgetSource"/>.</summary>
public sealed class LocalBudgetKind : SpecKind<LocalBudgetSpecFile, LocalBudgetDatasetSpec>
{
    private static readonly IReadOnlyDictionary<string, LocalBudgetLevel> Levels = new Dictionary<string, LocalBudgetLevel>(StringComparer.Ordinal)
    {
        ["uat"] = LocalBudgetLevel.Uat,
        ["county-council"] = LocalBudgetLevel.CountyCouncil,
    };

    private static readonly IReadOnlyDictionary<string, LocalBudgetView> Views = new Dictionary<string, LocalBudgetView>(StringComparer.Ordinal)
    {
        ["headline"] = LocalBudgetView.Headline,
        ["revenue"] = LocalBudgetView.Revenue,
        ["titles"] = LocalBudgetView.Titles,
        ["chapters"] = LocalBudgetView.Chapters,
        ["old"] = LocalBudgetView.Old,
    };

    public override string Kind => "local-budget";

    protected override SpecFileResult Read(LocalBudgetSpecFile file, SpecFileChecker check)
    {
        check.Common(file.Id, file.Category, file.Tags);
        check.That(Levels.ContainsKey(file.Level), $"unknown level '{file.Level}'; known: {string.Join(", ", Levels.Keys)}.");
        check.That(Views.ContainsKey(file.View), $"unknown view '{file.View}'; known: {string.Join(", ", Views.Keys)}.");
        var spec = new LocalBudgetDatasetSpec(
            file.Id, Levels[file.Level], Views[file.View], check.Text(file.Title, "title"), check.Text(file.Description, "description"),
            file.Category, file.Tags);
        return new SpecFileResult(file.Id, file.Category, spec, []);
    }

    protected override void AddBuilders(IServiceCollection services, IReadOnlyList<LocalBudgetDatasetSpec> specs)
    {
        if (specs.Count == 0)
        {
            return;
        }

        services.AddSingleton<LocalBudgetSource>();
        foreach (var spec in specs)
        {
            // The workbooks' checks are reported in full with the headline dataset of the same level.
            var headline = specs.FirstOrDefault(s => s.Level == spec.Level && s.View == LocalBudgetView.Headline)
                ?? throw new InvalidDataException($"Local budget {spec.Id}: no 'headline' dataset of its level ({spec.Level}) among the spec files.");
            services.AddSingleton<IDatasetBuilder>(sp => new LocalBudgetBuilder(sp.GetRequiredService<LocalBudgetSource>(), spec, headline.Id));
        }
    }
}
