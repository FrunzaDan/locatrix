using System.Text.Json;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// The <c>schemaVersion</c> of a published file read back by the pipeline (ADR-0063): the current contract's, or none (a
/// file of the contract before, still read for one release). Anything else throws, so a file of another contract is never
/// read as this one.
/// </summary>
public static class PublishedFileVersion
{
    /// <summary>The member's name, first in every published file (after <c>type</c> in a GeoJSON).</summary>
    public const string Member = "schemaVersion";

    /// <summary>Checks the root object of a published observations, overlay, boundary or place file.</summary>
    /// <exception cref="InvalidDataException">The file says another version, or a version that is not a whole number.</exception>
    public static void Check(JsonElement root, string file)
    {
        if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty(Member, out var value))
        {
            ContractVersion.Check(null, previous: null, file);
            return;
        }

        ContractVersion.Check(value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var v) ? v : -1, previous: null, file);
    }

    /// <summary>
    /// Checks the value the reader is on (just after the <see cref="Member"/> property name) of a file read with a
    /// <see cref="Utf8JsonReader"/>.
    /// </summary>
    /// <exception cref="InvalidDataException">The file says another version, or a version that is not a whole number.</exception>
    public static void Check(ref Utf8JsonReader reader, string file) =>
        ContractVersion.Check(reader.TokenType == JsonTokenType.Number && reader.TryGetInt32(out var v) ? v : -1, previous: null, file);
}
