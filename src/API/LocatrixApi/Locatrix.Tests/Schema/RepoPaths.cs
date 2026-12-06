using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Cli.Schema;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Schema;

/// <summary>Folders of the repository the schema tests read: the committed schemas and the published data.</summary>
internal static class RepoPaths
{
    public static string Root { get; } = FindRoot();

    public static string Schemas => Path.Combine(Root, ArtifactSchemas.FolderName);

    public static string PublishedData => Path.Combine(Root, "src", "UI", "public", "data");

    /// <summary>
    /// The published catalog as one, as the pipeline reads it (<see cref="CatalogFiles.Read"/>): the core
    /// <c>catalog.json</c> with the notes and source URLs of <c>catalog-details.json</c> and the texts of
    /// <c>catalog-texts/</c> (ADR-0044).
    /// </summary>
    public static PublishedCatalog Catalog => LazyCatalog.Value;

    private static readonly Lazy<PublishedCatalog> LazyCatalog = new(() => CatalogFiles.Read(
        relative => File.Exists(Published(relative)) ? File.ReadAllBytes(Published(relative)) : null,
        folder => Directory.Exists(Published(folder))
            ? [.. Directory.EnumerateFiles(Published(folder)).Select(f => $"{folder}/{Path.GetFileName(f)}").Order(StringComparer.Ordinal)]
            : [])
        ?? throw new InvalidOperationException($"No {CatalogFiles.Core} in {PublishedData}."));

    private static string Published(string relative) => Path.Combine(PublishedData, relative.Replace('/', Path.DirectorySeparatorChar));

    private static string FindRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            if (Directory.Exists(Path.Combine(dir.FullName, "src", "API")) && Directory.Exists(Path.Combine(dir.FullName, "src", "UI")))
            {
                return dir.FullName;
            }
        }

        throw new InvalidOperationException("Repository root not found (expected 'src/API' and 'src/UI' folders).");
    }
}
