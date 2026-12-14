using System.Text.Json;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// The build report's sidecar (<c>build-inputs.json</c>, ADR-0038 2026-12-04 amendment). Every step's source file list
/// (<see cref="StepInputs.Files"/>, thousands of TEMPO queries with their bodies) made the report twice its size, and the
/// web app never reads it: the report is written without the lists and the sidecar holds them, keyed by step id and
/// fingerprint hash, with the files each step published and their SHA-256 (<see cref="StepInputs.Outputs"/>, 2026-12-14
/// amendment). Reading the report puts them back, so the step fingerprints see the report as before. A step whose
/// entry is missing (no sidecar, a sidecar from another build) keeps no file list and so runs once, which writes it.
/// A report written before the amendment still carries its lists and is read as it is.
/// </summary>
public static class PublishedBuildInputs
{
    public const string FileName = BuildInputs.FileName;

    private static readonly JsonSerializerOptions Indented = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    /// <summary>The report to publish (no file lists) and the sidecar (every step's list, in the report's order).</summary>
    public static (BuildReport Report, BuildInputs Inputs) Split(BuildReport report)
    {
        ArgumentNullException.ThrowIfNull(report);
        var entries = report.Steps
            .Where(s => s.Inputs?.Files is not null)
            .Select(s => new StepInputFiles(s.Id, s.Inputs!.Hash, s.Inputs.Files!) { Outputs = s.Inputs.Outputs })
            .ToList();
        var steps = report.Steps
            .Select(s => s.Inputs is { Files: not null } inputs ? s with { Inputs = inputs with { Files = null, Outputs = null } } : s)
            .ToList();
        return (report with { Steps = steps }, new BuildInputs(BuildInputs.CurrentSchemaVersion, entries));
    }

    /// <summary>
    /// The report with each step's file list (and published files) put back from the sidecar entry of the same id and hash. Steps that already
    /// carry a list (a report written before the sidecar) keep it; steps without a matching entry stay without one.
    /// </summary>
    public static BuildReport Merge(BuildReport report, BuildInputs? inputs)
    {
        ArgumentNullException.ThrowIfNull(report);
        if (inputs is null || inputs.Steps.Count == 0)
        {
            return report;
        }

        var byStep = new Dictionary<(string Id, string Hash), StepInputFiles>();
        foreach (var entry in inputs.Steps)
        {
            byStep.TryAdd((entry.Id, entry.Hash), entry);
        }

        var steps = report.Steps
            .Select(s => s.Inputs is { Files: null } stepInputs && byStep.TryGetValue((s.Id, stepInputs.Hash), out var entry)
                ? s with { Inputs = stepInputs with { Files = entry.Files, Outputs = entry.Outputs } }
                : s)
            .ToList();
        return report with { Steps = steps };
    }

    /// <summary>The sidecar's bytes as published.</summary>
    public static byte[] Serialize(BuildInputs inputs) => JsonSerializer.SerializeToUtf8Bytes(inputs, Indented);

    /// <summary>The sidecar as published, or null when there is none.</summary>
    /// <exception cref="InvalidDataException">The file is not a sidecar: fix it, or delete it (every step then runs once).</exception>
    public static BuildInputs? Parse(byte[]? bytes)
    {
        if (bytes is null)
        {
            return null;
        }

        BuildInputs? inputs;
        try
        {
            inputs = JsonSerializer.Deserialize<BuildInputs>(bytes, Indented);
        }
        catch (JsonException ex)
        {
            throw new InvalidDataException($"{FileName} is not a build-inputs file ({ex.Message}); fix it, or delete it and every step runs once to write it again.", ex);
        }

        if (inputs?.Steps is null)
        {
            throw new InvalidDataException($"{FileName} has no steps; fix it, or delete it and every step runs once to write it again.");
        }

        // Version 1 (the contract before ADR-0063) has the same shape; another is never read as this one.
        ContractVersion.Check(inputs.SchemaVersion, ContractVersion.PreviousOwn, FileName);
        return inputs;
    }
}
