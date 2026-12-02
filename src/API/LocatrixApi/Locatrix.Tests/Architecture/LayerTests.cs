using System.Reflection;
using Locatrix.BusinessLogic;
using Locatrix.DataAccess;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Architecture;

/// <summary>
/// The project layering: Domain depends on nothing, BusinessLogic on Domain only (it owns the Abstractions),
/// DataAccess implements those abstractions, and only the Cli host wires DataAccess in.
/// </summary>
public class LayerTests
{
    private static readonly Assembly Domain = typeof(PublishedCatalog).Assembly;
    private static readonly Assembly BusinessLogic = typeof(BusinessLogicDependencyInjection).Assembly;
    private static readonly Assembly DataAccess = typeof(DataAccessDependencyInjection).Assembly;

    [Fact]
    public void Domain_references_no_other_Locatrix_project() =>
        Assert.Empty(LocatrixReferences(Domain));

    [Fact]
    public void BusinessLogic_references_only_Domain() =>
        Assert.Equal(["Locatrix.Domain"], LocatrixReferences(BusinessLogic));

    [Fact]
    public void DataAccess_references_BusinessLogic_and_nothing_above_it()
    {
        var references = LocatrixReferences(DataAccess);
        Assert.Contains("Locatrix.BusinessLogic", references);
        Assert.All(references, r => Assert.Contains(r, (string[])["Locatrix.BusinessLogic", "Locatrix.Domain"]));
    }

    private static List<string> LocatrixReferences(Assembly assembly) =>
        assembly.GetReferencedAssemblies()
            .Select(a => a.Name!)
            .Where(n => n.StartsWith("Locatrix.", StringComparison.Ordinal))
            .Order(StringComparer.Ordinal)
            .ToList();
}
