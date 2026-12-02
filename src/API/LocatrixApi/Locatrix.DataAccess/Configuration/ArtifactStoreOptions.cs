namespace Locatrix.DataAccess.Configuration;

public sealed class ArtifactStoreOptions
{
    /// <summary>Publish root: the web app's public data folder (src/UI/public/data), committed to git.</summary>
    public string Directory { get; set; } = "src/UI/public/data";
}
