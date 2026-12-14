using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;


/// <summary>
/// One year of local budget execution, matched to today's geography: every UAT's budget, each county's UAT budgets as the
/// Ministry totals them (sections B+C+D; Bucharest's whole sheet), each county council's budget (section A) and the
/// national value of the county councils (their sum, computed by Locatrix; null when a council is missing). Values follow
/// the year's layout.
/// </summary>
public sealed record LocalBudgetEdition(
    string Year,
    SourceInfo Source,
    string ResourceName,
    string Url,
    DateTimeOffset RetrievedAt,
    BudgetLayout Layout,
    double Scale,
    IReadOnlyDictionary<string, IReadOnlyList<double>> Uats,
    IReadOnlyDictionary<string, IReadOnlyList<double>> Counties,
    IReadOnlyDictionary<string, IReadOnlyList<double>> Councils,
    IReadOnlyList<double>? NationalCouncils,
    IReadOnlyList<BuildIssue> CommonIssues,
    IReadOnlyList<BuildIssue> UatIssues,
    IReadOnlyList<BuildIssue> CouncilIssues,
    IReadOnlySet<string>? NotApplicable = null);

/// <summary>Every year read, with the issues found reading the packages, and the packages' metadata.</summary>
public sealed record LocalBudgetSnapshot(
    IReadOnlyList<LocalBudgetEdition> Editions,
    IReadOnlyList<BuildIssue> Issues,
    IReadOnlyDictionary<string, string?> PackagesModified);

/// <summary>The issues of one year, by the datasets they concern.</summary>
public sealed class LocalBudgetIssues
{
    public IssueLog Common { get; } = new();

    public IssueLog Uat { get; } = new();

    public IssueLog Council { get; } = new();
}
