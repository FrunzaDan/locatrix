using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.DataAccess.Artifacts;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Raw;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.DataAccess;

public static class DataAccessDependencyInjection
{
    /// <summary>The file-system and HTTP implementations of BusinessLogic's <c>Abstractions</c> (raw cache, computed results, publish folder).</summary>
    public static IServiceCollection AddDataAccess(this IServiceCollection services, RawStoreOptions raw, ArtifactStoreOptions artifacts)
    {
        services.AddSingleton(raw);
        services.AddSingleton(artifacts);
        services.AddHttpClient<IRawStore, RawStore>(http =>
        {
            http.Timeout = TimeSpan.FromMinutes(5);
            http.DefaultRequestHeaders.UserAgent.ParseAdd("Locatrix-DataPipeline/0.1");
        }).UseSocketsHttpHandler((handler, _) => handler.MaxResponseDrainSize = Remote.UnreadBodies.MaxDrain)
            .AddHttpMessageHandler(() => new Remote.HttpsUpgradeRedirectHandler());
        services.AddSingleton<IArtifactStore, ArtifactFileStore>();
        services.AddSingleton<IComputeCache, DiskComputeCache>();
        return services;
    }
}
