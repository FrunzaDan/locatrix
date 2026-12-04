using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml.Linq;

namespace Locatrix.Cli.Schema;

/// <summary>
/// Reads the XML documentation file the compiler writes next to an assembly (<c>GenerateDocumentationFile</c>) and gives
/// a type's or a property's summary as plain text, so the artifact schemas describe the contract in the words of the
/// <c>Locatrix.Domain</c> doc comments (ADR-0033). A record's <c>&lt;param&gt;</c> tags document its properties.
/// </summary>
public sealed partial class DocComments
{
    private readonly Dictionary<string, string> summaries = new(StringComparer.Ordinal);

    private DocComments()
    {
    }

    /// <summary>Loads the documentation of <paramref name="assembly"/>; fails when the XML file was not built.</summary>
    public static DocComments For(Assembly assembly)
    {
        ArgumentNullException.ThrowIfNull(assembly);
        var file = Path.ChangeExtension(assembly.Location, ".xml");
        if (!File.Exists(file))
        {
            throw new FileNotFoundException(
                $"The documentation file of {assembly.GetName().Name} is missing (GenerateDocumentationFile in its .csproj).", file);
        }

        var docs = new DocComments();
        foreach (var member in XDocument.Load(file).Descendants("member"))
        {
            var name = (string?)member.Attribute("name");
            if (name is not null && member.Element("summary") is { } summary)
            {
                docs.summaries[name] = Text(summary);
            }
        }

        return docs;
    }

    public string? OfType(Type type)
    {
        ArgumentNullException.ThrowIfNull(type);
        return summaries.GetValueOrDefault($"T:{type.FullName}");
    }

    public string? OfProperty(Type declaringType, string name)
    {
        ArgumentNullException.ThrowIfNull(declaringType);
        return summaries.GetValueOrDefault($"P:{declaringType.FullName}.{name}");
    }

    public string? OfField(Type declaringType, string name)
    {
        ArgumentNullException.ThrowIfNull(declaringType);
        return summaries.GetValueOrDefault($"F:{declaringType.FullName}.{name}");
    }

    /// <summary>The element's text on one line: <c>&lt;c&gt;</c> in backticks, a cref as its last two name parts.</summary>
    private static string Text(XElement element)
    {
        var text = new StringBuilder();
        foreach (var node in element.Nodes())
        {
            switch (node)
            {
                case XText t:
                    text.Append(t.Value);
                    break;
                case XElement { Name.LocalName: "c" } c:
                    text.Append('`').Append(c.Value).Append('`');
                    break;
                case XElement { Name.LocalName: "see" } see when (string?)see.Attribute("cref") is { } cref:
                    var parts = cref[(cref.IndexOf(':', StringComparison.Ordinal) + 1)..].Split('.');
                    text.Append(cref.StartsWith("T:", StringComparison.Ordinal) ? parts[^1] : string.Join('.', parts[^2..]));
                    break;
                case XElement { Name.LocalName: "paramref" or "typeparamref" } reference:
                    text.Append((string?)reference.Attribute("name"));
                    break;
                case XElement other:
                    text.Append(Text(other));
                    break;
            }
        }

        return Spaces().Replace(text.ToString(), " ").Trim();
    }

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();
}
