using System.Text.Json;
using System.Text.Json.Serialization;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// The JSON settings of the published files. Part of the published bytes, and so of the versions: changing one changes
/// every file written with it.
/// </summary>
internal static class PublishedJson
{
    /// <summary>The build report and the files read by people (indented, web names).</summary>
    public static JsonSerializerOptions Indented { get; } = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    /// <summary>Observations, overlays, boundaries and <c>entities.json</c> (compact, web names, nulls left out).</summary>
    public static JsonSerializerOptions Compact { get; } = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };
}
