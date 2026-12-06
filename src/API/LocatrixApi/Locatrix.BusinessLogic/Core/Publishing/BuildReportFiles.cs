using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// <c>build-report.json</c> and its sidecar <c>build-inputs.json</c> (<see cref="PublishedBuildInputs"/>, ADR-0038,
/// 2026-12-04 amendment): the report without the steps' source file lists, and the lists next to it.
/// </summary>
public sealed class BuildReportFiles(IArtifactStore store)
{
    /// <summary>The report's file name.</summary>
    public const string FileName = "build-report.json";

    /// <summary>
    /// The previous build report with each step's source files put back from the sidecar; null when there is none. A
    /// report without a version (the contract before ADR-0063) is read as one of the current version.
    /// </summary>
    /// <exception cref="InvalidDataException">The report has a version this build does not read.</exception>
    public BuildReport? Read()
    {
        if (store.Read(FileName) is not { } bytes || JsonSerializer.Deserialize<BuildReport>(bytes, PublishedJson.Indented) is not { } report)
        {
            return null;
        }

        // A missing member deserialises as 0: a report written before the contract had versions.
        ContractVersion.Check(report.SchemaVersion == 0 ? null : report.SchemaVersion, previous: null, FileName);
        return PublishedBuildInputs.Merge(report with { SchemaVersion = ContractVersion.Current },
            PublishedBuildInputs.Parse(store.Read(PublishedBuildInputs.FileName)));
    }

    /// <summary>Writes the sidecar first, so a report never names fingerprints whose lists are not written yet.</summary>
    public void Write(BuildReport report)
    {
        var (published, inputs) = PublishedBuildInputs.Split(report);
        store.Write(PublishedBuildInputs.FileName, PublishedBuildInputs.Serialize(inputs));
        store.Write(FileName, JsonSerializer.SerializeToUtf8Bytes(published, PublishedJson.Indented));
    }
}
