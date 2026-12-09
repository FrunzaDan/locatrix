using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mf;

/// <summary>
/// The Ministry of Finance's firm data (ADR-0077): annual financial statements per place, placed by CUI through ANAF's
/// taxpayer identification file.
/// </summary>
public sealed class MfModule : IPipelineModule
{
    public const string StatementsSourceId = "mf-statements";

    public const string StatementsOglSourceId = "mf-statements-ogl";

    public const string AnafSourceId = "anaf-identification";

    public string Name => "Mf";

    public string Folder => "Countries/RO/Sources/Mf";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IDatasetBuilder, MfStatementsBuilder>();
        services.AddSingleton<IDatasetBuilder, MfStatementsCaenBuilder>();
    }
}
