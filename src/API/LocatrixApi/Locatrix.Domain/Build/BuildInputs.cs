using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Build;

/// <summary>
/// The build report's sidecar, <c>build-inputs.json</c> (ADR-0038, 2026-12-04 amendment): every step's source files,
/// which the step fingerprints check against the raw cache. Published with the data and committed next to
/// <c>build-report.json</c>, but not read by the web app. Holds no time, so a build that keeps every step writes the
/// same bytes.
/// </summary>
/// <param name="SchemaVersion">The sidecar's own contract version (<see cref="CurrentSchemaVersion"/>).</param>
/// <param name="Steps">One entry per report step with a fingerprint, in the report's order.</param>
public sealed record BuildInputs(int SchemaVersion, IReadOnlyList<StepInputFiles> Steps)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;

    /// <summary>The file name, next to <c>build-report.json</c> in the published data folder.</summary>
    public const string FileName = "build-inputs.json";
}

/// <summary>One step's source files, for the fingerprint its report entry records.</summary>
/// <param name="Id">The step's id in the build report.</param>
/// <param name="Hash">
/// The report entry's <see cref="StepInputs.Hash"/> these files belong to: an entry whose hash differs from the report's
/// is not used (the step then runs once, as when it has no entry).
/// </param>
/// <param name="Files">The source files the step read: source, URL, request body and SHA-256 as cached.</param>
public sealed record StepInputFiles(string Id, string Hash, IReadOnlyList<InputFile> Files)
{
    /// <summary>
    /// The files the step published with their SHA-256 (<see cref="StepInputs.Outputs"/>, ADR-0038 2026-12-14 amendment);
    /// absent in sidecars written before it.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<OutputFile>? Outputs { get; init; }
}
