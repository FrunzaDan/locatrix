using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Sources.Ckan;

/// <summary>
/// The CKAN portal client (data.gov.ro and others) and county series helpers; no builders of its own. A country pack
/// uses it (its boundaries), so its code is part of every step's code hash.
/// </summary>
public sealed class CkanModule : IPipelineModule
{
    public string Name => "Ckan";

    public string Folder => "Sources/Ckan";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
    }
}
