using Locatrix.Cli.Schema;

namespace Locatrix.Tests.Schema;

/// <summary>Folders of the repository the schema tests read: the committed schemas and the published data.</summary>
internal static class RepoPaths
{
    public static string Root { get; } = FindRoot();

    public static string Schemas => Path.Combine(Root, ArtifactSchemas.FolderName);

    public static string PublishedData => Path.Combine(Root, "src", "UI", "public", "data");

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
