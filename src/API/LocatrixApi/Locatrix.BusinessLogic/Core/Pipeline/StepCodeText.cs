using System.Security.Cryptography;
using System.Text;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// How a source file is hashed for <see cref="StepCode"/> (ADR-0071): a C# file without its blank lines and its
/// whole-line comments (a line whose trimmed text starts with <c>//</c>, so <c>///</c> doc comments too), so editing a
/// comment reruns no step and recomputes no cache; any other file (project files, package versions) byte for byte. A
/// trailing comment on a code line and a <c>/* */</c> block still count (no tokenizer). The hashes themselves are made at
/// compile time by the <c>LocatrixCodeHash</c> task in the BusinessLogic project file, which applies this same rule; a
/// test hashes every file with this class and compares.
/// </summary>
/// <remarks>
/// One known blind spot: a line inside a multi-line string literal whose text starts with <c>//</c> is dropped too.
/// </remarks>
public static class StepCodeText
{
    /// <summary>The text that is hashed: for a <c>.cs</c> path the kept lines, each ended by <c>\n</c>; else null (bytes as they are).</summary>
    public static string? Normalized(string path, string text)
    {
        ArgumentNullException.ThrowIfNull(path);
        ArgumentNullException.ThrowIfNull(text);
        if (!path.EndsWith(".cs", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        var kept = new StringBuilder(text.Length);
        foreach (var raw in text.Split('\n'))
        {
            var line = raw.EndsWith('\r') ? raw[..^1] : raw;
            var trimmed = line.Trim();
            if (trimmed.Length > 0 && !trimmed.StartsWith("//", StringComparison.Ordinal))
            {
                kept.Append(line).Append('\n');
            }
        }

        return kept.ToString();
    }

    /// <summary>SHA-256 (hex, lower case) of a file as <see cref="StepCode"/> hashes it.</summary>
    public static string HashFile(string path)
    {
        ArgumentNullException.ThrowIfNull(path);
        var bytes = Normalized(path, File.ReadAllText(path)) is { } text ? Encoding.UTF8.GetBytes(text) : File.ReadAllBytes(path);
        return Convert.ToHexStringLower(SHA256.HashData(bytes));
    }
}
