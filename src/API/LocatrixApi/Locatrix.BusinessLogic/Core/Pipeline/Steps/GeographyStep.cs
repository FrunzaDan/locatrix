using System.Diagnostics;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Core.Pipeline.Steps;

/// <summary>
/// A country's geography reference: everything depends on it, so it always runs, and failing it stops the build (the
/// report is written with the steps so far).
/// </summary>
public sealed class GeographyStep(ICountryPack pack, string id) : IPipelineStep
{
    public string Id => id;

    public PipelinePhase Phase => PipelinePhase.Geography;

    public bool Active => true;


    /// <summary>The code hash its fingerprint records: not kept by a fingerprint.</summary>

    public string? CodeHash => null;

    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) => null;

    public async Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var issues = new IssueLog();
        var timer = Stopwatch.StartNew();
        try
        {
            var loaded = await pack.LoadGeographyAsync(context.Raw, issues, ct);
            if (loaded.CountryCode != pack.Code)
            {
                throw new InvalidDataException($"The {pack.Name} pack loaded a geography for '{loaded.CountryCode}', not '{pack.Code}'.");
            }

            context.Publisher.PublishGeography(loaded, issues);
            context.Geographies[pack.Code] = loaded;
            context.GeographyHashes[pack.Code] = StepFingerprint.GeographyHash(loaded);
            context.Steps.Add(StepExecutor.Step(Id, "geography", issues, context.BuildTime, timer, loaded.Entities.Count, loaded.Entities.Count));
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            issues.Error(IssueCodes.BuildFailed, ex.Message);
            context.Steps.Add(StepExecutor.Step(Id, "geography", issues, context.BuildTime, timer, 0, 0));
            context.Publisher.PublishReport(new BuildReport(ContractVersion.Current, context.BuildTime, context.Steps));
            context.Logger.LogError(ex, "Geography reference of {Country} failed; build aborted.", pack.Code);
            context.Aborted = true;
        }
    }
}
