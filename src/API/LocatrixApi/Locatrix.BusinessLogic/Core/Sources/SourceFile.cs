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
/// <param name="Logo">Where the publisher's logo is looked for (ADR-0085); absent: on <paramref name="Url"/>.</param>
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
    IReadOnlyList<string>? Comments = null,
    SourceLogoFile? Logo = null);

/// <summary>The licence block of a <see cref="SourceFile"/>; <paramref name="CommercialUse"/> is one of <c>CommercialUse</c>'s values.</summary>
public sealed record SourceLicenceFile(string Id, string Name, string Url, string CommercialUse);

/// <summary>
/// The <c>logo</c> block of a source (ADR-0085): exactly one of <paramref name="From"/> (the publisher's own page to search),
/// <paramref name="Image"/> (the image's URL) or <paramref name="None"/> (why there is none), each an https URL but the last.
/// </summary>
public sealed record SourceLogoFile(string? From = null, string? Image = null, string? None = null)
{
    /// <summary>The problem with the block, or null when it is valid.</summary>
    public string? Problem()
    {
        var set = new[] { From, Image, None }.Count(v => v is not null);
        if (set != 1)
        {
            return "logo must have exactly one of 'from', 'image' or 'none'.";
        }

        if (None is { } none)
        {
            return none.Trim().Length == 0 ? "logo.none must say why the source has no logo." : null;
        }

        var url = From ?? Image!;
        return Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps
            ? null
            : $"logo.{(From is null ? "image" : "from")} \"{url}\" must be an https URL.";
    }

    /// <summary>The hint the published source carries in memory.</summary>
    public Locatrix.Domain.Catalog.SourceLogoHint ToHint() => new(From, Image, None);
}
