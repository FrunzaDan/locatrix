using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// Whether a kept dataset's published files can stay as they are (ADR-0038): a step is kept only when its files are
/// whole and are the catalog entry's.
/// </summary>
public sealed class KeptDatasetCheck(IArtifactStore store)
{
    /// <summary>
    /// Why a kept dataset's published files cannot stay as they are, or null when they can: its observations file must
    /// be whole JSON naming the entry's dataset and version, and every yearly file its manifest lists must exist. The
    /// yearly files are not read: that would read most of the published data on every plain build. Files are written
    /// whole (a temporary file, then a rename), and the PublishedData test reads every published file.
    /// </summary>
    public string? Problem(DatasetInfo dataset)
    {
        ArgumentNullException.ThrowIfNull(dataset);
        var path = dataset.ObservationsPath;
        if (store.Read(path) is not { } bytes)
        {
            return $"published file missing: {path}";
        }

        string? id = null;
        string? version = null;
        var versioned = false;
        var parts = new List<string>();
        try
        {
            var reader = new Utf8JsonReader(bytes, isFinalBlock: true, state: default);
            if (!reader.Read() || reader.TokenType != JsonTokenType.StartObject)
            {
                return $"published file unreadable (not a JSON object): {path}";
            }

            while (reader.Read() && reader.TokenType == JsonTokenType.PropertyName)
            {
                var name = reader.GetString();
                reader.Read();
                switch (name)
                {
                    case "datasetId" when reader.TokenType == JsonTokenType.String:
                        id = reader.GetString();
                        break;
                    case "version" when reader.TokenType == JsonTokenType.String:
                        version = reader.GetString();
                        break;
                    case PublishedFileVersion.Member:
                        PublishedFileVersion.Check(ref reader, path);
                        versioned = true;
                        break;
                    case "parts" when reader.TokenType == JsonTokenType.StartArray:
                        ReadPartPaths(ref reader, parts);
                        break;
                    default:
                        reader.Skip();
                        break;
                }
            }

            if (!versioned)
            {
                ContractVersion.Check(null, path);
            }

            // Whole: the object closed and nothing follows it (a cut file fails above or here).
            if (reader.TokenType != JsonTokenType.EndObject || reader.Read())
            {
                return $"published file unreadable (not one whole JSON object): {path}";
            }
        }
        catch (JsonException)
        {
            return $"published file unreadable (cut short or not JSON): {path}";
        }
        catch (InvalidDataException ex)
        {
            return $"published file of another contract: {ex.Message}";
        }

        if (id != dataset.Id || version != dataset.Version)
        {
            return $"published file is not the catalog's: {path} has {id ?? "no id"} version {version ?? "none"}, the catalog {dataset.Id} version {dataset.Version}";
        }

        if (parts.FirstOrDefault(p => !store.Exists(p)) is { } missing)
        {
            return $"published yearly file missing: {missing}";
        }

        return dataset.Items is { } items
            ? items.Parts.SelectMany(p => p.Value.Select(part => ItemsWriter.PartPath(items.Path, p.Key, part)))
                .Select(path => ItemsProblem(path, dataset)).FirstOrDefault(problem => problem is not null)
            : null;
    }

    /// <summary>
    /// Every file a dataset publishes (ADR-0038, 2026-12-14 amendment: what a kept step's check re-hashes): its observations
    /// file, the yearly files its manifest lists and its records files (ADR-0083). An observations file that is missing or
    /// not JSON gives itself alone (the keep check then finds it missing or changed).
    /// </summary>
    public IReadOnlyList<string> Parts(DatasetInfo dataset)
    {
        ArgumentNullException.ThrowIfNull(dataset);
        var paths = new List<string> { dataset.ObservationsPath };
        if (store.Read(dataset.ObservationsPath) is { } bytes)
        {
            try
            {
                var reader = new Utf8JsonReader(bytes, isFinalBlock: true, state: default);
                if (reader.Read() && reader.TokenType == JsonTokenType.StartObject)
                {
                    while (reader.Read() && reader.TokenType == JsonTokenType.PropertyName)
                    {
                        var name = reader.GetString();
                        reader.Read();
                        if (name == "parts" && reader.TokenType == JsonTokenType.StartArray)
                        {
                            ReadPartPaths(ref reader, paths);
                        }
                        else
                        {
                            reader.Skip();
                        }
                    }
                }
            }
            catch (JsonException)
            {
                // A cut file lists what was read before the cut; the keep check finds the file itself changed.
            }
        }

        if (dataset.Items is { } items)
        {
            paths.AddRange(items.Parts.SelectMany(p => p.Value.Select(part => ItemsWriter.PartPath(items.Path, p.Key, part))));
        }

        return [.. paths.Distinct(StringComparer.Ordinal)];
    }

    /// <summary>Why a kept dataset's records file (ADR-0083) cannot stay: missing, not whole JSON, or another id or version.</summary>
    private string? ItemsProblem(string path, DatasetInfo dataset)
    {
        if (store.Read(path) is not { } bytes)
        {
            return $"published file missing: {path}";
        }

        string? id = null;
        string? version = null;
        var versioned = false;
        try
        {
            var reader = new Utf8JsonReader(bytes, isFinalBlock: true, state: default);
            if (!reader.Read() || reader.TokenType != JsonTokenType.StartObject)
            {
                return $"published file unreadable (not a JSON object): {path}";
            }

            while (reader.Read() && reader.TokenType == JsonTokenType.PropertyName)
            {
                var name = reader.GetString();
                reader.Read();
                switch (name)
                {
                    case "datasetId" when reader.TokenType == JsonTokenType.String:
                        id = reader.GetString();
                        break;
                    case "version" when reader.TokenType == JsonTokenType.String:
                        version = reader.GetString();
                        break;
                    case PublishedFileVersion.Member:
                        PublishedFileVersion.Check(ref reader, path);
                        versioned = true;
                        break;
                    default:
                        reader.Skip();
                        break;
                }
            }

            if (!versioned)
            {
                ContractVersion.Check(null, path);
            }

            if (reader.TokenType != JsonTokenType.EndObject || reader.Read())
            {
                return $"published file unreadable (not one whole JSON object): {path}";
            }
        }
        catch (JsonException)
        {
            return $"published file unreadable (cut short or not JSON): {path}";
        }
        catch (InvalidDataException ex)
        {
            return $"published file of another contract: {ex.Message}";
        }

        return id == dataset.Id && version == dataset.Version
            ? null
            : $"published file is not the catalog's: {path} has {id ?? "no id"} version {version ?? "none"}, the catalog {dataset.Id} version {dataset.Version}";
    }

    /// <summary>The <c>path</c> of every part in a manifest's <c>parts</c> array; the reader stops on its end.</summary>
    private static void ReadPartPaths(ref Utf8JsonReader reader, List<string> paths)
    {
        while (reader.Read() && reader.TokenType == JsonTokenType.StartObject)
        {
            while (reader.Read() && reader.TokenType == JsonTokenType.PropertyName)
            {
                var name = reader.GetString();
                reader.Read();
                if (name == "path" && reader.TokenType == JsonTokenType.String)
                {
                    paths.Add(reader.GetString()!);
                }
                else
                {
                    reader.Skip();
                }
            }
        }
    }
}
