using System.Text.Json.Serialization;

namespace Locatrix.BusinessLogic.Core.Sources;

/// <summary>
/// One <c>&lt;id&gt;.source.json</c> as written (ADR-0060). <see cref="SourceFiles"/> checks it and turns it into the
/// published <c>SourceInfo</c>; <c>source.schema.json</c> documents the same members.
/// </summary>
/// <param name="Schema">The editor hint, a relative path to <c>source.schema.json</c>.</param>
/// <param name="Checked">The date the licence was last read or verified (<c>yyyy-MM-dd</c>), when the notes say so.</param>
/// <param name="Research">Where the licence research for this source is written down.</param>
/// <param name="Comments">Reviewers' notes (how the licence was checked, owner decisions); never published.</param>
public sealed record SourceFile(
    [property: JsonPropertyName("$schema")] string? Schema,
    string Id,
    string Name,
    string Publisher,
    string Url,
    SourceLicenceFile Licence,
    string Attribution,
    string? Checked = null,
    string? Research = null,
    IReadOnlyList<string>? Comments = null);

/// <summary>The licence block of a <see cref="SourceFile"/>; <paramref name="CommercialUse"/> is one of <c>CommercialUse</c>'s values.</summary>
public sealed record SourceLicenceFile(string Id, string Name, string Url, string CommercialUse);
