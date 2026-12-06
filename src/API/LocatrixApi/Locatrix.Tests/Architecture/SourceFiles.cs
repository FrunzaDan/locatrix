namespace Locatrix.Tests.Architecture;

/// <summary>The C# source files of the backend projects, read as text by the architecture tests.</summary>
internal static class SourceFiles
{
    /// <summary>The backend folder, <c>src/API/LocatrixApi</c>.</summary>
    public static string BackendRoot { get; } = Path.Combine(Schema.RepoPaths.Root, "src", "API", "LocatrixApi");

    /// <summary>
    /// Every hand-written <c>.cs</c> file under <paramref name="project"/> (a folder of <see cref="BackendRoot"/>; all
    /// projects when null), as a path from <see cref="BackendRoot"/> with '/' separators; bin, obj and generated
    /// <c>*.g.cs</c> files left out.
    /// </summary>
    public static IEnumerable<string> Of(string? project = null) =>
        Directory.EnumerateFiles(project is null ? BackendRoot : Path.Combine(BackendRoot, project), "*.cs", SearchOption.AllDirectories)
            .Select(f => Path.GetRelativePath(BackendRoot, f).Replace('\\', '/'))
            .Where(f => !f.Contains("/bin/", StringComparison.Ordinal) && !f.Contains("/obj/", StringComparison.Ordinal))
            .Where(f => !f.EndsWith(".g.cs", StringComparison.Ordinal))
            .Order(StringComparer.Ordinal);

    /// <summary>The file's lines that are code: comment lines (<c>//</c>, <c>///</c>) left out.</summary>
    public static IEnumerable<string> CodeLines(string file) =>
        File.ReadLines(Path.Combine(BackendRoot, file)).Where(l => !l.TrimStart().StartsWith("//", StringComparison.Ordinal));

    /// <summary>Every line of the file.</summary>
    public static int LineCount(string file) => File.ReadLines(Path.Combine(BackendRoot, file)).Count();
}
